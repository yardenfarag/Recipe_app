// npx deno test -A --no-lock supabase/functions/_shared/recipes/petTreats_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { badForPets, readTreatFor, petsNamedInTreat, soundsLikePetTreat, treatForOf, treatTags } from './petTreats.ts';

Deno.test('a title or a tag that says it is for a pet, in five languages', () => {
  for (
    const title of [
      'Homemade Pumpkin Dog Treats (Peanut Free)',
      "3-Ingredient Dog Biscuits",
      'Birthday cake for dogs',
      'Frozen yogurt bites for your pup',
      'Homemade Cat Tuna & Egg Cat Treats',
      "My Dog's Treats",
      'Pupcakes',
      'חטיפים לכלבים מ-3 מרכיבים',
      'עוגת יום הולדת לכלב',
      'חטיפי טונה לחתולים',
      'אוכל כלבים ביתי',
      'Galletas caseras para perros',
      'Premios de atún para tu gato',
      'Печенье для собак',
      'Лакомство для вашей кошки',
      'Домашнее собачье печенье',
      'بسكويت للكلاب',
      'وجبات خفيفة للقطط',
    ]
  ) assertEquals(soundsLikePetTreat({ title }), true, title);
  assertEquals(soundsLikePetTreat({ title: 'Tuna bites', tags: ['snack', 'cat treats'] }), true);
});

Deno.test('food for people that sounds like it is not', () => {
  for (
    const title of [
      'Chicago Hot Dogs',
      'Hot dog treats for the big game',
      'Hot-Dog Food Truck Style',
      'Mini corn dogs for kids',
      'Corn Dog Treats',
      'Chili sauce for dogs',
      'Puppy Chow',
      'Puppy chow for your party',
      "Cat's Tongue Cookies",
      'Black cat cookies',
      'Kitty litter cake',
      'Cake for cat lovers',
      'Lemonade for the dog days of summer',
      'Pigs in a blanket',
      'לשונות חתול',
      'נקניקיות בלחמנייה להוט דוג',
      'Lenguas de gato',
      'Pan para perros calientes',
      'Salsa para perritos calientes',
      'Pan para perros',
      'Кошачьи язычки',
      'Булочки для хот-догов',
      'Соус для котлет',
      'خبز للهوت دوج',
      'لسان القطة',
    ]
  ) assertEquals(soundsLikePetTreat({ title, tags: ['snack'] }), false, title);
  assertEquals(soundsLikePetTreat({}), false);
});

Deno.test('who it is for, as the database keeps it', () => {
  assertEquals(
    (['people', 'dogs', 'cats', 'dogs_and_cats', 'other_animals'] as const).map(treatForOf),
    [null, ['dog'], ['cat'], ['dog', 'cat'], null],
  );
  assertEquals(readTreatFor(['cat', 'dog', 'dog']), ['dog', 'cat']);
  for (const value of [null, undefined, [], ['hamster'], 'dog']) assertEquals(readTreatFor(value), null);
});

Deno.test('foods that keep a treat out of the Hub: bad for its pet, and dairy for a cat', () => {
  const named = (...names: string[]) => names.map((name) => ({ name }));
  assertEquals(badForPets(['dog'], named('beef', 'onion powder', 'dark chocolate chips')), ['onion powder', 'dark chocolate chips']);
  assertEquals(badForPets(['dog'], named('plain yogurt', 'cheddar', 'peanut butter without xylitol', 'carob chips')), []);
  assertEquals(badForPets(['cat'], named('tuna', 'plain yogurt')), ['plain yogurt']);
  assertEquals(badForPets(['dog', 'cat'], named('milk', 'raisins')), ['raisins', 'milk']);
  assertEquals(badForPets(['dog'], named('beef broth', 'beef broth without onion or garlic')), ['beef broth']);
  assertEquals(badForPets(['dog'], null), []);
});

Deno.test("a treat's tags: snack first, and no meal", () => {
  assertEquals(treatTags(['Dinner', 'chicken dinner', 'stew', 'dog treats', 'baked', 'snack']), ['snack', 'dog treats', 'baked']);
  assertEquals(treatTags(null), ['snack']);
});

Deno.test('a treat that says which pet it is for names that pet', () => {
  const pets = (title: string, tags: string[] = []) => petsNamedInTreat({ title, tags });
  assertEquals(pets('Peanut Butter Dog Treats'), ['dog']);
  assertEquals(pets('Tuna biscuits for cats'), ['cat']);
  assertEquals(pets('Pumpkin bites for dogs and cats'), ['dog', 'cat']);
  assertEquals(pets('Homemade pet treats'), ['dog', 'cat']);
  assertEquals(pets('Frozen yogurt bites', ['dog treats']), ['dog']);
  assertEquals(pets('עוגיות לכלבים'), ['dog']);
  assertEquals(pets('חטיפי טונה לחתולים'), ['cat']);
  assertEquals(pets('Galletas para perros'), ['dog']);
  assertEquals(pets('Galletas para gatos'), ['cat']);
  assertEquals(pets('Печенье для собак'), ['dog']);
  assertEquals(pets('Лакомство для кошек'), ['cat']);
  assertEquals(pets('بسكويت للكلاب'), ['dog']);
  assertEquals(pets('بسكويت للقطط'), ['cat']);
  assertEquals(pets('Hot dogs with chili'), null);
  assertEquals(pets('Black cat cookies', ['dessert']), null);
});
