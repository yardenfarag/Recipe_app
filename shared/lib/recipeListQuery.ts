import { matchesByWords, parseLibrarySearch, pickByMeaning, type MeaningHit } from './librarySearch';
import { isOwnVersion } from './ownVersion';
import { resolveRecipeCalories } from './recipeCalories';
import { HIGH_PROTEIN_GRAMS, proteinPerServing } from './recipeNutrition';
import { CostEstimate, EffortLevel, Recipe } from '../types/recipe';

export type RecipeSortKey = 'newest' | 'time_asc' | 'calories_asc' | 'protein_desc' | 'cost_asc' | 'title_asc' | 'effort_asc';

export const RECIPE_SORT_OPTIONS: { key: RecipeSortKey; label: string; icon: string }[] = [
  { key: 'newest', label: 'Newest', icon: 'time-outline' },
  { key: 'time_asc', label: 'Quickest', icon: 'timer-outline' },
  { key: 'title_asc', label: 'A–Z', icon: 'text-outline' },
  { key: 'calories_asc', label: 'Lowest cal', icon: 'flame-outline' },
  { key: 'protein_desc', label: 'Most protein', icon: 'barbell-outline' },
  { key: 'cost_asc', label: 'Cheapest', icon: 'pricetag-outline' },
  { key: 'effort_asc', label: 'Easiest', icon: 'fitness-outline' },
];

const COST_RANK: Record<CostEstimate, number> = { $: 0, $$: 1, $$$: 2 };
const EFFORT_RANK: Record<EffortLevel, number> = { Easy: 0, Medium: 1, Hard: 2 };

interface RecipeSortValues {
  titleKey: string;
  searchHaystack: string;
  tagSet: Set<string>;
  minutes: number | null;
  caloriesPerServing: number | null;
  proteinPerServing: number | null;
  costRank: number | null;
  effortRank: number | null;
  createdAt: number;
}

function buildSortValues(recipe: Recipe): RecipeSortValues {
  const ingredientNames = recipe.ingredients.map((i) => i.name);
  // A saved translation's words count too, so a recipe shown in the app's language is found in it.
  const translated = Object.values(recipe.translations ?? {}).flatMap((content) => [
    content.title,
    ...(content.ingredients ?? []).map((i) => i.name),
  ]);
  const tags = (recipe.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const displayTitle = recipe.display_title?.trim() || recipe.title;
  const searchHaystack = [recipe.title, displayTitle, ...ingredientNames, ...translated, ...tags]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase();

  return {
    titleKey: displayTitle.trim().toLocaleLowerCase(),
    searchHaystack,
    tagSet: new Set(tags),
    minutes: recipe.estimated_time_minutes ?? null,
    caloriesPerServing:
      recipe.calories != null
        ? resolveRecipeCalories(recipe.calories, recipe.servings).perServing
        : null,
    proteinPerServing: proteinPerServing(recipe),
    costRank: recipe.cost_estimate != null ? COST_RANK[recipe.cost_estimate] : null,
    effortRank: recipe.effort_level != null ? EFFORT_RANK[recipe.effort_level] : null,
    createdAt: recipe.created_at ? Date.parse(recipe.created_at) || 0 : 0,
  };
}

function compareNullableAsc(a: number | null, b: number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}

function compareRecipes(a: RecipeSortValues, b: RecipeSortValues, sort: RecipeSortKey): number {
  switch (sort) {
    case 'time_asc':
      return compareNullableAsc(a.minutes, b.minutes);
    case 'calories_asc':
      return compareNullableAsc(a.caloriesPerServing, b.caloriesPerServing);
    case 'protein_desc':
      // Most first, but a recipe with no estimate still goes last.
      if (a.proteinPerServing == null || b.proteinPerServing == null) {
        return compareNullableAsc(a.proteinPerServing, b.proteinPerServing);
      }
      return b.proteinPerServing - a.proteinPerServing;
    case 'cost_asc':
      return compareNullableAsc(a.costRank, b.costRank);
    case 'effort_asc':
      return compareNullableAsc(a.effortRank, b.effortRank);
    case 'title_asc':
      return a.titleKey.localeCompare(b.titleKey);
    case 'newest':
    default:
      return b.createdAt - a.createdAt;
  }
}

export type LibraryFilterOptions = {
  searchQuery?: string;
  /** What the search by meaning answered for this query (PIN-118). Shown under what the words find. */
  meaning?: readonly MeaningHit[] | null;
  sort?: RecipeSortKey;
  /** OR filter — recipe matches if it has any selected tag. */
  selectedTags?: string[];
  /** When set, only recipes whose id is in this set. */
  recipeIdAllowlist?: Set<string> | null;
};

/** Filters by search / tags / collection allowlist and sorts — safe for useMemo. */
export function filterAndSortRecipes(
  recipes: Recipe[],
  searchQueryOrOptions: string | LibraryFilterOptions,
  sortArg: RecipeSortKey = 'newest',
): Recipe[] {
  const options: LibraryFilterOptions =
    typeof searchQueryOrOptions === 'string'
      ? { searchQuery: searchQueryOrOptions, sort: sortArg }
      : searchQueryOrOptions;

  const search = parseLibrarySearch(options.searchQuery ?? '');
  const sort = options.sort ?? 'newest';
  const selectedTags = (options.selectedTags ?? [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const allowlist = options.recipeIdAllowlist;

  const withValues = recipes.map((recipe) => ({
    recipe,
    values: buildSortValues(recipe),
  }));

  const inScope = withValues.filter(({ recipe, values }) => {
    if (allowlist && !allowlist.has(recipe.id)) return false;
    if (selectedTags.length > 0) {
      const hit = selectedTags.some((tag) => values.tagSet.has(tag));
      if (!hit) return false;
    }
    return true;
  });
  const byWords = inScope.filter(({ recipe, values }) => matchesByWords(search, recipe, values.searchHaystack, values.titleKey));
  let byMeaning: typeof inScope = [];
  if (options.meaning?.length) {
    const found = new Set(byWords.map(({ recipe }) => recipe.id));
    const inScopeById = new Map(inScope.map((item) => [item.recipe.id, item]));
    byMeaning = pickByMeaning(search, options.meaning, (id) => inScopeById.get(id)?.recipe)
      .filter((recipe) => !found.has(recipe.id))
      .map((recipe) => inScopeById.get(recipe.id)!);
  }
  // In the usual order the words' answers come first and the others follow by how near they are. A chosen order
  // ("Quickest") is for the whole list.
  const [toSort, after] = sort === 'newest' ? [byWords, byMeaning] : [[...byWords, ...byMeaning], []];

  return toSort
    .sort((a, b) => {
      const primary = compareRecipes(a.values, b.values, sort);
      if (primary !== 0) return primary;
      return a.values.titleKey.localeCompare(b.values.titleKey);
    })
    .concat(after)
    .map(({ recipe }) => recipe);
}

/** Whether the words typed find anything on their own. */
export function wordsFindSomething(recipes: Recipe[], searchQuery: string): boolean {
  const search = parseLibrarySearch(searchQuery);
  return recipes.some((recipe) => {
    const values = buildSortValues(recipe);
    return matchesByWords(search, recipe, values.searchHaystack, values.titleKey);
  });
}

export function isRecipeLibraryFiltered(
  searchQuery: string,
  sort: RecipeSortKey,
  selectedTags: string[] = [],
  collectionId: string | null = null,
): boolean {
  return (
    searchQuery.trim().length > 0 ||
    sort !== 'newest' ||
    selectedTags.length > 0 ||
    collectionId != null
  );
}

/** Recipes pinned for the library Favorites section. */
export function getFavoriteRecipes(recipes: Recipe[]): Recipe[] {
  return recipes.filter((recipe) => recipe.is_favorite === true);
}

/** The Library's on-or-off filters (PIN-226). Several on means a recipe must pass all of them. */
export type RecipeQuickFilter = 'under30' | 'veggie' | 'highProtein' | 'neverCooked' | 'atHome' | 'ownVersion';

export const RECIPE_QUICK_FILTERS: RecipeQuickFilter[] = [
  'under30',
  'veggie',
  'highProtein',
  'neverCooked',
  'atHome',
  'ownVersion',
];

const VEGGIE_TAGS = new Set(['vegetarian', 'vegan', 'veggie']);

/** Whether most of a recipe is at home (`mostlyAtHome` in pantry.ts). */
export type AtHomeTest = (recipe: Recipe) => boolean;

/** `atHome` without its test (the pantry isn't read yet) lets every recipe through. */
export function matchesQuickFilter(recipe: Recipe, filter: RecipeQuickFilter, isMostlyAtHome?: AtHomeTest | null): boolean {
  switch (filter) {
    case 'under30':
      // A recipe with no time estimate may take longer, so it isn't promised as quick.
      return recipe.estimated_time_minutes != null && recipe.estimated_time_minutes <= 30;
    case 'veggie':
      // The diet check reads the ingredients, so it wins; the tags are for recipes it hasn't reached.
      if (recipe.diets) return recipe.diets.some((diet) => VEGGIE_TAGS.has(diet));
      return (recipe.tags ?? []).some((tag) => VEGGIE_TAGS.has(tag.trim().toLowerCase()));
    case 'highProtein':
      // No estimate, or calories the cook set by hand: not promised, like a recipe with no time.
      return (proteinPerServing(recipe) ?? 0) >= HIGH_PROTEIN_GRAMS;
    case 'neverCooked':
      return !recipe.last_cooked_at;
    case 'atHome':
      return isMostlyAtHome ? isMostlyAtHome(recipe) : true;
    case 'ownVersion':
      // The rule of the card's mark, so the list is exactly the marked cards.
      return isOwnVersion(recipe);
    default:
      return true;
  }
}

export function applyQuickFilters(recipes: Recipe[], filters: RecipeQuickFilter[], isMostlyAtHome?: AtHomeTest | null): Recipe[] {
  if (filters.length === 0) return recipes;
  return recipes.filter((recipe) => filters.every((filter) => matchesQuickFilter(recipe, filter, isMostlyAtHome)));
}

/** Turns a filter on or off. */
export function toggleQuickFilter(filters: RecipeQuickFilter[], filter: RecipeQuickFilter): RecipeQuickFilter[] {
  return filters.includes(filter) ? filters.filter((item) => item !== filter) : [...filters, filter];
}

/** Reads quick filters from text such as an address ("under30,veggie"), dropping anything unknown. */
export function parseQuickFilters(value: string | null | undefined): RecipeQuickFilter[] {
  const wanted = new Set((value ?? '').split(',').map((part) => part.trim()));
  return RECIPE_QUICK_FILTERS.filter((filter) => wanted.has(filter));
}
