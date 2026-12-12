/**
 * Whether a caught error means the request never got an answer: no connection, a dropped one, or a timeout. Covers
 * what `fetch` throws on iOS, Android and in browsers, and the errors supabase-js wraps it in. An answer from the
 * server, even a failure, is not a network error.
 */
export function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const { name, message } = err as { name?: unknown; message?: unknown };
  if (name === 'AuthRetryableFetchError') {
    // supabase-js uses it for 5xx answers too; those carry the status.
    const status = (err as { status?: unknown }).status;
    return status === 0 || status === undefined;
  }
  if (name === 'FunctionsFetchError') return true;
  return (
    typeof message === 'string' &&
    /network request (failed|timed out)|failed to fetch|fetch failed|load failed|networkerror when|network connection was lost|internet connection appears to be offline/i.test(
      message,
    )
  );
}
