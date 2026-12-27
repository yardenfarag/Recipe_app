// PIN-116: scores gte-small, the free model built into Supabase, on the same searches. It runs on this computer.
// It needs a package Pinch doesn't, so run it from any other folder after `npm i @huggingface/transformers@3` there:
//   node C:/dev-projects/pinch/eval/searchGteSmall.mjs
// Run eval/cli.ts search once before, so eval/private/search.json exists. Node 22.18 or newer (it reads .ts files).

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { recipeSearchText } from '../supabase/functions/_shared/recipes/recipeSearchText.ts';
import { cosine, mean, recallAt, reciprocalRank } from './searchScore.ts';

const here = createRequire(`${process.cwd()}/`);
const transformers = await import(pathToFileURL(here.resolve('@huggingface/transformers')).href);
const { pipeline } = transformers.pipeline ? transformers : transformers.default;
const run = await pipeline('feature-extraction', 'Supabase/gte-small', { dtype: 'q8' });
const embed = async (text) =>
  (await run(text, { pooling: 'mean', normalize: true, truncation: true })).tolist()[0];

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { library, cases } = read('./cases/search.json');
const recipes = new Map(read('./private/search.json').map((recipe) => [recipe.public_slug, recipe]));
const queries = [];
for (const { query } of cases) queries.push(await embed(query));

for (const shape of ['ingredients', 'tags', 'steps']) {
  const documents = [];
  for (const { slug } of library) documents.push({ slug, vector: await embed(recipeSearchText(recipes.get(slug), shape)) });
  const ranked = cases.map((test, i) =>
    documents
      .filter(({ slug }) => !test.unsure.includes(slug))
      .map(({ slug, vector }) => ({ slug, near: cosine(queries[i], vector) }))
      .sort((a, b) => b.near - a.near)
      .map(({ slug }) => slug),
  );
  const recall = ranked.map((ranking, i) => recallAt(ranking, cases[i].relevant));
  const rank = mean(ranked.map((ranking, i) => reciprocalRank(ranking, cases[i].relevant)));
  const by = ['en', 'he', 'es', 'ar', 'ru'].map((lang) => {
    const share = mean(recall.filter((_, i) => cases[i].lang === lang));
    return `${lang} ${Math.round(share * 100)}%`;
  });
  console.log(`${shape}: found in top 10 ${Math.round(mean(recall) * 100)}%, MRR ${rank.toFixed(2)}, ${by.join(', ')}`);
}
