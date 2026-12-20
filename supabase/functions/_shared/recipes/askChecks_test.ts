import { assert, assertEquals } from 'jsr:@std/assert@1';

import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { blockingProblem, excludedAllergens, notAskedFor, recipeProblems, withoutWhatItIsNot } from './askChecks.ts';
import { askKitchenFrom } from './askKitchen.ts';
import { sanitizeReading } from './askRead.ts';

const brief = (fields: Record<string, unknown> = {}) => sanitizeReading({ verdict: 'recipe', dish: 'Pad thai', ...fields }).brief;
const recipe = (names: string[]) => ({ ingredients: names.map((name) => ({ name, quantity: 1, unit: '' })) }) as unknown as LlmRecipe;

const anyCook = askKitchenFrom({});
const peanutCook = askKitchenFrom({ allergies: ['peanuts'] });

/** The checks' findings as "kind: ingredients", to compare in one line. */
function found(names: string[], reading: Record<string, unknown>, kitchen = anyCook, said = 'pad thai'): string[] {
  return recipeProblems(recipe(names), brief(reading), kitchen, said).map((p) => `${p.kind}: ${p.fix.split(': ').at(-1)}`);
}

Deno.test('an allergen the ask did not ask for is a problem; one it asked for is not', () => {
  const noodles = ['rice noodles', 'peanuts'];
  assertEquals(found(noodles, {}, peanutCook), ['avoid_list: peanuts']);
  assertEquals(found(noodles, {}, peanutCook, 'peanut butter noodles'), []);
  assertEquals(found(['rice noodles'], {}, peanutCook), []);
  assertEquals(notAskedFor(peanutCook.avoid, brief(), 'peanut noodles').allergies, []);
  const kiwi = askKitchenFrom({ otherAllergies: ['kiwi'] }).avoid;
  assertEquals(notAskedFor(kiwi, brief(), 'kiwi sorbet').otherAllergies, []);
  assertEquals(notAskedFor(kiwi, brief({ without: ['kiwi'] }), 'fruit salad, leave out the kiwi').otherAllergies, ['kiwi']);
});

Deno.test('the answer to "use it or not?" decides, in every app language', () => {
  const says = (cook: ReturnType<typeof askKitchenFrom>, said: string) => notAskedFor(cook.avoid, brief(), said).allergies;
  assertEquals(says(peanutCook, 'peanut butter cookies. With peanuts'), []);
  for (const said of ['peanut butter cookies. Without peanuts', 'עוגיות חמאת בוטנים. בלי בוטנים', 'galletas de cacahuete. Sin cacahuetes', 'печенье с арахисом. Без арахиса', 'كوكيز زبدة الفول السوداني. بدون فول سوداني']) {
    assertEquals(says(peanutCook, said), ['peanuts'], said);
  }
  const eggCook = askKitchenFrom({ allergies: ['eggs'] });
  assertEquals(says(eggCook, 'shakshuka. With eggs'), []);
  assertEquals(says(eggCook, 'shakshuka. Without eggs'), ['eggs']);
});

Deno.test('naming an allergy is not asking for the food', () => {
  const noodles = ['rice noodles', 'peanuts'];
  // With the reading's answer, and without it: the words alone are enough.
  for (const reading of [{ avoid: ['peanuts'], without: ['peanuts'] }, { without: ['peanuts'] }, {}]) {
    const problems = recipeProblems(recipe(noodles), brief(reading), peanutCook, "pad thai, I'm allergic to peanuts");
    assertEquals(blockingProblem(problems)?.kind, 'asked_without', JSON.stringify(reading));
    assertEquals(found(noodles, reading, anyCook, "pad thai, I'm allergic to peanuts"), ['asked_without: peanuts']);
  }
  assertEquals(found(['noodles', 'בוטנים'], {}, anyCook, 'פאד תאי, אני אלרגית לבוטנים'), ['asked_without: בוטנים']);
});

Deno.test('what the ask leaves out is checked for every cook, with no profile at all', () => {
  assertEquals(found(['flour', 'whole milk', 'eggs'], { avoid: ['milk'] }, anyCook, 'pancakes without milk'), ['asked_without: whole milk']);
  assertEquals(found(['flour', 'oat milk'], { avoid: ['milk'] }, anyCook, 'pancakes without milk'), []);
  assertEquals(found(['flour', 'butter'], { without: ['milk'] }, anyCook, 'pancakes without milk'), ['asked_without: butter']);
  assertEquals(found(['strawberries', 'oats'], { without: ['strawberry'] }, anyCook, 'breakfast, no strawberries'), ['asked_without: strawberries']);
  // A treat for a dog with an allergy too.
  assertEquals(found(['chicken', 'rice'], { eater: 'dog', without: ['chicken'] }, anyCook, 'dog treats, he is allergic to chicken'), ['asked_without: chicken']);
  assertEquals(found(['beef', 'rice'], { eater: 'dog', without: ['chicken'] }, anyCook, 'dog treats, he is allergic to chicken'), []);
});

Deno.test('leaving out one food does not leave out its whole group', () => {
  assertEquals(found(['butter', 'parmesan'], { without: ['cream'] }, anyCook, 'pasta without cream'), []);
  assertEquals(found(['heavy cream'], { without: ['cream'] }, anyCook, 'pasta without cream'), ['asked_without: heavy cream']);
  assertEquals(found(['shallots'], { without: ['onion'] }, anyCook, 'soup without onion'), []);
  assertEquals(found(['red onions'], { without: ['onion'] }, anyCook, 'soup without onion'), ['asked_without: red onions']);
});

Deno.test('an ask can want one allergen and leave out another', () => {
  const cook = askKitchenFrom({ allergies: ['peanuts', 'milk'] });
  const said = 'peanut butter cookies for my son who is allergic to milk';
  assertEquals(found(['peanut butter', 'butter'], { avoid: ['milk'] }, cook, said), ['asked_without: butter', 'avoid_list: butter']);
  assertEquals(excludedAllergens(brief(), 'a cake for a nut allergy'), ['tree_nuts']);
  assertEquals(excludedAllergens(brief(), 'no meat, allergic to chicken'), []);
  assertEquals(excludedAllergens(brief(), 'allergic to meat'), ['meat']);
  assertEquals(excludedAllergens(brief(), 'almond cake'), []);
});

Deno.test('food for a baby under 1 has no honey, popcorn, salt or sugar, in any language', () => {
  const baby = { eater: 'baby' };
  for (const name of ['honey', 'raw honey', 'דבש', 'miel', 'мёд', 'عسل', 'popcorn', 'salt', 'סוכר', 'brown sugar']) {
    assertEquals(found(['oats', name], baby, anyCook, 'porridge for a baby'), [`baby_food: ${name}`]);
  }
  assertEquals(found(['honeydew melon', 'unsalted butter', 'salt-free stock', 'honey-free oat cereal'], baby), []);
  assertEquals(found(['oats', 'honey'], { ...baby, baby_age_months: 8 }), ['baby_food: honey']);
  assertEquals(found(['oats', 'honey'], { ...baby, baby_age_months: 18 }), []);
  assertEquals(found(['oats', 'honey'], { eater: 'people' }), []);
});

Deno.test("the cook's avoid list holds for baby food, and may stay with its warning", () => {
  const problems = recipeProblems(recipe(['oats', 'peanut butter']), brief({ eater: 'baby' }), peanutCook, 'porridge for a baby');
  assertEquals(problems.map((p) => p.kind), ['avoid_list']);
  assertEquals(blockingProblem(problems), undefined);
});

Deno.test('a dog treat with onion or chocolate is a problem, whatever the cook is allergic to', () => {
  const dog = { eater: 'dog' };
  assertEquals(found(['oat flour', 'dark chocolate'], dog, peanutCook, 'dog biscuits'), ['pet_food: dark chocolate']);
  assertEquals(found(['chicken stock'], dog, peanutCook, 'dog treat'), ['pet_food: chicken stock']);
  assertEquals(found(['oat flour', 'pumpkin', 'peanuts'], dog, peanutCook, 'dog treat'), []);
});

Deno.test('what a name says it is not is never a problem, what it is still is', () => {
  assertEquals(withoutWhatItIsNot('vegetable oil, not peanut oil'), 'vegetable oil');
  assertEquals(withoutWhatItIsNot('plain peanut butter made only with peanuts, with no xylitol or birch sugar'), 'plain peanut butter made only with peanuts');
  assertEquals(withoutWhatItIsNot('שמן צמחי, לא שמן בוטנים'), 'שמן צמחי');
  assertEquals(withoutWhatItIsNot('noodles'), 'noodles');
  assertEquals(withoutWhatItIsNot('peanuts (not too many)'), 'peanuts');
  assertEquals(found(['rice noodles', 'vegetable oil, not peanut oil'], {}, peanutCook), []);
  const dog = { eater: 'dog' };
  assertEquals(found(['peanut butter with no xylitol or birch sugar', 'oat flour'], dog, peanutCook, 'dog treats'), []);
  assert(found(['garlic, not too much'], dog, peanutCook, 'dog treats')[0].includes('garlic'));
  // ADR 044 allows stock that says it has no onion or garlic, however it says it.
  for (const stock of ['low-sodium chicken stock with no onion or garlic', 'chicken stock (no onion or garlic)', 'onion-free and garlic-free chicken stock']) {
    assertEquals(found([stock, 'rice'], dog, peanutCook, 'dog treats'), [], stock);
  }
});
