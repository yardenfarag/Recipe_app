// PIN-118 eval: the Library's search as the app does it, against today's word search and the vectors alone.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts search-library [--misses] [--out=search-library.md]
// The same searches and recipes as search.ts, through the shared code both apps use (shared/lib/librarySearch.ts).
// Besides what is found, it scores what shouldn't be shown: a vector search always has an answer, so it needs a floor.

import { matchesByWords, MEANING_MARGIN, MEANING_MOST, parseLibrarySearch, pickByMeaning } from '../shared/lib/librarySearch.ts';
import { RECIPE_EMBEDDING, SEARCH_FLOOR } from '../supabase/functions/_shared/llm/embeddings.ts';
import { recipeSearchText } from '../supabase/functions/_shared/recipes/recipeSearchText.ts';
import { readJson, RESULTS } from './lib.ts';
import { type CaseFile, CASES, documentVectors, type LibraryRecipe, loadLibrary, queryVectors, wordSearch } from './search.ts';
import { cosine, fuse, mean, recallAt } from './searchScore.ts';

export async function searchLibraryCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const { cases, library: slugs } = await readJson<CaseFile>(CASES);
  const library = await loadLibrary({ cases, library: slugs, about: '' });
  const bySlug = new Map(library.map((recipe) => [recipe.public_slug, recipe]));
  const searches = cases.map((c) => parseLibrarySearch(c.query));

  const model = { ...RECIPE_EMBEDDING, name: 'voyage-4-large' };
  const [{ documents }, { queries }] = await Promise.all([
    documentVectors(model, library.map((recipe) => recipeSearchText(recipe, 'steps'))),
    queryVectors(model, cases.map((c) => c.query)),
  ]);
  const hits = queries.map((query) =>
    library.map((recipe, i) => ({ id: recipe.public_slug, score: cosine(query, documents[i]) })).sort((a, b) => b.score - a.score)
  );
  const today = cases.map((c) => wordSearch(c.query, library));
  const words = searches.map((search) => library.filter((recipe) => byWords(search, recipe)).map((recipe) => recipe.public_slug));
  const ALL = 1000;
  const picked = (floor: number, margin: number, most: number) =>
    searches.map((search, i) =>
      search.conditions.text === ''
        ? []
        : pickByMeaning(search, hits[i].filter((hit) => hit.score >= floor), (slug) => bySlug.get(slug), { margin, most })
          .map((recipe) => recipe.public_slug)
    );
  const app = (floor: number, margin: number, most: number) =>
    picked(floor, margin, most).map((found, i) => [...new Set([...words[i], ...found])]);
  const meaningOnly = hits.map((list) => list.map((hit) => hit.id));
  const uncut = picked(-1, 9, ALL);

  const pct = (value: number | null) => (value === null ? '–' : `${Math.round(value * 100)}%`);
  const row = (name: string, lists: string[][]) => {
    const clean = lists.map((list, i) => list.filter((slug) => !cases[i].unsure.includes(slug)));
    const right = (i: number) => clean[i].filter((slug) => cases[i].relevant!.includes(slug)).length;
    const fits = cases.map((c, i) => (c.relevant!.length > 0 ? i : -1)).filter((i) => i >= 0);
    const none = cases.map((c, i) => (c.relevant!.length + c.unsure.length === 0 ? i : -1)).filter((i) => i >= 0);
    const recall = (lang?: string) =>
      pct(mean(fits.filter((i) => !lang || cases[i].lang === lang).map((i) => recallAt(clean[i], cases[i].relevant!))));
    return `| ${name} | ${recall()} | ${pct(mean(fits.map((i) => right(i) / cases[i].relevant!.length)))} | ${
      pct(mean(fits.map((i) => (clean[i].length > 0 ? right(i) / clean[i].length : null))))
    } | ${mean(fits.map((i) => lists[i].length))!.toFixed(0)} | ${none.filter((i) => lists[i].length === 0).length} of ${none.length} | ${
      ['en', 'he', 'es', 'ar', 'ru'].map(recall).join(' | ')
    } |`;
  };
  const lines = [
    '| Search | Found in top 10 | Found at all | Of what is shown, right | Shown | Nothing fits, nothing shown | en | he | es | ar | ru |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    row('today: words only', today),
    row('words, with conditions read', words),
    row('meaning only', meaningOnly),
    row('meaning and words merged by place', meaningOnly.map((list, i) => fuse([list, today[i]]))),
    row('the same, with conditions read', uncut.map((list, i) => fuse([list, words[i]]))),
    row('words first, then meaning, with conditions read', app(-1, 9, ALL)),
    ...(flags.sweep
      ? [0.24, 0.28, 0.32].flatMap((floor) =>
        [0.1, 0.12, 0.15, 0.2].map((margin) => row(`the same, floor ${floor}, margin ${margin}`, app(floor, margin, MEANING_MOST)))
      )
      : []),
    row(`**the app: floor ${SEARCH_FLOOR}, margin ${MEANING_MARGIN}, ${MEANING_MOST} at most**`, app(SEARCH_FLOOR, MEANING_MARGIN, MEANING_MOST)),
  ];
  const text = `${lines.join('\n')}\n`;
  console.log(text);
  if (flags.out) await Deno.writeTextFile(`${RESULTS}${flags.out}`, text);
  if (!flags.misses) return;
  const shown = app(SEARCH_FLOOR, MEANING_MARGIN, MEANING_MOST);
  cases.forEach((c, i) => {
    const nearOf = new Map(hits[i].map((hit) => [hit.id, hit.score.toFixed(2)]));
    const name = (slug: string) => `${bySlug.get(slug)!.title.slice(0, 40)} ${nearOf.get(slug)}`;
    const wrong = shown[i].filter((slug) => !c.relevant!.includes(slug) && !c.unsure.includes(slug));
    const missed = c.relevant!.filter((slug) => !shown[i].includes(slug));
    const top = hits[i][0].score.toFixed(2);
    console.log(`${c.id} ${c.query} → "${searches[i].conditions.text}" top ${top}, right ${c.relevant!.length}, shown ${shown[i].length}`);
    if (wrong.length) console.log(`   wrong ${wrong.length}: ${wrong.slice(0, 4).map(name).join(' | ')}`);
    if (missed.length) console.log(`   missed ${missed.length}: ${missed.slice(0, 4).map(name).join(' | ')}`);
  });
}

function byWords(search: ReturnType<typeof parseLibrarySearch>, recipe: LibraryRecipe): boolean {
  return matchesByWords(search, recipe, recipeSearchText(recipe, 'tags').toLocaleLowerCase(), recipe.title.toLocaleLowerCase());
}
