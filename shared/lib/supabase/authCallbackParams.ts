/**
 * Parses OAuth / recovery deep links (query or #hash tokens). The query and the hash are read separately: a link can
 * end in a bare `#` after the code, and joining the two sent Supabase `<code>?`, which it refuses with
 * `flow_state_not_found`.
 */
export function parseAuthCallbackParams(url: string): {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  type?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return {};
  }

  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const get = (key: string) => parsed.searchParams.get(key) ?? hash.get(key) ?? undefined;
  return {
    code: get('code'),
    accessToken: get('access_token'),
    refreshToken: get('refresh_token'),
    tokenHash: get('token_hash'),
    type: get('type'),
  };
}
