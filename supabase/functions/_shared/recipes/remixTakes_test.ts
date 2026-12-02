// npx deno test -A --no-lock supabase/functions/_shared/recipes/remixTakes_test.ts

import { assert, assertEquals } from 'jsr:@std/assert@1';

import { TASK_MODELS } from '../llm/llmClient.ts';
import type { TransformRecipeInput } from './recipeVariant.ts';
import { anglesFromPlan, clampTakes, fallbackAngles, runRemix } from './remixTakes.ts';

const TENDERS: TransformRecipeInput = {
  variant: 'vegan',
  title: 'Hot Honey BBQ Chicken Tenders',
  servings: 4,
  ingredients: [
    { name: 'chicken tenders', quantity: 700, unit: 'g' },
    { name: 'buttermilk', quantity: 1, unit: 'cup' },
    { name: 'all-purpose flour', quantity: 1, unit: 'cup' },
    { name: 'honey', quantity: 0.5, unit: 'cup' },
    { name: 'oil for frying', quantity: 0, unit: '' },
  ],
  instructions: [
    { step: 1, text: 'Soak the chicken in buttermilk for 30 minutes.' },
    { step: 2, text: 'Dredge in flour and fry at 175°C for 5 minutes.' },
    { step: 3, text: 'Toss with honey.' },
  ],
};

type Body = { model?: string; messages?: { content: unknown }[]; response_format?: { json_schema?: { name?: string } } };

function kindOf(body: Body): string {
  return body.response_format?.json_schema?.name ?? '';
}

function userText(body: Body): string {
  return String(body.messages?.[1]?.content ?? '');
}

function completion(data: unknown, model = 'openai/gpt-6-luna'): Response {
  return Response.json({
    model,
    choices: [{ message: { content: JSON.stringify(data) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1000, completion_tokens: 800, total_tokens: 1800, cost: 0.0005 },
  });
}

/** Answers each OpenRouter call from its task kind and prompt, whatever order the parallel calls arrive in. */
async function withRouter(
  route: (kind: string, text: string, body: Body) => Response | Promise<Response>,
  fn: (calls: Body[]) => Promise<void>,
): Promise<void> {
  const previousKey = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const original = globalThis.fetch;
  const calls: Body[] = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Body;
    calls.push(body);
    return await route(kindOf(body), userText(body), body);
  }) as typeof fetch;
  try {
    await fn(calls);
  } finally {
    globalThis.fetch = original;
    if (previousKey === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', previousKey);
  }
}

const PLAN = {
  takes: [
    { name: 'Crispy tofu', approach: 'Pressed tofu in a soy-milk batter, fried.' },
    { name: 'Seitan tenders', approach: 'Seitan strips, baked.' },
    { name: 'Cauliflower bites', approach: 'Cauliflower florets, air-fried.' },
  ],
};

function veganTake(name: string, main: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    ingredients: [
      { name: main, quantity: 400, unit: 'g', metric: { quantity: 400, unit: 'g' }, spoons: { quantity: 400, unit: 'g' } },
      { name: 'unsweetened soy milk', quantity: 1, unit: 'cup' },
      { name: 'all-purpose flour', quantity: 1, unit: 'cup' },
      { name: 'maple syrup', quantity: 0.5, unit: 'cup' },
    ],
    instructions: [
      { step: 1, text: `Prepare the ${main}.` },
      { step: 2, text: 'Dredge and fry at 180°C for 3 minutes.' },
      { step: 3, text: 'Toss with maple syrup.' },
    ],
    servings: 4,
    calories: 1600,
    removed: ['chicken tenders', 'buttermilk', 'honey'],
    key_swaps: [
      { old: 'chicken tenders', new: main },
      { old: 'buttermilk', new: 'unsweetened soy milk' },
      { old: 'honey', new: 'maple syrup' },
    ],
    summary: `Swapped the chicken for ${main} and the honey for maple syrup.`,
    ...extra,
  };
}

const APPLIANCES = { appliances: [{ key: 'blender', required: true, steps: [1], origin: 'source' }], unlisted: [] };

function angleIn(text: string): string {
  return text.match(/--- THIS VERSION ---\n([^:]+):/)?.[1] ?? '';
}

/** A different main ingredient per angle, so the takes aren't duplicates. */
function mainFor(angle: string): string {
  return angle ? `${angle.toLowerCase()} tofu` : 'tofu';
}

const FAR_DEADLINE = () => Date.now() + 55_000;

Deno.test('three takes: plan, three takes in parallel, appliances, all in the app contract', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') return completion(PLAN);
      if (kind === 'remix_take') {
        const angle = angleIn(text);
        const main = { 'Crispy tofu': 'extra-firm tofu', 'Seitan tenders': 'seitan', 'Cauliflower bites': 'cauliflower' }[
          angle
        ]!;
        return completion(veganTake(angle, main));
      }
      if (kind === 'appliances') return completion(APPLIANCES);
      throw new Error(`unexpected kind ${kind}`);
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.map((t) => [t.id, t.name]), [
        ['t1', 'Crispy tofu'],
        ['t2', 'Seitan tenders'],
        ['t3', 'Cauliflower bites'],
      ]);
      const first = run.takes[0];
      assertEquals(first.key_swaps[0], { old: 'chicken tenders', new: 'extra-firm tofu' });
      assertEquals(first.summary, first.recipe.summary);
      assertEquals(first.recipe.servings, 4);
      assert(Array.isArray(first.recipe.appliances), 'steps changed, so appliances are re-derived');
      assertEquals('removed' in first.recipe, false);
      assertEquals('usage' in first.recipe, false);
      assertEquals('name' in first.recipe, false);
      // Every take is told the others, so they stay different.
      const takeCalls = calls.filter((c) => kindOf(c) === 'remix_take');
      assertEquals(takeCalls.length, 3);
      assert(userText(takeCalls[0]).includes('Seitan tenders; Cauliflower bites'));
      assertEquals(run.stats.plan, 'model');
      assertEquals(run.stats.takes_returned, 3);
      assertEquals(run.stats.repairs_tried, 0);
      // plan + 3 takes + 3 appliance calls, one usage each.
      assertEquals(run.usages.length, 7);
      assertEquals(run.stats.take_models, ['openai/gpt-6-luna']);
    },
  ));

Deno.test('a take that breaks the rules gets one repair with the violations, and passes', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') return completion(PLAN);
      if (kind === 'appliances') return completion(APPLIANCES);
      const angle = angleIn(text);
      if (angle === 'Seitan tenders' && !text.includes('PROBLEMS TO FIX')) {
        // Kept the honey and said it was swapped: forbidden for vegan, and an untrue summary.
        const bad = veganTake(angle, 'seitan');
        bad.ingredients[3] = { name: 'honey', quantity: 0.5, unit: 'cup' };
        return completion(bad);
      }
      return completion(veganTake(angle, angle === 'Seitan tenders' ? 'seitan' : mainFor(angle)));
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.length, 3);
      const repair = calls.find((c) => userText(c).includes('PROBLEMS TO FIX'))!;
      assert(userText(repair).includes('"honey" is honey, which a vegan recipe can\'t have'), userText(repair));
      assert(userText(repair).includes('The summary says "honey" was removed'), userText(repair));
      assertEquals(run.stats.repairs_tried, 1);
      assertEquals(run.stats.rule_violations_found, 2);
      assertEquals(run.stats.rule_violations_repaired, 2);
      assertEquals(run.stats.rule_codes.sort(), ['forbidden', 'removed_still_present']);
    },
  ));

Deno.test('a take that still fails after its repair is dropped; the others are returned', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') return completion(PLAN);
      if (kind === 'appliances') return completion(APPLIANCES);
      const angle = angleIn(text);
      if (angle === 'Cauliflower bites') return completion(veganTake(angle, 'chicken tenders'));
      return completion(veganTake(angle, mainFor(angle)));
    },
    async () => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.map((t) => t.id), ['t1', 't2']);
      assertEquals(run.takes.map((t) => t.name), ['Crispy tofu', 'Seitan tenders']);
      assertEquals(run.stats.takes_dropped, 1);
      assertEquals(run.stats.drop_reasons, ['rules']);
      assertEquals(run.error, undefined);
    },
  ));

Deno.test('a failed plan falls back to generic angles and the remix still runs', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') return new Response('upstream error', { status: 502 });
      if (kind === 'appliances') return completion(APPLIANCES);
      return completion(veganTake('', mainFor(angleIn(text))));
    },
    async () => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.stats.plan, 'fallback');
      // A take with no name of its own is named after its angle.
      assertEquals(run.takes.map((t) => t.name), fallbackAngles(3).map((a) => a.name));
    },
  ));

Deno.test('one take (older apps, kitchen auto-apply): no plan call, flat appliance metadata', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') throw new Error('no plan for one take');
      if (kind === 'appliances') return completion(APPLIANCES);
      assertEquals(text.includes('THIS VERSION'), false);
      return completion(veganTake('Crispy tofu', 'tofu'));
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 1, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.length, 1);
      assertEquals(run.stats.plan, 'none');
      assertEquals(calls.map(kindOf), ['remix_take', 'appliances']);
      assertEquals(run.applianceMetadata.appliances_count, 1);
      assertEquals('take' in run.applianceMetadata, false);
    },
  ));

Deno.test('an empty answer is not repaired: the remix is empty, as before', () =>
  withRouter(
    (kind) => {
      if (kind === 'remix_take') return completion({ name: '', ingredients: [], instructions: [], servings: 4, removed: [], key_swaps: [], summary: '' });
      throw new Error(`unexpected ${kind}`);
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 1, deadline: FAR_DEADLINE() });
      assertEquals(run.takes, []);
      assertEquals(run.stats.drop_reasons, ['empty']);
      assertEquals(calls.length, 1);
      assertEquals(run.error, undefined);
    },
  ));

Deno.test('when every take call throws, the error comes back for remix_failed', () =>
  withRouter(
    (kind) => (kind === 'remix_plan' ? completion(PLAN) : new Response('down', { status: 500 })),
    async () => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes, []);
      assert(run.error instanceof Error);
      assertEquals(run.stats.drop_reasons, ['error', 'error', 'error']);
      assertEquals(run.usages.length, 1, 'the plan usage is still counted');
    },
  ));

Deno.test('no repair is started without enough time before the deadline', () =>
  withRouter(
    (kind) => {
      if (kind === 'remix_take') return completion(veganTake('Tofu', 'chicken tenders'));
      throw new Error(`unexpected ${kind}`);
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 1, deadline: Date.now() + 8_000 });
      assertEquals(run.takes, []);
      assertEquals(run.stats.drop_reasons, ['no_time']);
      assertEquals(calls.length, 1);
    },
  ));

Deno.test('the plan answer is cleaned and topped up', () => {
  assertEquals(anglesFromPlan({ takes: [{ name: ' Crispy tofu ', approach: 'x' }, { name: 'crispy tofu', approach: 'y' }] }, 2), [
    { name: 'Crispy tofu', approach: 'x' },
    fallbackAngles(1)[0],
  ]);
  assertEquals(anglesFromPlan(null, 2), fallbackAngles(2));
  assertEquals(clampTakes(7), 3);
  assertEquals(clampTakes(0), 1);
  assertEquals(clampTakes(Number.NaN), 1);
});

Deno.test('two takes with the same ingredients are one choice: the later one is dropped', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'remix_plan') return completion(PLAN);
      if (kind === 'appliances') return completion(APPLIANCES);
      const angle = angleIn(text);
      return completion(veganTake(angle, angle === 'Seitan tenders' ? 'seitan' : 'tofu'));
    },
    async () => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.map((t) => t.name), ['Crispy tofu', 'Seitan tenders']);
      assertEquals(run.stats.drop_reasons, ['duplicate']);
    },
  ));

Deno.test('the recipe language goes with the plan and every take', () =>
  withRouter(
    (kind, text) => {
      if (kind === 'appliances') return completion(APPLIANCES);
      assert(text.includes('Recipe language: Hebrew'), `${kind}: ${text.slice(0, 200)}`);
      if (kind === 'remix_plan') return completion(PLAN);
      return completion(veganTake(angleIn(text), mainFor(angleIn(text))));
    },
    async () => {
      const hebrew: TransformRecipeInput = {
        ...TENDERS,
        title: 'סטריפס עוף בדבש חריף',
        ingredients: [{ name: 'חזה עוף', quantity: 700, unit: 'גרם' }],
        instructions: [{ step: 1, text: 'מטגנים את העוף.' }],
      };
      const run = await runRemix(hebrew, { takes: 2, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.length, 2);
    },
  ));

Deno.test('a take whose call is refused (a 400) is tried once more on the fallback model', () => {
  const primary = TASK_MODELS.remix_take.model;
  const fallback = TASK_MODELS.remix_take.fallbacks[0];
  return withRouter(
    (kind, text, body) => {
      if (kind === 'remix_plan') return completion(PLAN);
      if (kind === 'appliances') return completion(APPLIANCES);
      const angle = angleIn(text);
      if (angle === 'Seitan tenders' && body.model === primary) {
        return new Response('{"error":{"message":"Invalid prompt: your prompt was flagged"}}', { status: 400 });
      }
      return completion(veganTake(angle, mainFor(angle)), body.model);
    },
    async (calls) => {
      const run = await runRemix(TENDERS, { takes: 3, deadline: FAR_DEADLINE() });
      assertEquals(run.takes.map((t) => t.name), ['Crispy tofu', 'Seitan tenders', 'Cauliflower bites']);
      assertEquals(run.stats.retries_tried, 1);
      assertEquals(run.stats.take_models.sort(), [primary, fallback].sort());
      assert(calls.some((c) => kindOf(c) === 'remix_take' && c.model === fallback));
    },
  );
});
