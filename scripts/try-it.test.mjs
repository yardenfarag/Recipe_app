import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { amountText, describeRecipe, DIETS, DISLIKES, FIRST_CHOICES, fitRecipe, PEOPLE, UNITS } from '../landing/try-it.mjs';
import { sampleRecipe } from '../shared/lib/sampleRecipe';
import { SITE_LANGUAGES } from './site-pages.mjs';

const root = join(import.meta.dirname, '..');
const textOf = (code) => JSON.parse(readFileSync(join(root, 'landing/strings', `${code}.json`), 'utf8')).try;

// Every set of picks from `list`.
const subsets = (list) => list.reduce((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);

describe('the landing page recipe', () => {
  it('changes an ingredient the way the app does in its first questions', () => {
    for (const diets of subsets(DIETS)) {
      for (const dislikes of subsets(DISLIKES)) {
        const app = sampleRecipe({ diets, dislikes, allergies: [], otherAllergies: [] });
        const site = fitRecipe({ diets, dislikes });
        for (const row of app) {
          const same = site.find(({ food }) => food === row.food);
          if (!same) continue;
          expect({ ...same, because: same.because !== null }, `${diets} / ${dislikes}`).toEqual({
            food: row.food,
            to: row.to ?? null,
            because: row.because !== undefined,
          });
        }
      }
    }
  });

  it('scales amounts to ones a cook can measure', () => {
    const en = textOf('en');
    const amount = (food, people, units) => amountText(food, { people, units }, en, 'en').replace('\u00A0', ' ');
    expect(amount('cream', 2, 'metric')).toBe('120 ml');
    expect(amount('cream', 2, 'cups')).toBe('½ cup');
    expect(amount('cream', 6, 'cups')).toBe('1½ cups');
    expect(amount('parmesan', 1, 'cups')).toBe('2 tbsp');
    expect(amount('garlic', 1, 'cups')).toBe('1 clove');
    expect(amount('onion', 1, 'metric')).toBe('¼');
    expect(amount('chicken', 6, 'cups')).toBe('3');
  });

  it.each(SITE_LANGUAGES.map(({ code }) => code))('reads whole in %s, whatever is picked', (code) => {
    const text = textOf(code);
    for (const diets of subsets(DIETS)) {
      for (const people of PEOPLE) {
        for (const units of UNITS) {
          const { rows, line } = describeRecipe({ diets, dislikes: DISLIKES, people, units }, text, code);
          const shown = [line, ...rows.flatMap((row) => [row.from, row.to, row.why, row.amount])].join('|');
          expect(shown).not.toMatch(/undefined|null|NaN|[{}]/);
          for (const row of rows) expect(row.amount === '', row.food).toBe(row.changed && row.to === text.leftOut);
        }
      }
    }
  });

  it('opens on an example with a swap and something left out', () => {
    const { rows, line } = describeRecipe(FIRST_CHOICES, textOf('en'), 'en');
    expect(line.replaceAll('\u00A0', ' ')).toBe('For 2 · in grams · 2 swaps · no mushrooms');
    expect(rows.filter((row) => row.changed).map((row) => row.to)).toEqual(['Coconut milk', 'Nutritional yeast', 'Left out']);
  });
});
