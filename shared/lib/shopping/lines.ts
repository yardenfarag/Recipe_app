/**
 * The shopping list as it is shown (PIN-257, ADR 057): one line per thing to buy. The rows saved for the household
 * stay as they were added, so nothing is lost, a line can always be taken apart again, and an app from before this
 * still shows a good list. Every change to a line is a change to all its rows (shoppingListStore.ts).
 */
import type { ShoppingListItem } from '../../types/shoppingList';
import { shoppingAisleForName, type ShoppingAisle } from '../shoppingAisles';
import { isPantryStaple } from '../pantryStaples';
import { addAmounts, isUsePhrase, type ListAmount } from './amounts';
import { isLooseFor, readFoodName, type FoodName } from './foodName';
import { NO_RECIPE_NAMES, type NameIn, type RecipeNames } from './recipeNames';

/** `lineGroup` of a row that stays on a line of its own. Any other value: the rows with the same one share a line. */
export const KEPT_SEPARATE = 'separate';

export type ShoppingLine = {
  /** The id of its oldest row. */
  id: string;
  /** The saved rows, oldest first. */
  items: ShoppingListItem[];
  /** What to buy, in the app's language. */
  name: string;
  /** The row that name comes from. */
  nameItemId: string;
  checked: boolean;
  /** What each row says, for amountText() and addAmounts(). */
  amounts: ListAmount[];
  aisle: ShoppingAisle;
  /** How many different recipes it came from. */
  recipeCount: number;
  /** Whether the cook typed any of it (no recipe). */
  typed: boolean;
  /** The other lines still to buy that may be the same thing, for "Combine". */
  alike: string[];
};

export type LineOptions = { language: string; names?: RecipeNames };

type Row = { item: ShoppingListItem; typed: boolean; own: FoodName & { language: string }; shown: (FoodName & { language: string }) | null };
type Draft = { rows: Row[]; kind: 'auto' | 'separate' | 'grouped'; named: Row[] };

const SCRIPTS: [RegExp, string][] = [
  [/[֐-׿]/, 'he'],
  [/[؀-ۿ]/, 'ar'],
  [/[Ѐ-ӿ]/, 'ru'],
];

/** The language of a name nobody labelled: sure for Hebrew, Arabic and Russian, a guess between English and Spanish. */
function languageOf(name: string, appLanguage: string): string {
  return SCRIPTS.find(([script]) => script.test(name))?.[1] ?? (appLanguage === 'es' ? 'es' : 'en');
}

function readRow(item: ShoppingListItem, { language, names = NO_RECIPE_NAMES }: LineOptions): Row {
  const amount = { quantity: item.quantity, unit: item.unit };
  const read = (one: NameIn) => ({ ...readFoodName(one.name, amount), language: one.language });
  const found = names.find(item);
  const typed = !item.sourceRecipeIds?.length || found === null;
  if (found) return { item, typed, own: read(found.own), shown: found.shown ? read(found.shown) : null };
  return { item, typed, own: read({ name: item.name, language: languageOf(item.name, language) }), shown: null };
}

/** What the line shows for this row. What the cook typed stays as typed. */
const nameOf = (row: Row) => (row.typed ? row.item.name.trim() : (row.shown ?? row.own).name);

/**
 * Whether two rows are the same thing to buy. In one language their names decide. Across languages a saved
 * translation must say so, and a food Pinch knows by name never goes with another one it knows.
 */
function sameFood(a: Row, b: Row): boolean {
  if (a.own.language === b.own.language) return a.own.key === b.own.key;
  if (a.own.food && b.own.food) return a.own.key === b.own.key;
  const inLanguage = (row: Row) => new Map([row.own, ...(row.shown ? [row.shown] : [])].map((one) => [one.language, one.key]));
  const ofB = inLanguage(b);
  const shared = [...inLanguage(a)].filter(([language]) => ofB.has(language));
  if (shared.length > 0) return shared.every(([language, key]) => ofB.get(language) === key);
  return a.own.key === b.own.key;
}

const foodOf = (row: Row) => row.own.food ?? row.shown?.food ?? null;
const familyOf = (row: Row) => row.own.family ?? row.shown?.family ?? null;
const byAge = (a: ShoppingListItem, b: ShoppingListItem) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/** Puts rows with the same tick together. `apart`: rows the cook keeps on lines of their own, ticked or not. */
function group(rows: Row[], apart: Row[]): Draft[] {
  const drafts: Draft[] = [];
  const grouped = new Map<string, Draft>();
  const auto: Row[] = [];
  for (const row of rows) {
    const id = row.item.lineGroup;
    if (!id) auto.push(row);
    else if (id === KEPT_SEPARATE) drafts.push({ rows: [row], kind: 'separate', named: [row] });
    else {
      const draft = grouped.get(id);
      if (draft) draft.rows.push(row);
      else {
        const made: Draft = { rows: [row], kind: 'grouped', named: [row] };
        grouped.set(id, made);
        drafts.push(made);
      }
    }
  }

  for (const row of auto) {
    const keptApart = apart.some((other) => sameFood(other, row));
    const home = keptApart
      ? undefined
      : drafts.find(
          (draft) =>
            (draft.kind === 'grouped' && draft.rows.some((other) => sameFood(other, row))) ||
            (draft.kind === 'auto' && draft.rows.every((other) => sameFood(other, row))),
        );
    if (home) {
      home.rows.push(row);
      if (home.kind === 'auto') home.named.push(row);
    } else drafts.push({ rows: [row], kind: keptApart ? 'separate' : 'auto', named: [row] });
  }

  // "Salt" goes with "fine sea salt", when that is the only salt it could be.
  for (const loose of drafts.filter((draft) => draft.kind === 'auto')) {
    const food = foodOf(loose.rows[0]);
    const candidates = drafts.filter((draft) => draft !== loose && draft.rows.some((row) => isLooseFor(food, foodOf(row))));
    const [only] = candidates;
    if (candidates.length !== 1 || only.kind !== 'auto') continue;
    only.rows.push(...loose.rows);
    loose.rows = [];
  }
  return drafts.filter((draft) => draft.rows.length > 0);
}

/** The row with the plainest name: fewest words, then shortest, then the oldest. A line combined by hand keeps its first. */
function pickName({ named, kind }: Draft): Row {
  if (kind === 'grouped') return named[0];
  const size = (row: Row) => nameOf(row).split(' ').length * 1000 + nameOf(row).length;
  return named.reduce((best, row) => (size(row) < size(best) ? row : best));
}

/** Canned tomatoes are not with the vegetables. */
const CAN_AISLES: Partial<Record<ShoppingAisle, ShoppingAisle>> = { produce: 'pantry', seafood: 'pantry', meat: 'pantry', other: 'pantry' };

function aisleOf(rows: Row[], name: string): ShoppingAisle {
  // "1 tsp pepper" has a vegetable's name.
  if (rows.some((row) => row.own.food === 'pepper (spice)' || row.shown?.food === 'pepper (spice)')) return 'spices';
  const names = [...rows.flatMap((row) => [row.own.name, row.shown?.name ?? '', row.item.name]), name].filter(Boolean);
  const aisle = names.map(shoppingAisleForName).find((one) => one !== 'other') ?? 'other';
  return (rows[0].own.canned && CAN_AISLES[aisle]) || aisle;
}

/** Every row's amount, counting "3 garlic cloves" in cloves. */
function amountsOf(rows: Row[]) {
  return rows.map(({ item, own, shown }) => ({
    quantity: item.quantity,
    unit: rows.length > 1 && !item.unit?.trim() && (own.cloves || shown?.cloves) ? 'clove' : item.unit,
  }));
}

/** The list as lines: what is left to buy first, then what is ticked, each by name. */
export function shoppingLines(items: ShoppingListItem[], options: LineOptions): ShoppingLine[] {
  const rows = [...items].sort(byAge).map((item) => readRow(item, options));
  const apart = rows.filter((row) => row.item.lineGroup === KEPT_SEPARATE);
  const drafts = [false, true].flatMap((checked) => group(rows.filter((row) => row.item.checked === checked), apart));

  const lines = drafts.map((draft) => {
    const namedBy = pickName(draft);
    const name = nameOf(namedBy);
    const sorted = draft.rows.map((row) => row.item).sort(byAge);
    const line: ShoppingLine = {
      id: sorted[0].id,
      items: sorted,
      name,
      nameItemId: namedBy.item.id,
      checked: sorted[0].checked,
      amounts: amountsOf(draft.rows),
      aisle: aisleOf([...draft.named, ...draft.rows], name),
      recipeCount: new Set(sorted.flatMap((item) => item.sourceRecipeIds ?? [])).size,
      typed: draft.rows.some((row) => row.typed),
      alike: [],
    };
    return { line, draft };
  });

  const alike = (a: Draft, b: Draft) =>
    a.rows.some((one) => b.rows.some((other) => sameFood(one, other) || (familyOf(one) !== null && familyOf(one) === familyOf(other))));
  for (const { line, draft } of lines) {
    if (line.checked) continue;
    line.alike = lines.filter((other) => other.line !== line && !other.line.checked && alike(draft, other.draft)).map((other) => other.line.id);
  }
  return lines
    .map(({ line }) => line)
    .sort((a, b) => Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name, options.language) || byAge(a.items[0], b.items[0]));
}

/** The lines this name would join or sit next to if it were added now: the ones still to buy. */
export function linesForName(name: string, items: ShoppingListItem[], lines: ShoppingLine[], options: LineOptions): ShoppingLine[] {
  if (!name.trim()) return [];
  const typed: ShoppingListItem = { id: '~typed', name, quantity: null, unit: null, checked: false, created_at: '~', updated_at: '~' };
  const typedLine = shoppingLines([...items, typed], options).find((line) => line.items.some((item) => item.id === typed.id));
  if (!typedLine) return [];
  const joined = new Set(typedLine.items.map((item) => item.id));
  const key = readFoodName(name).key;
  return lines.filter(
    (line) => !line.checked && line.items.some((item) => joined.has(item.id) || readFoodName(item.name, item).key === key),
  );
}

/** New rows of a food the cook keeps on separate lines stay separate too, so the choice outlives the first rows. */
export function rememberSeparate(added: ShoppingListItem[], existing: ShoppingListItem[], options: LineOptions): ShoppingListItem[] {
  const apart = existing.filter((item) => item.lineGroup === KEPT_SEPARATE).map((item) => readRow(item, options));
  if (apart.length === 0) return added;
  return added.map((item) => {
    const row = readRow(item, options);
    return apart.some((other) => sameFood(other, row)) ? { ...item, lineGroup: KEPT_SEPARATE } : item;
  });
}

export type AddedToLines = {
  /** Lines that were on the list already and now hold what was added too. `rest`: the rows they had before. */
  joined: { name: string; rest: string[] }[];
  /** Names already on the list that got a second line, because the cook keeps them separate. */
  separate: string[];
  /** How many lines are new. */
  newLines: number;
};

/** What adding these rows did to the list as it is shown. */
export function addedToLines(existing: ShoppingListItem[], added: ShoppingListItem[], options: LineOptions): AddedToLines {
  const isNew = new Set(added.map((item) => item.id));
  const waiting = existing.filter((item) => !item.checked).map((item) => readRow(item, options));
  const result: AddedToLines = { joined: [], separate: [], newLines: 0 };
  for (const line of shoppingLines([...existing, ...added], options)) {
    const fresh = line.items.filter((item) => isNew.has(item.id));
    if (fresh.length === 0) continue;
    if (fresh.length < line.items.length) {
      result.joined.push({ name: line.name, rest: line.items.filter((item) => !isNew.has(item.id)).map((item) => item.id) });
      continue;
    }
    result.newLines += 1;
    const rows = fresh.map((item) => readRow(item, options));
    if (waiting.some((row) => rows.some((one) => sameFood(one, row)))) result.separate.push(line.name);
  }
  return result;
}

export type LineFields = { name: string; quantity: number | null; unit: string | null };

/** What the edit form starts with. Amounts that don't add up ("2 + 200 g") leave it empty. */
export function editFields(line: ShoppingLine): LineFields {
  if (line.items.length === 1) {
    const [{ quantity, unit }] = line.items;
    return { name: line.name, quantity: isUsePhrase(unit) ? null : quantity, unit };
  }
  const total = addAmounts(line.amounts);
  const only = total.length === 1 ? total[0] : null;
  return { name: line.name, quantity: only?.quantity ?? null, unit: only?.unit || null };
}

/**
 * Only what the cook changed in the form: a name shown in translation must not replace the saved one, and an amount
 * left alone must not replace several.
 */
export function editPatch(line: ShoppingLine, typed: LineFields): Partial<LineFields> {
  const before = editFields(line);
  const name = typed.name.trim();
  const unit = typed.unit?.trim() || null;
  return {
    ...(name && name !== before.name ? { name } : {}),
    ...(typed.quantity !== before.quantity || unit !== (before.unit?.trim() || null) ? { quantity: typed.quantity, unit } : {}),
  };
}

/** The names to remember when the cook always has this at home: the one on screen, and what the recipes call it. */
export function namesToKeep(line: ShoppingLine): string[] {
  return line.items.reduce(
    (names, item) => {
      const { name } = readFoodName(item.name, item);
      return isPantryStaple(name, names) ? names : [...names, name];
    },
    [line.name],
  );
}

export const idsOf = (line: ShoppingLine) => line.items.map((item) => item.id);

/** The rows of this line and of the ones that may be the same thing, for "Combine". */
export const withAlike = (line: ShoppingLine, lines: ShoppingLine[]) => [line, ...lines.filter((other) => line.alike.includes(other.id))];
