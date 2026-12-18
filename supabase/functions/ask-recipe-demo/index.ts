import { handler, HttpError } from '../_shared/core/handler.ts';
import { drawAskImage, parseAskDemoRequest, readAsk, writeAskRecipe } from '../_shared/recipes/askRecipe.ts';
import { searchRecipes } from '../_shared/recipes/askSearch.ts';

/**
 * PIN-65 DEMO, not for production: Ask Pinch end to end, run on local Supabase (see the PR). One call per step, so
 * the app's wait shows real progress:
 *   read   { ask, language, answers? }               → { verdict, dish, query, questions }
 *   search { query, language }                       → { sources }, best rated first
 *   write  { ask, dish, language, answers, sources } → { recipe } in the unsaved preview's shape
 *   draw   { title, ingredients }                    → { image_url }
 * Signed in. No credits are charged: the price is PIN-214's. Off unless the ASK_DEMO_ENABLED secret is 1, so a
 * deploy does nothing until someone turns it on.
 */
handler(
  { name: 'ask-recipe-demo', auth: 'user', input: parseAskDemoRequest },
  async ({ input, admin, log }) => {
    if (Deno.env.get('ASK_DEMO_ENABLED') !== '1') throw new HttpError(404, 'not_enabled', 'Ask Pinch is not on here.');
    if (input.action === 'read') {
      const { reading, usage } = await readAsk(input);
      await log.usage({ action: 'ask', status: `read_${reading.verdict}`, usages: [usage], tokensCharged: 0 });
      return reading;
    }
    if (input.action === 'search') {
      const sources = await searchRecipes(input.query, input.language);
      await log.usage({
        action: 'ask',
        status: 'search',
        tokensCharged: 0,
        metadata: { results: sources.length, recipes: sources.filter((s) => s.recipe).length, rated: sources.filter((s) => s.rating).length },
      });
      return { sources };
    }
    if (input.action === 'write') {
      const { recipe, usage } = await writeAskRecipe(input);
      await log.usage({
        action: 'ask',
        status: recipe ? 'write_ok' : 'write_failed',
        usages: [usage],
        tokensCharged: 0,
        metadata: { sources: input.sources.length },
      });
      if (!recipe) throw new HttpError(422, 'no_recipe', "Pinch couldn't write that recipe. Try asking another way.");
      return { recipe };
    }
    // The recipe stands without its drawing, so a failed drawing is an empty URL, not an error.
    const drawn = await drawAskImage(admin, input);
    await log.usage({
      action: 'ask',
      status: drawn.url ? 'draw_ok' : 'draw_failed',
      usages: drawn.usage ? [drawn.usage] : [],
      tokensCharged: 0,
      errorMessage: drawn.error ?? null,
    });
    return { image_url: drawn.url };
  },
);
