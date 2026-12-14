// npx deno test -A --no-lock supabase/functions/_shared/recipes/recipeVariant_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { completion, STEAK, withModel } from '../testing/applianceModelStub.ts';
import { remixedSteps, remixGoal, swapName, transformRecipeWithLlm } from './recipeVariant.ts';

const ALLERGY = 'I am allergic to peanuts: remove anything that contains them and use a suitable alternative';

Deno.test('a remix button with the cook allergy note asks for the variant and the note (healthier was lost)', () => {
  const goal = remixGoal({ variant: 'healthier', instruction: ` ${ALLERGY} ` });
  assertEquals(goal.startsWith('Make this recipe meaningfully healthier'), true, goal);
  assertEquals(goal.endsWith(`Also follow the cook's note, if it is about changing the recipe: ${ALLERGY}`), true, goal);
});

Deno.test('only a variant, or only a note, is the goal as before', () => {
  assertEquals(remixGoal({ variant: 'vegan' }).startsWith('Make this recipe fully vegan.'), true);
  assertEquals(remixGoal({ variant: 'vegan', instruction: '   ' }).startsWith('Make this recipe fully vegan.'), true);
  assertEquals(remixGoal({}).startsWith('Make this recipe meaningfully healthier'), true);
  assertEquals(
    remixGoal({ instruction: 'no cilantro' }),
    'Adapt this dish only for this request, and only if it is about changing the recipe: no cilantro',
  );
});

Deno.test('the vegan goal and the allergy note both reach the model', async () => {
  const answer = {
    ingredients: [{ name: 'firm tofu', quantity: 400, unit: 'g' }],
    instructions: [{ step: 1, text: 'Sear the tofu.' }],
    servings: 2,
    summary: 'Swapped the steak for tofu.',
  };
  await withModel([completion(answer)], async ({ calls }) => {
    await transformRecipeWithLlm({ variant: 'vegan', instruction: ALLERGY, servings: 2, ...STEAK });
    const prompt = JSON.stringify(calls[0]);
    assertEquals(prompt.includes('Make this recipe fully vegan.'), true);
    assertEquals(prompt.includes(ALLERGY), true);
  });
});

Deno.test('remixedSteps numbers the steps 1, 2, 3 whatever the model numbered them', () => {
  const steps = [
    { step: 2, text: 'Press the tofu.' },
    { text: 'Sear it in a hot pan.' },
    { step: Number.NaN, text: 'Rest and slice.' },
  ];
  assertEquals(remixedSteps(steps), [
    { step: 1, text: 'Press the tofu.' },
    { step: 2, text: 'Sear it in a hot pan.' },
    { step: 3, text: 'Rest and slice.' },
  ]);
});

Deno.test('remixedSteps drops blank steps', () => {
  assertEquals(remixedSteps([{ step: 1, text: '  ' }, { step: 2 }, { step: 3, text: 'Rest and slice.' }]), [
    { step: 1, text: 'Rest and slice.' },
  ]);
  assertEquals(remixedSteps(undefined), []);
});

// PIN-186: transform-recipe refuses this answer; it used to be saved over the recipe's steps.
Deno.test('a remix that came back with ingredients and no usable steps has no steps', async () => {
  const answer = {
    ingredients: [{ name: 'firm tofu', quantity: 400, unit: 'g' }],
    instructions: [{ step: 1, text: '' }],
    servings: 2,
    summary: 'Swapped the steak for tofu.',
  };
  await withModel([completion(answer)], async () => {
    const remixed = await transformRecipeWithLlm({ variant: 'vegan', servings: 2, ...STEAK });
    assertEquals(remixed.ingredients.length, 1);
    assertEquals(remixed.instructions, []);
  });
});

Deno.test('swapName: drops a leading amount, keeps the ingredient (PIN-204)', () => {
  assertEquals(swapName('700 g chicken tenders'), 'chicken tenders');
  assertEquals(swapName('700g chicken tenders'), 'chicken tenders');
  assertEquals(swapName('1/2 cup buttermilk'), 'buttermilk');
  assertEquals(swapName('2-3 tbsp. honey'), 'honey');
  assertEquals(swapName('2 eggs'), 'eggs');
  assertEquals(swapName('200 גרם חזה עוף'), 'חזה עוף');
  assertEquals(swapName('5-spice powder'), '5-spice powder');
  assertEquals(swapName('7up'), '7up');
  assertEquals(swapName('extra-firm tofu'), 'extra-firm tofu');
  assertEquals(swapName('12'), '12');
  assertEquals(swapName(null), '');
});

Deno.test('remixedSteps reads plain strings, as the take schema asks for them (PIN-206)', () => {
  assertEquals(remixedSteps(['Press the tofu.', '  ', 'Sear it.']), [
    { step: 1, text: 'Press the tofu.' },
    { step: 2, text: 'Sear it.' },
  ]);
});

Deno.test('a take fills in the amount it left out because it is the recipe\'s own (PIN-206)', async () => {
  const answer = {
    ingredients: [
      { name: 'firm tofu', quantity: 400, unit: 'g', spoons: { quantity: 400, unit: 'g' } },
      { name: 'flour', quantity: 0.5, unit: 'cup', metric: { quantity: 60, unit: 'g' } },
      { name: 'קמח', quantity: 2, unit: 'כפות', metric: { quantity: 16, unit: 'g' } },
      { name: 'olive oil', quantity: 30, unit: 'ml', spoons: { quantity: 2, unit: 'tbsp' } },
      { name: 'eggs', quantity: 2, unit: '' },
      { name: 'salt', quantity: 0, unit: '' },
    ],
    instructions: ['Press the tofu.', 'Sear it.'],
    servings: 2,
    summary: 'Swapped the steak for tofu.',
  };
  await withModel([completion(answer)], async () => {
    const remixed = await transformRecipeWithLlm({ variant: 'vegan', servings: 2, ...STEAK });
    assertEquals(remixed.ingredients, [
      {
        name: 'firm tofu',
        quantity: 400,
        unit: 'g',
        metric: { quantity: 400, unit: 'g' },
        spoons: { quantity: 400, unit: 'g' },
      },
      {
        name: 'flour',
        quantity: 0.5,
        unit: 'cup',
        metric: { quantity: 60, unit: 'g' },
        spoons: { quantity: 0.5, unit: 'cup' },
      },
      {
        name: 'קמח',
        quantity: 2,
        unit: 'כפות',
        metric: { quantity: 16, unit: 'g' },
        spoons: { quantity: 2, unit: 'tbsp' },
      },
      {
        name: 'olive oil',
        quantity: 30,
        unit: 'ml',
        metric: { quantity: 30, unit: 'ml' },
        spoons: { quantity: 2, unit: 'tbsp' },
      },
      { name: 'eggs', quantity: 2, unit: '', metric: { quantity: 2, unit: '' }, spoons: { quantity: 2, unit: '' } },
      { name: 'salt', quantity: 0, unit: '' },
    ]);
    assertEquals(remixed.instructions, [
      { step: 1, text: 'Press the tofu.' },
      { step: 2, text: 'Sear it.' },
    ]);
  });
});

Deno.test('a remix sees the headings and keeps them on its ingredients', async () => {
  const answer = {
    ingredients: [
      { part: 'For the steak', name: 'firm tofu', quantity: 400, unit: 'g' },
      { part: 'For the sauce', name: 'olive oil', quantity: 2, unit: 'tbsp' },
    ],
    instructions: [{ step: 1, text: 'Sear the tofu.' }],
    servings: 2,
    summary: 'Swapped the steak for tofu.',
  };
  await withModel([completion(answer)], async ({ calls }) => {
    const ingredients = [
      { part: 'For the steak', name: 'steak', quantity: 2, unit: '' },
      { part: 'For the sauce', name: 'olive oil', quantity: 2, unit: 'tbsp' },
    ];
    const remixed = await transformRecipeWithLlm({ variant: 'vegan', servings: 2, ...STEAK, ingredients });
    assertEquals(remixed.ingredients.map((i) => i.part), ['For the steak', 'For the sauce']);
    const prompt = JSON.stringify(calls[0]);
    assertEquals(prompt.includes('[For the steak]') && prompt.includes('[For the sauce]'), true);
  });
});
