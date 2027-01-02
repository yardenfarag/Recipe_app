import { useSyncExternalStore } from 'react';

/**
 * How tall the bar fixed to the bottom of the screen on show is (the recipe page's "Start cooking"), so a toast sits
 * above it instead of over its buttons (PIN-259). 0 without one.
 */
let clearance = 0;
const listeners = new Set<() => void>();

const read = () => clearance;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setToastClearance(height: number): void {
  if (height === clearance) return;
  clearance = height;
  for (const listener of listeners) listener();
}

export function useToastClearance(): number {
  return useSyncExternalStore(subscribe, read, read);
}
