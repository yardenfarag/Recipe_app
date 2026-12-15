const everything = new Set<() => void>();

/**
 * One of something for the person signed in, shared by every screen that shows it: a change made on one screen is on
 * the others at once, and a screen opened mid-save doesn't read the old value back (PIN-199). Another account gets a
 * new one. `isCurrent` turns false when that happens, or on sign-out, for work that is still going on then.
 */
export function perUser<T>(create: (userId: string, isCurrent: () => boolean) => T): (userId: string) => T {
  let current: { userId: string; value: T } | null = null;
  everything.add(() => {
    current = null;
  });
  return (userId) => {
    if (current?.userId !== userId) {
      const made: { userId: string; value: T } = { userId, value: create(userId, () => current === made) };
      current = made;
    }
    return current.value;
  };
}

/** Call on sign-out: nothing made with `perUser` outlasts the session. */
export function forgetPerUser(): void {
  for (const forget of everything) forget();
}
