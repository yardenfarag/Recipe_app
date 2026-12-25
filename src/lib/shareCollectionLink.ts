import type { TFunction } from 'i18next';

import { captureCollectionShared } from '@/lib/analytics';
import { saveFailedText } from '@/lib/failureText';
import { shareRecipe } from '@/lib/shareRecipe';
import { CollectionShareError, shareCollection } from '@shared/lib/supabase/collectionShare';
import { showToast } from '@shared/lib/toast';
import type { RecipeCollection } from '@shared/types/collection';

/** Makes the link to a collection, or updates the one it has, and opens the system share sheet (PIN-220). */
export async function shareCollectionLink(collection: RecipeCollection, t: TFunction): Promise<void> {
  if (collection.recipeIds.length === 0) {
    showToast(t('sharedCollection.empty'), 'error');
    return;
  }
  try {
    const { url, count, total } = await shareCollection(collection.id);
    if ((await shareRecipe({ title: collection.name, url })) === 'dismissed') return;
    captureCollectionShared('shared');
    if (count < total) showToast(t('sharedCollection.partial', { count, total }));
  } catch (err) {
    const empty = err instanceof CollectionShareError && err.code === 'collection_empty';
    showToast(empty ? t('sharedCollection.empty') : saveFailedText(err, t, t('sharedCollection.failed')), 'error');
  }
}
