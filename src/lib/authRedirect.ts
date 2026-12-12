import { makeRedirectUri } from 'expo-auth-session';

const AUTH_SCHEME = 'pinch';

/**
 * Target for OAuth / password-recovery redirects.
 * Supabase only honours URLs on its Redirect URLs allowlist.
 */
export function authRedirectUri(path: string): string {
  return makeRedirectUri({
    scheme: AUTH_SCHEME,
    path,
    preferLocalhost: false,
  });
}
