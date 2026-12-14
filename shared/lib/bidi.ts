const LRI = '⁦';
const PDI = '⁩';

/**
 * Keeps "1½" in order inside Hebrew or Arabic words. A fraction sign counts as punctuation there, so without this the
 * half is drawn before the one: "½1".
 */
export function keepMixedNumbers(text: string): string {
  return /[֐-ࣿ]/.test(text) ? text.replace(/\d+\s?[¼-¾⅐-⅞]/g, `${LRI}$&${PDI}`) : text;
}
