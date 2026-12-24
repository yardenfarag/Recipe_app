import { handler } from '../_shared/core/handler.ts';
import { saveSharedCollection, shareCollection, sharedCollection, sharedCollectionRecipe } from '../_shared/recipes/collectionShare.ts';
import { parseCollectionShareRequest } from '../_shared/recipes/collectionShareRequest.ts';

/**
 * A collection shared with a link (PIN-220, docs/adr/048-share-a-collection.md). POST one of:
 *
 * { action: 'share', collection_id }    → { token, count, total }. The owner; sharing again refreshes the copy.
 * { action: 'get', token }              → { collection: { name, own, recipes: [{ id, title, … , saved_id? }] } }
 * { action: 'recipe', token, recipe_id } → { recipe, version, collection_name, saved_id? }
 * { action: 'save', token, recipe_id? } → { recipe_ids, added, collection_id }. Without a recipe_id: all of them.
 *
 * `get` and `recipe` need no account; signed in, `saved_id` is the recipe they already have. Codes: invalid_request (400),
 * collection_empty (400), auth_required (401), share_not_found (404), collection_not_found (404), share_failed,
 * share_unavailable, claim_failed (500).
 */
handler(
  { name: 'collection-share', auth: 'optional', maxBodyBytes: 2_000, input: parseCollectionShareRequest },
  async ({ input, user, authed, admin, requireUser, fail }) => {
    switch (input.action) {
      case 'get':
        return { status: 'ok', collection: await sharedCollection(admin, input.token, user?.id ?? null) };
      case 'recipe':
        return { status: 'ok', ...(await sharedCollectionRecipe(admin, input.token, input.recipeId, user?.id ?? null)) };
      case 'save':
        return { status: 'ok', ...(await saveSharedCollection(admin, input.token, requireUser().id, input.recipeId)) };
      case 'share': {
        const owner = requireUser();
        if (!authed) throw fail('authMissing');
        return { status: 'ok', ...(await shareCollection(admin, authed, owner.id, input.collectionId)) };
      }
    }
  },
);
