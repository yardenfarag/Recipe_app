// npx deno test -A --no-lock supabase/functions/_shared/recipes/enrich/recipeNotes_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../../core/supabaseAdmin.ts';
import type { CheckNote } from './recipeCheck.ts';
import { findRecipeNotes, type FoundNotes, keepRecipeNotes, startRecipeCheck } from './recipeNotes.ts';

const recipe = {
  title: 'Roast chicken',
  ingredients: [{ name: 'chicken', quantity: 1, unit: 'kg' }, { name: 'salt', quantity: 1, unit: 'tsp' }],
  instructions: [{ step: 1, text: 'Roast it.' }],
};
const stored = {
  kind: 'missing_heat' as const,
  message: "The recipe doesn't say how hot the oven should be.",
  translations: { he: 'לא כתוב באיזו טמפרטורה לאפות.' },
};
const heat: CheckNote = { ...stored, row: null, step: 1 };

/** Only what keepRecipeNotes uses: the rpc it calls, and the usage row it inserts. */
function fakeDb() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rows: Record<string, unknown>[] = [];
  const db = {
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return Promise.resolve({ data: 0, error: null });
    },
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        rows.push(row);
        return { select: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'e1' }, error: null }) }) };
      },
    }),
  };
  return { db: db as unknown as Db, calls, rows };
}

const found = (over: Partial<FoundNotes> = {}): FoundNotes => ({
  notes: [stored],
  usages: [{ kind: 'recipe_check', model: 'openai/gpt-6.1-terra', promptTokenCount: 1, candidatesTokenCount: 1, thoughtsTokenCount: 0 } as never],
  durationMs: 5,
  ...over,
});

Deno.test('findRecipeNotes keeps what the apps show, and tells "nothing to say" from "not checked"', async () => {
  const check = (notes: CheckNote[] | null) => () => Promise.resolve({ notes, usages: [] });
  assertEquals((await findRecipeNotes(recipe, check([heat]))).notes, [stored]);
  assertEquals((await findRecipeNotes(recipe, check([]))).notes, []);
  assertEquals((await findRecipeNotes(recipe, check(null))).notes, null);
});

Deno.test('a running check has nothing until it is done, so nobody waits for it', async () => {
  const running = startRecipeCheck(recipe, () => Promise.resolve(found()));
  assertEquals(running.found(), null);
  await running.done;
  assertEquals(running.found(), [stored]);
});

Deno.test('keepRecipeNotes: the cook gets them without waiting for the Hub, the card when there is one', async () => {
  const { db, calls, rows } = fakeDb();
  let publish = (_id: string | null) => {};
  const cardId = new Promise<string | null>((resolve) => (publish = resolve));
  const kept = keepRecipeNotes(db, startRecipeCheck(recipe, () => Promise.resolve(found())), recipe, { userId: 'u1', cardId, inTime: false });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assertEquals(calls.map(({ args }) => [args.p_user_id, args.p_card_id]), [['u1', undefined]]);
  publish('c1');
  await kept;
  assertEquals(calls.map(({ args }) => [args.p_user_id, args.p_card_id]), [['u1', undefined], [undefined, 'c1']]);
  assertEquals(calls[0].args.p_notes, [stored]);
  assertEquals(rows.map((row) => [row.action, row.status]), [['recipe_check', 'noted']]);
});

Deno.test('keepRecipeNotes: "nothing to say" is remembered, a failed check is not', async () => {
  const keep = async (result: FoundNotes) => {
    const { db, calls, rows } = fakeDb();
    await keepRecipeNotes(db, startRecipeCheck(recipe, () => Promise.resolve(result)), recipe, {
      userId: 'u1',
      cardId: Promise.resolve('c1'),
      inTime: false,
    });
    return { saved: calls.map(({ args }) => args.p_notes), logged: rows.map((row) => row.status) };
  };
  assertEquals(await keep(found({ notes: [] })), { saved: [[], []], logged: ['ok'] });
  assertEquals(await keep(found({ notes: null, usages: [], error: 'timeout' })), { saved: [], logged: ['failed'] });
});
