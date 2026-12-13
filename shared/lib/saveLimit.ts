import { isNetworkError } from './networkError';

/** How long a save may take before it counts as failed. */
export const SAVE_LIMIT_MS = 30_000;

/** The message is one `isNetworkError` knows. */
class SaveTimedOut extends Error {
  constructor() {
    super('Network request timed out');
    this.name = 'SaveTimedOut';
  }
}

/**
 * Runs a save, and gives up when no answer comes: iOS sometimes loses one (PIN-204), and later saves wait for this
 * one (PIN-199). It may still reach the server afterwards, so read again: see `mayHaveSaved`.
 */
export async function withSaveLimit<T>(save: () => Promise<T>, limitMs = SAVE_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      save(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SaveTimedOut()), limitMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether a failed save may have reached the server, so that asking it again makes sense. Without a connection it doesn't. */
export function mayHaveSaved(err: unknown): boolean {
  return err instanceof SaveTimedOut || !isNetworkError(err);
}
