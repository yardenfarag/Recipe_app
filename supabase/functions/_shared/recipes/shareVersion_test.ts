// npx deno test -A --no-lock supabase/functions/_shared/recipes/shareVersion_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { insertRowFromSnapshot, publicSnapshot, snapshotFromRecipe } from './recipeShareSnapshot.ts';
import { publicVersion, readShareChoice, recipeSwaps, shareVersion, storedChoice } from './shareVersion.ts';

const rows = (...names: string[]) => names.map((name) => ({ name, quantity: 1, unit: 'cup' }));

/** "Make it mine" on a carbonara, for a cook with a diet, an allergy and a note. */
const adapted = {
  id: 'r1',
  user_id: 'sender',
  title: 'Creamy pasta',
  source_language: 'en',
  ingredients: rows('Pasta', 'Coconut milk', 'Salt'),
  instructions: [{ step: 1, text: 'Boil the pasta.' }],
  own_version: true,
  kitchen_adapted_summary: 'SECRET dairy-free, because you are allergic to peanuts',
  cook_note: 'SECRET note',
  diets: ['dairy_free'],
  kitchen_original: {
    title: 'SECRET old title',
    ingredients: rows('Pasta', 'Heavy cream', 'Peanuts', 'Salt'),
    instructions: [{ step: 1, text: 'SECRET old step.' }],
    language: 'en',
    // The cook's note, word for word, on a recipe updated from it (PIN-237).
    from_note: 'SECRET less salt, for my blood pressure',
  },
};
const swaps = [{ from: 'Heavy cream', to: 'Coconut milk' }, { from: 'Peanuts', to: null }];
const everything = { swaps: true, name: 'Dana' };

Deno.test('an adapted recipe lists what changed, and only that', () => {
  assertEquals(recipeSwaps(adapted), swaps);
  assertEquals(shareVersion(adapted, everything), { swaps, name: 'Dana', listed: true });
});

Deno.test('a recipe that is as it was saved says nothing, whatever the app sends', () => {
  const { kitchen_original: _o, kitchen_adapted_summary: _s, ...saved } = adapted;
  assertEquals(shareVersion({ ...saved, own_version: false }, everything), null);
  assertEquals(shareVersion({ ...saved, own_version: null }, everything), null);
  // Written by the cook: there is nothing it is a version of.
  assertEquals(shareVersion({ ...adapted, extraction_source: 'manual' }, everything), null);
  // An original without the mark is not a change the cook made.
  assertEquals(recipeSwaps({ ...adapted, own_version: false, kitchen_adapted_summary: null }), []);
});

Deno.test('a version whose changes cannot be listed is still the cook\'s own', () => {
  const unlisted = { swaps: [], name: 'Dana', listed: true };
  // Edited or remixed: no original is kept.
  assertEquals(shareVersion({ ...adapted, kitchen_original: null, kitchen_adapted_summary: null }, everything), unlisted);
  // Only the steps changed.
  assertEquals(shareVersion({ ...adapted, ingredients: adapted.kitchen_original.ingredients }, everything), unlisted);
  // Adapted on a translation: the original is in another language.
  const spanish = { ...adapted, kitchen_original: { ...adapted.kitchen_original, language: 'es' } };
  assertEquals(shareVersion(spanish, everything), unlisted);
  const hebrew = { ...adapted.kitchen_original, language: undefined, title: 'פסטה', ingredients: rows('פסטה', 'שמנת') };
  assertEquals(shareVersion({ ...adapted, kitchen_original: hebrew }, everything), unlisted);
  // Broken rows in the stored JSON.
  assertEquals(shareVersion({ ...adapted, kitchen_original: { ingredients: ['x', null, { name: 5 }] } }, everything), unlisted);
});

Deno.test('the sender can hide the list, and an older app never shows one', () => {
  assertEquals(shareVersion(adapted, { swaps: false, name: null }), { swaps: [], listed: false });
  assertEquals(shareVersion(adapted, null), { swaps: [] });
});

Deno.test('only a real "yes" lists the swaps, and only a name gets through', () => {
  assertEquals(readShareChoice(undefined), null);
  assertEquals(readShareChoice('yes'), null);
  assertEquals(readShareChoice([]), null);
  assertEquals(readShareChoice({}), { swaps: false, name: null });
  assertEquals(readShareChoice({ swaps: 'true', name: 7 }), { swaps: false, name: null });
  assertEquals(readShareChoice({ swaps: true, name: '  Dana  ' }), { swaps: true, name: 'Dana' });
  // Made-up swaps in the request go nowhere.
  assertEquals(readShareChoice({ swaps: [{ from: 'x', to: 'evil.test' }], name: '' }), { swaps: false, name: null });
});

Deno.test('the choice of a live link is read back; a link without one has none', () => {
  assertEquals(storedChoice({ version: { swaps, name: 'Dana', listed: true } }), everything);
  assertEquals(storedChoice({ version: { swaps: [], listed: false } }), { swaps: false, name: null });
  assertEquals(storedChoice({ version: { swaps: [] } }), null);
  assertEquals(storedChoice({ title: 'Soup' }), null);
  assertEquals(storedChoice(undefined), null);
});

Deno.test('a viewer gets the swaps and the name, cleaned again, and nothing else that was stored', () => {
  const stored = {
    version: {
      listed: true,
      name: 'Dana <b>\u202E evil.test',
      swaps: [
        { from: 'Heavy\u202E cream\n', to: 'Coconut milk', because: { kind: 'allergy' } },
        { from: 'x'.repeat(500), to: null },
        { from: '', to: 'Nothing' },
        'junk',
      ],
      because: 'SECRET',
    },
  };
  assertEquals(publicVersion(stored), {
    swaps: [{ from: 'Heavy cream', to: 'Coconut milk' }, { from: 'x'.repeat(100), to: null }],
    name: 'Dana b evil test',
  });
  const many = Array.from({ length: 50 }, (_, index) => ({ from: `food ${index}`, to: null }));
  assertEquals(publicVersion({ version: { listed: true, swaps: many } })?.swaps.length, 20);
  // Hidden stays hidden, even if a list were stored.
  assertEquals(publicVersion({ version: { listed: false, swaps } }), { swaps: [] });
  assertEquals(publicVersion({ version: { swaps } }), { swaps: [] });
});

Deno.test('a link from before this has no version', () => {
  assertEquals(publicVersion({ title: 'Soup' }), undefined);
  assertEquals(publicVersion(null), undefined);
});

Deno.test('nothing private is in the stored copy, in the answer, or in a friend\'s copy', () => {
  const snapshot = snapshotFromRecipe(adapted);
  snapshot.version = shareVersion(adapted, everything)!;
  const friendsCopy = insertRowFromSnapshot('friend', snapshot);
  const answer = { recipe: publicSnapshot(snapshot), version: publicVersion(snapshot) };

  for (const [what, json] of Object.entries({ snapshot, answer, friendsCopy })) {
    const text = JSON.stringify(json);
    for (const secret of ['SECRET', 'because', 'dairy_free', 'kitchen_', 'cook_note', 'from_note', 'blood pressure', 'sender']) {
      assertEquals(text.includes(secret), false, `${what} holds ${secret}`);
    }
  }
  // The friend's copy is theirs: no name, no swaps, and not marked as a version they made.
  const copied = JSON.stringify(friendsCopy);
  for (const mine of ['Dana', 'Heavy cream', 'version']) assertEquals(copied.includes(mine), false, mine);
});

Deno.test('event menus, which use the same copy of a recipe, say nothing about the host\'s version', () => {
  const guests = JSON.stringify(publicSnapshot(snapshotFromRecipe(adapted)));
  for (const word of ['Heavy cream', 'Peanuts', 'version', 'SECRET']) assertEquals(guests.includes(word), false, word);
});
