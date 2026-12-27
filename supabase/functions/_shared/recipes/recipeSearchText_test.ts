import { assertEquals } from 'jsr:@std/assert@1';
import { recipeSearchText } from './recipeSearchText.ts';

const recipe = {
  title: ' Lentil soup ',
  ingredients: [{ name: 'red lentils' }, { name: 'onion' }, { name: 'onion' }, { name: ' ' }],
  tags: ['one-pot', 'vegan'],
  instructions: [{ text: 'Fry the onion.' }, { text: 'Add the lentils.' }],
};

Deno.test('each version adds one part, and says an ingredient once', () => {
  assertEquals(recipeSearchText(recipe, 'ingredients'), 'Lentil soup\nred lentils, onion');
  assertEquals(recipeSearchText(recipe, 'tags'), 'Lentil soup\nred lentils, onion\none pot, vegan');
  assertEquals(
    recipeSearchText(recipe, 'steps'),
    'Lentil soup\nred lentils, onion\none pot, vegan\nFry the onion. Add the lentils.',
  );
});

Deno.test('missing parts leave no empty lines, and a very long recipe is cut', () => {
  assertEquals(recipeSearchText({ title: 'Toast', ingredients: [], tags: null }, 'steps'), 'Toast');
  const long = { ...recipe, instructions: [{ text: 'stir '.repeat(5000) }] };
  assertEquals(recipeSearchText(long, 'steps').length, 6000);
});
