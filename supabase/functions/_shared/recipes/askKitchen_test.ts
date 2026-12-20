import { assertEquals } from 'jsr:@std/assert@1';

import { askKitchenFrom, EMPTY_ASK_KITCHEN, kitchenSettings } from './askKitchen.ts';

Deno.test('the avoid list always holds, and diets wait for "Make every recipe mine" (ADR 039)', () => {
  const kitchen = askKitchenFrom({
    allergies: ['peanuts', 'plutonium'],
    otherAllergies: ['kiwi'],
    diets: ['vegan'],
    dislikes: ['cilantro'],
    autoApplyOnExtract: false,
  });
  assertEquals(kitchen.avoid.allergies, ['peanuts']);
  assertEquals(kitchen.avoid.otherAllergies, ['kiwi']);
  assertEquals(kitchen.adapt, null);
  // Known all the same, so an ask that goes against one can get a question.
  assertEquals(kitchen.diets, ['vegan']);
  assertEquals(kitchenSettings(kitchen), { allergies: ['peanuts', 'kiwi'], diets: ['vegan'], dislikes: ['cilantro'] });
  assertEquals(kitchenSettings(EMPTY_ASK_KITCHEN), null);
});

Deno.test('with adapting on, diets, swaps, dislikes and tweaks shape the recipe', () => {
  const kitchen = askKitchenFrom({
    diets: ['gluten_free', 'DROP TABLE'],
    alwaysSwap: [{ from: 'butter', to: 'olive oil' }, { from: '', to: 'x' }],
    dislikes: ['cilantro'],
    tweaks: [{ kind: 'less', food: 'salt' }, { kind: 'sideways', food: 'x' }],
    pets: ['dog'],
    autoApplyOnExtract: true,
  });
  assertEquals(
    kitchen.adapt,
    'Make it gluten free. Always swap butter for olive oil. I do not like cilantro: leave them out or swap them. Use less salt',
  );
});

Deno.test('a missing or broken profile is an empty one', () => {
  for (const raw of [null, undefined, 'x', [], { allergies: 'milk' }]) {
    const kitchen = askKitchenFrom(raw);
    assertEquals(kitchen.avoid, { allergies: [], otherAllergies: [], dislikes: [] });
    assertEquals(kitchen.adapt, null);
  }
});
