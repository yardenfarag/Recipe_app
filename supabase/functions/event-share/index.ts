import { handler } from '../_shared/core/handler.ts';
import { parseEventShareRequest } from '../_shared/recipes/eventShareRequest.ts';
import { sharedMenu } from '../_shared/recipes/eventShare.ts';

/**
 * POST { token } → { status: 'ok', event: { name, date, dishes, include_recipes } }
 *
 * The menu of an event (PIN-223) for anyone who has its link, read as it is now. It never says how many guests there
 * are, or anything about what they can't eat. The host makes the link in the app, under row level security, so there
 * is no other action here. Codes: invalid_request (400), menu_not_found (404), menu_unavailable (500).
 */
handler(
  { name: 'event-share', auth: 'none', maxBodyBytes: 2_000, input: parseEventShareRequest },
  async ({ input, admin }) => ({ status: 'ok', event: await sharedMenu(admin, input.token) }),
);
