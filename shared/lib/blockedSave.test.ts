import { describe, expect, it } from 'vitest';

import { blockedLines, blockedSaveReport } from './blockedSave';
import type { RecipeEditContent } from './supabase/saveRecipeEdit';

const content = {
  title: 'Cowboy Beans',
  ingredients: [{ name: 'beans', quantity: 3, unit: 'cans' }, { name: 'salt', quantity: 0, unit: '' }],
  instructions: [{ step: 1, text: 'Add to crockpot' }, { step: 2, text: '3 hrs on low' }],
  tags: ['dinner'],
  cook_note: null,
} as unknown as RecipeEditContent;

describe('a blocked save in words', () => {
  it('has one line per place, with every reason and the text when there is any', () => {
    expect(
      blockedLines(
        [
          { field: 'instructions', index: 0, code: 'not_recipe' },
          { field: 'instructions', index: 0, code: 'unsafe' },
          { field: 'cook_note', code: 'spam' },
        ],
        ({ field }) => (field === 'instructions' ? 'Add to crockpot' : null),
      ),
    ).toEqual(['Step 1, not a recipe and unsafe: “Add to crockpot”', 'Cook note, spam']);
  });

  it('reports only the blocked text', () => {
    const report = blockedSaveReport([{ field: 'instructions', index: 0, code: 'unsafe' }], content);
    expect(report).toContain('Step 1, unsafe: “Add to crockpot”');
    expect(report).not.toContain('beans');
    expect(report).not.toContain('3 hrs');
  });

  it('reports the recipe when all of it was blocked, within the length of a support message', () => {
    const report = blockedSaveReport([{ field: 'recipe', code: 'unsafe' }], content);
    expect(report).toContain('Cowboy Beans\n- 3 cans beans\n- salt\n1. Add to crockpot\n2. 3 hrs on low');
    const long = { ...content, instructions: Array.from({ length: 50 }, (_, i) => ({ step: i + 1, text: 'x'.repeat(800) })) };
    expect(blockedSaveReport([{ field: 'recipe', code: 'unsafe' }], long).length).toBeLessThanOrEqual(4000);
  });
});
