const listeners = new Set<() => void>();

/** An open plan reads itself again when a meal was saved somewhere else in the app, such as from a recipe's page. */
export function onPlanChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call once a meal was saved without the plan's own store. */
export function planChanged(): void {
  for (const listener of [...listeners]) listener();
}
