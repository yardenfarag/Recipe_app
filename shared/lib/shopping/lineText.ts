/** What the apps say about the lines of the shopping list (ADR 057), so both say the same. */
import type { TFunction } from 'i18next';

import type { ShoppingListItem } from '../../types/shoppingList';
import type { Household } from '../../types/household';
import type { CulinaryUnitLanguage } from '../culinaryUnits';
import { memberWhoAdded } from '../household';
import { amountText } from './amounts';
import type { AddedToLines, ShoppingLine } from './lines';
import type { RecipeNames } from './recipeNames';

/** "From 3 recipes", under the name of a line of several rows. Null for a line of one. */
export function originsText(line: ShoppingLine, t: TFunction): string | null {
  if (line.items.length < 2) return null;
  return line.recipeCount > 1 ? t('list.fromRecipesCount', { count: line.recipeCount }) : t('list.linesInOne', { count: line.items.length });
}

/** Whether a line of one shows another name than the one that was saved. */
export const isRenamed = (line: ShoppingLine) => line.items.length === 1 && line.items[0].name.trim() !== line.name;

/** One saved row, for the view that opens from a line: as it was written, how much, and where it came from. */
export function originalRow(
  item: ShoppingListItem,
  { names, household, language }: { names: RecipeNames; household: Pick<Household, 'members'> | null | undefined; language: CulinaryUnitLanguage },
  t: TFunction,
) {
  const member = memberWhoAdded(household, item.addedBy);
  const ids = item.sourceRecipeIds ?? [];
  const titles = ids.map((id) => names.titleOf(id)).filter((title) => title !== null);
  return {
    id: item.id,
    name: item.name,
    amount: amountText([item], language),
    from: [
      ids.length === 0 ? t('list.typedIn') : titles.length > 0 ? titles.join(' · ') : t('list.aRecipe'),
      member ? t('household.addedBy', { name: member.displayName }) : null,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** After adding a recipe: what was on the list already. Empty when nothing was. */
export function alreadyListedNote({ joined, separate }: Pick<AddedToLines, 'joined' | 'separate'>, t: TFunction): string {
  const notes: string[] = [];
  if (joined.length === 1) notes.push(t('list.joinedNamed', { name: joined[0].name }));
  if (joined.length > 1) notes.push(t('list.joined', { count: joined.length }));
  if (separate.length === 1) notes.push(t('recipe.alreadyOnListNamed', { name: separate[0] }));
  if (separate.length > 1) notes.push(t('recipe.alreadyOnList', { count: separate.length }));
  return notes.join(' ');
}
