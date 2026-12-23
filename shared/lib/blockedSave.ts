/**
 * A save the content check blocked (ADR 018), in words for whoever looks into it: the admin Logs page, and the support
 * message a cook sends with "Pinch got this wrong". English only, like the admin pages.
 */
import type { RecipeEditBlockReason, RecipeEditContent } from './supabase/saveRecipeEdit';

const CODES: Record<RecipeEditBlockReason['code'], string> = {
  not_recipe: 'not a recipe',
  unsafe: 'unsafe',
  spam: 'spam',
};

const FIELDS: Partial<Record<RecipeEditBlockReason['field'], string>> = {
  recipe: 'Whole recipe',
  title: 'Title',
  ingredients: 'Ingredient',
  instructions: 'Step',
  tags: 'Tags',
  cook_note: 'Cook note',
};

/** One line per blocked place: `Step 1, unsafe: “Add to crockpot”`. */
export function blockedLines(
  reasons: readonly RecipeEditBlockReason[],
  textOf: (reason: RecipeEditBlockReason) => string | null | undefined,
): string[] {
  const places = new Map<string, { reason: RecipeEditBlockReason; codes: string[] }>();
  for (const reason of reasons) {
    const key = `${reason.field}:${reason.index ?? ''}`;
    const place = places.get(key) ?? { reason, codes: [] };
    place.codes.push(CODES[reason.code] ?? reason.code);
    places.set(key, place);
  }
  return [...places.values()].map(({ reason, codes }) => {
    const name = FIELDS[reason.field] ?? reason.field;
    const text = textOf(reason)?.trim();
    return `${name}${reason.index === undefined ? '' : ` ${reason.index + 1}`}, ${codes.join(' and ')}${text ? `: “${text}”` : ''}`;
  });
}

/** Under the 4,000 characters a support message can have. */
const REPORT_CHARS = 3900;

/** The support message for a block the cook says is wrong. It holds the blocked text; all of it if the whole recipe was. */
export function blockedSaveReport(reasons: readonly RecipeEditBlockReason[], content: RecipeEditContent): string {
  const lines = blockedLines(reasons, ({ field, index }) => {
    if (field === 'title') return content.title;
    if (field === 'tags') return content.tags.join(', ');
    if (field === 'cook_note') return content.cook_note;
    if (index === undefined) return null;
    if (field === 'ingredients') return content.ingredients[index]?.name;
    return field === 'instructions' ? content.instructions[index]?.text : null;
  });
  const whole = reasons.some((reason) => reason.field === 'recipe')
    ? [
        '',
        content.title,
        ...content.ingredients.map((item) => `- ${[item.quantity || '', item.unit, item.name].filter(Boolean).join(' ')}`),
        ...content.instructions.map((step, index) => `${index + 1}. ${step.text}`),
      ]
    : [];
  const report = ['Pinch blocked this save, and the cook says that is wrong.', '', ...lines, ...whole].join('\n');
  return Array.from(report).slice(0, REPORT_CHARS).join('');
}
