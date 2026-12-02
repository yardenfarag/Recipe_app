import { RECIPE_REMIX_LIMIT } from '@shared/lib/quotas';
import { REMIX_ERROR_KEYS, serverErrorText } from '@shared/lib/serverErrors';
import type { TransformRecipeResult } from '@shared/lib/supabase/transformRecipe';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type RemixError =
  /** The recipe's free remixes are used up: nothing to try again. */
  | { kind: 'limit'; text: string }
  /** No answer within the app's limit (PIN-204): the same request can be tried again. */
  | { kind: 'timeout'; text: string }
  | { kind: 'other'; text: string };

/** What went wrong with a remix, in the cook's language, and what the sheet offers next. */
export function remixError(result: TransformRecipeResult, t: Translate, language: string): RemixError {
  if (result.code === 'recipe_limit' || result.code === 'daily_limit') {
    return { kind: 'limit', text: t('recipe.remixRecipeLimit', { limit: RECIPE_REMIX_LIMIT }) };
  }
  if (result.code === 'client_timeout') return { kind: 'timeout', text: t('recipe.remixTimedOut') };
  return { kind: 'other', text: serverErrorText(result, t, language, 'recipe.remixFailed', REMIX_ERROR_KEYS) };
}
