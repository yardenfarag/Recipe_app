/**
 * Checks that a translation's lines are the recipe's lines: as many of them, in the same order. Each answer line
 * carries the index it was sent with (`i`), so a dropped, doubled or moved line shows. The amounts and step numbers
 * are never in the answer (PIN-205); they come from the source.
 */
export interface TranslationOutputLine {
  i?: number;
}

export function assertTranslationIdentity(
  ingredientCount: number,
  instructionCount: number,
  translatedIngredients: TranslationOutputLine[],
  translatedInstructions: TranslationOutputLine[],
): void {
  if (translatedIngredients.length !== ingredientCount || translatedInstructions.length !== instructionCount) {
    throw new Error('Translation response did not preserve the complete recipe');
  }
  assertInOrder(translatedIngredients, 'ingredient');
  assertInOrder(translatedInstructions, 'instruction');
}

function assertInOrder(lines: TranslationOutputLine[], what: 'ingredient' | 'instruction'): void {
  lines.forEach((line, index) => {
    if (line?.i !== index) throw new Error(`Translation response changed ${what} identity at index ${index}`);
  });
}
