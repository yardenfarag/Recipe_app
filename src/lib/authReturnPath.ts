/**
 * Where to send someone after they sign in from a shared or Hub recipe, or a household invite, so
 * what they came for isn't lost. Only those in-app pages are allowed: anything else (another site,
 * another screen) is dropped, so the parameter can't be used as an open redirect.
 */
const ALLOWED = /^(?:\/(s|c|hub)\/[A-Za-z0-9_-]{1,128}(\?save=1)?|\/c\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9-]{1,64}(\?save=1)?|\/join\/[A-Za-z0-9_-]{16,128})$/;

export function safeReturnPath(value: string | string[] | null | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const path = raw.trim();
  return ALLOWED.test(path) ? path : null;
}

/** The page to come back to: the same recipe, saving it as soon as the visitor is signed in. */
export function saveAfterSignInPath(kind: 's' | 'c' | 'hub', id: string, recipeId?: string): string | null {
  return safeReturnPath(`/${kind}/${id.trim()}${recipeId ? `/${recipeId}` : ''}?save=1`);
}

/** True for the pages a signed-out visitor may open without onboarding first: a shared or Hub recipe, a shared collection, an event's menu. */
export function isPublicRecipePath(pathname: string): boolean {
  // The list of treats for pets is part of the Hub, not a recipe.
  if (pathname === '/hub/treats') return false;
  return pathname.startsWith('/s/') || pathname.startsWith('/c/') || pathname.startsWith('/hub/') || pathname.startsWith('/m/');
}

/**
 * True for a household invite (docs/adr/034-households.md): it shows whose household it is before asking for an
 * account, so it opens without onboarding or sign-in first, like a shared recipe.
 */
export function isJoinPath(pathname: string): boolean {
  return pathname.startsWith('/join/');
}
