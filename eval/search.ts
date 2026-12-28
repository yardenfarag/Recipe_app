// PIN-116 search eval. Which embedding model finds the right recipes for what a cook types, in five languages?
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts search [--only=voyage] [--shapes=tags,steps] [--lengths=1024,512] [--hybrid] [--misses] [--out=search.md]
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts search-label
// 61 searches over 150 public Hub recipes (cases/search.json). Scored in code, no judge. The recipes are downloaded
// once into eval/private/search.json (not in git), and the vectors are kept there too, so a rerun costs nothing.
// Prints the table; --out=name.md also writes it to eval/results/. Supabase's own gte-small: eval/searchGteSmall.mjs.

import { matchesRecipeSearch, parseRecipeSearch } from '../shared/lib/recipeSearch.ts';
import type { ConditionRecipe } from '../shared/lib/searchConditions.ts';
import { type EmbeddingModel, embedTexts } from '../supabase/functions/_shared/llm/embeddings.ts';
import {
  recipeSearchText,
  type SearchableRecipe,
  type SearchTextShape,
} from '../supabase/functions/_shared/recipes/recipeSearchText.ts';
import { chatJson, percentile, pool, PRIVATE, readJson, readJsonOr, RESULTS, ROOT, writeJson } from './lib.ts';
import { cosine, differenceRange, fuse, mean, recallAt, reciprocalRank, TOP } from './searchScore.ts';

export type SearchCase = {
  id: string;
  lang: string;
  query: string;
  /** What counts as a match, in English. */
  intent: string;
  /** Slugs. */
  relevant: string[];
  /** Slugs the two labellers disagreed on. Left out of the ranking. */
  unsure: string[];
};
export type CaseFile = { about: string; library: { slug: string; lang: string }[]; cases: SearchCase[] };
export type LibraryRecipe = SearchableRecipe & ConditionRecipe & { public_slug: string; source_language: string };

export const CASES = `${ROOT}cases/search.json`;
// ---- the models ----

type Candidate = EmbeddingModel & { name: string };

const COHERE = { query: 'search_query', document: 'search_document' };
const TYPED = { query: 'query', document: 'document' };
const QWEN_ASK = 'Instruct: Given what a home cook typed, find the recipes that fit it\nQuery: ';

const CANDIDATES: Candidate[] = [
  { name: 'qwen3-embedding-8b', model: 'qwen/qwen3-embedding-8b' },
  { name: 'qwen3-embedding-8b + instruction', model: 'qwen/qwen3-embedding-8b', prefix: { query: QWEN_ASK } },
  { name: 'qwen3-embedding-4b + instruction', model: 'qwen/qwen3-embedding-4b', prefix: { query: QWEN_ASK } },
  { name: 'bge-m3', model: 'baai/bge-m3' },
  {
    name: 'multilingual-e5-large',
    model: 'intfloat/multilingual-e5-large',
    prefix: { query: 'query: ', document: 'passage: ' },
  },
  { name: 'text-embedding-3-small', model: 'openai/text-embedding-3-small' },
  { name: 'text-embedding-3-large', model: 'openai/text-embedding-3-large' },
  { name: 'gemini-embedding-001', model: 'google/gemini-embedding-001' },
  { name: 'gemini-embedding-2', model: 'google/gemini-embedding-2', inputType: TYPED },
  { name: 'cohere embed-5-fast', model: 'cohere/embed-5-fast', inputType: COHERE },
  { name: 'cohere embed-5-pro', model: 'cohere/embed-5-pro', inputType: COHERE },
  { name: 'cohere embed-multilingual-v3', model: 'cohere/embed-multilingual-v3.0', inputType: COHERE },
  { name: 'voyage-4-lite', model: 'mongodb/voyage-4-lite', inputType: TYPED },
  { name: 'voyage-4', model: 'mongodb/voyage-4', inputType: TYPED },
  { name: 'voyage-4-large', model: 'mongodb/voyage-4-large', inputType: TYPED },
  { name: 'pplx-embed-v2-context-0.6b', model: 'perplexity/pplx-embed-v2-context-0.6b', inputType: TYPED },
  { name: 'nemotron-3.5-embed-1b', model: 'nvidia/nemotron-3.5-embed-1b', inputType: TYPED },
];

type Vectors = { documents: number[][]; docCost: number; queries: number[][]; queryMs: number[] };

/** Retries once: providers hiccup, and one failure would lose the whole model. */
async function embed(model: EmbeddingModel, kind: 'query' | 'document', texts: string[]) {
  const options = { model, kind, texts, timeoutMs: 60_000, context: 'eval search' };
  return await embedTexts(options).catch(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return await embedTexts(options);
  });
}

/** The answer of `make`, kept in eval/private under everything it depends on. */
async function keep<T>(depends: unknown[], make: () => Promise<T>): Promise<T> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(JSON.stringify(depends)));
  const id = Array.from(new Uint8Array(digest)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  const file = `${PRIVATE}search-vectors/${id}.json`;
  const kept = await readJsonOr<T | null>(file, null);
  if (kept) return kept;
  const made = await make();
  await writeJson(file, made);
  return made;
}

export const documentVectors = (candidate: Candidate, texts: string[]) =>
  keep(['documents', candidate, texts], async () => {
    const batches = Array.from({ length: Math.ceil(texts.length / 25) }, (_, i) => texts.slice(i * 25, i * 25 + 25));
    const parts = await pool(batches, 3, (batch) => embed(candidate, 'document', batch));
    return { documents: parts.flatMap((part) => part.vectors), docCost: parts.reduce((sum, p) => sum + p.costUsd, 0) };
  });

/** One at a time, as a cook's search would be, so the time is the time a cook waits. */
export const queryVectors = (candidate: Candidate, searches: string[]) =>
  keep(['queries', candidate, searches], async () => {
    const queries: number[][] = [];
    const queryMs: number[] = [];
    for (const query of searches) {
      const started = performance.now();
      queries.push((await embed(candidate, 'query', [query])).vectors[0]);
      queryMs.push(performance.now() - started);
    }
    return { queries, queryMs };
  });

// ---- the run ----

/** The recipes, from the snapshot or from the public Hub (with the app's public key) when there is none. */
export async function loadLibrary(file: CaseFile): Promise<LibraryRecipe[]> {
  const path = `${PRIVATE}search.json`;
  let kept = await readJsonOr<LibraryRecipe[]>(path, []);
  const missing = file.library.map((r) => r.slug).filter((slug) => !kept.some((r) => r.public_slug === slug));
  if (missing.length > 0) {
    const url = Deno.env.get('EXPO_PUBLIC_SUPABASE_URL');
    const key = Deno.env.get('EXPO_PUBLIC_SUPABASE_KEY');
    if (!url || !key) throw new Error('EXPO_PUBLIC_SUPABASE_URL and _KEY are needed in .env');
    for (let i = 0; i < missing.length; i += 40) {
      const slugs = missing.slice(i, i + 40).join(',');
      const select = 'public_slug,source_language,title,ingredients,instructions,tags,estimated_time_minutes,diets,appliances';
      const res = await fetch(`${url}/rest/v1/recipe_cards?select=${select}&public_slug=in.(${slugs})`, {
        headers: { apikey: key, authorization: `Bearer ${key}` },
      });
      if (!res.ok) throw new Error(`Hub answered ${res.status}`);
      kept = kept.concat(await res.json());
    }
    await writeJson(path, kept);
  }
  const bySlug = new Map(kept.map((recipe) => [recipe.public_slug, recipe]));
  return file.library.flatMap(({ slug }) => bySlug.get(slug) ?? []);
}

/** The app's search before PIN-118: every word must be in the title, ingredients or tags. In library order, like the app. */
export function wordSearch(query: string, library: LibraryRecipe[]): string[] {
  const search = parseRecipeSearch(query);
  return library
    .filter((recipe) => matchesRecipeSearch(recipeSearchText(recipe, 'tags').toLocaleLowerCase(), search))
    .map((recipe) => recipe.public_slug);
}

type Row = {
  rankings: string[][];
  name: string;
  shape: string;
  recalls: (number | null)[];
  ranks: (number | null)[];
  same: (number | null)[];
  cross: (number | null)[];
  length: number | null;
  p50: number | null;
  p95: number | null;
  perThousand: number | null;
};

export async function searchCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const file = await readJson<CaseFile>(CASES);
  const library = await loadLibrary(file);
  const { cases } = file;
  const language = new Map(library.map((recipe) => [recipe.public_slug, recipe.source_language]));

  const score = (name: string, shape: string, rankings: string[][], vectors: Vectors | null): Row => {
    const clean = rankings.map((ranking, i) => ranking.filter((slug) => !cases[i].unsure.includes(slug)));
    const only = (i: number, same: boolean) => {
      const keep = (slug: string) => (language.get(slug) === cases[i].lang) === same;
      return recallAt(clean[i].filter(keep), cases[i].relevant.filter(keep));
    };
    return {
      rankings: clean,
      name,
      shape,
      recalls: clean.map((ranking, i) => recallAt(ranking, cases[i].relevant)),
      ranks: clean.map((ranking, i) => reciprocalRank(ranking, cases[i].relevant)),
      same: clean.map((_, i) => only(i, true)),
      cross: clean.map((_, i) => only(i, false)),
      length: vectors?.documents[0].length ?? null,
      p50: vectors && percentile(vectors.queryMs, 50),
      p95: vectors && percentile(vectors.queryMs, 95),
      perThousand: vectors && (vectors.docCost / library.length) * 1000,
    };
  };
  const byVector = (vectors: Vectors) =>
    vectors.queries.map((query) =>
      library
        .map((recipe, i) => ({ slug: recipe.public_slug, near: cosine(query, vectors.documents[i]) }))
        .sort((a, b) => b.near - a.near)
        .map((hit) => hit.slug)
    );

  const words = cases.map((c) => wordSearch(c.query, library));
  const rows: Row[] = [score('the app’s search today', 'tags', words, null)];
  const chosen = CANDIDATES.filter((c) => !flags.only || c.name.includes(flags.only));
  const shapes = (flags.shapes ?? 'ingredients,tags,steps').split(',') as SearchTextShape[];
  await pool(chosen, 9, async (candidate) => {
    for (const shape of shapes) {
      const lengths = flags.lengths ? flags.lengths.split(',').map(Number) : [undefined];
      for (const dimensions of lengths) {
        try {
          const model = dimensions ? { ...candidate, dimensions } : candidate;
          const [documents, queries] = await Promise.all([
            documentVectors(model, library.map((recipe) => recipeSearchText(recipe, shape))),
            queryVectors(model, cases.map((c) => c.query)),
          ]);
          const vectors: Vectors = { ...documents, ...queries };
          const near = byVector(vectors);
          rows.push(score(candidate.name, shape, near, vectors));
          if (flags.hybrid) rows.push(score(`${candidate.name} + words`, shape, near.map((r, i) => fuse([r, words[i]])), vectors));
        } catch (err) {
          console.log(`${candidate.name} / ${shape}: ${err instanceof Error ? err.message : err}`);
        }
      }
    }
  });
  rows.sort((a, b) => mean(b.recalls)! - mean(a.recalls)!);

  const pct = (value: number | null) => (value === null ? '–' : `${Math.round(value * 100)}%`);
  const per = (row: Row, lang: string) => pct(mean(row.recalls.filter((_, i) => cases[i].lang === lang)));
  const best = rows[0].recalls.map((v) => v ?? 0);
  const scored = cases.map((c, i) => (c.relevant.length > 0 ? i : -1)).filter((i) => i >= 0);
  const behind = (row: Row) => {
    const [low, high] = differenceRange(scored.map((i) => best[i]), scored.map((i) => row.recalls[i] ?? 0));
    return `${Math.round(low * 100)} to ${Math.round(high * 100)}`;
  };
  const lines = [
    '| Model | Text | Found in top 10 | Behind the best, points (95%) | First right result (MRR) | Same language | Other languages | en | he | es | ar | ru | Length | Search p50 / p95 | $ per 1,000 recipes |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) =>
      `| ${r.name} | ${r.shape} | ${pct(mean(r.recalls))} | ${r === rows[0] ? '–' : behind(r)} | ${mean(r.ranks)!.toFixed(2)} | ${
        pct(mean(r.same))
      } | ${pct(mean(r.cross))} | ${['en', 'he', 'es', 'ar', 'ru'].map((l) => per(r, l)).join(' | ')} | ${r.length ?? '–'} | ${
        r.p50 === null ? '–' : `${Math.round(r.p50)} / ${Math.round(r.p95!)} ms`
      } | ${r.perThousand === null ? '–' : r.perThousand.toFixed(4)} |`
    ),
  ];
  const text = `${lines.join('\n')}\n`;
  console.log(text);
  if (flags.misses) {
    const title = new Map(library.map((recipe) => [recipe.public_slug, recipe.title]));
    rows[0].rankings.forEach((ranking, i) => {
      const { query, relevant } = cases[i];
      const wrong = ranking.slice(0, Math.min(TOP, relevant.length)).filter((slug) => !relevant.includes(slug));
      const missed = relevant.filter((slug) => !ranking.slice(0, TOP).includes(slug));
      if (wrong.length + missed.length === 0) return;
      console.log(`${query} (${relevant.length})\n  wrong: ${wrong.map((x) => title.get(x)).join(' | ')}\n  missed: ${missed.map((x) => title.get(x)).join(' | ')}`);
    });
  }
  if (flags.out) await Deno.writeTextFile(`${RESULTS}${flags.out}`, text);
}

// ---- labels ----

const LABELLERS = ['anthropic/claude-opus-5.6', 'openai/gpt-6.2-sol'];

/** Fills `relevant` and `unsure` in cases/search.json: two models mark every recipe for every search on their own. */
export async function searchLabelCommand(): Promise<void> {
  const file = await readJson<CaseFile>(CASES);
  const library = await loadLibrary(file);
  // Only the new ones: a label that is there was read through by hand.
  const unlabelled = file.cases.filter((c) => !c.relevant);
  if (unlabelled.length === 0) return console.log('Every search has its labels. Set `relevant` to null to redo one.');
  const system = [
    'You label a test set for recipe search. You get recipes and a numbered list of searches. For each recipe, list the',
    'searches it is a right answer to: a cook who typed that search would be satisfied to see this recipe. Go by "what',
    'counts", and check it against the ingredients and steps, not the title alone. The language of the recipe never',
    'matters: a Hebrew recipe can be right for a Spanish search. Be strict: when a stated condition fails (it is baked',
    'and the search says no baking; it has butter and the search says vegan), it is not a right answer. Most recipes',
    'match none or a few.',
  ].join(' ');
  const searches = unlabelled.map((c) => `${c.id}: "${c.query}". What counts: ${c.intent}`).join('\n');
  const schema = {
    type: 'object',
    properties: {
      recipes: {
        type: 'array',
        items: {
          type: 'object',
          properties: { number: { type: 'integer' }, searches: { type: 'array', items: { type: 'string' } } },
          required: ['number', 'searches'],
        },
      },
    },
    required: ['recipes'],
  };
  const batches = Array.from({ length: Math.ceil(library.length / 10) }, (_, i) => i * 10);
  let cost = 0;
  const marks = await Promise.all(LABELLERS.map(async (model) => {
    const yes = new Set<string>();
    await pool(batches, 8, async (start) => {
      const recipes = library.slice(start, start + 10).map((recipe, i) => {
        const { estimated_time_minutes: minutes } = recipe as { estimated_time_minutes?: number };
        return `### Recipe ${start + i}${minutes ? ` (${minutes} minutes)` : ''}\n${recipeSearchText(recipe, 'steps').slice(0, 3500)}`;
      }).join('\n\n');
      const answer = await chatJson<{ recipes: { number: number; searches: string[] }[] }>({
        model,
        system,
        content: `Searches:\n${searches}\n\n${recipes}`,
        schema,
        name: 'search_labels',
        reasoning: 'medium',
        maxTokens: 12000,
      });
      cost += answer.costUsd;
      const seen = new Set(answer.data.recipes.map((r) => r.number));
      for (let n = start; n < Math.min(start + 10, library.length); n += 1) {
        if (!seen.has(n)) console.log(`${model} left out recipe ${n}`);
      }
      for (const { number, searches: ids } of answer.data.recipes) {
        for (const id of ids) yes.add(`${id} ${library[number]?.public_slug}`);
      }
    });
    return yes;
  }));
  for (const c of unlabelled) {
    const votes = library.map((r) => ({ slug: r.public_slug, yes: marks.filter((m) => m.has(`${c.id} ${r.public_slug}`)).length }));
    c.relevant = votes.filter((v) => v.yes === 2).map((v) => v.slug);
    c.unsure = votes.filter((v) => v.yes === 1).map((v) => v.slug);
  }
  await writeJson(CASES, file);
  console.log(`$${cost.toFixed(2)}`);
}
