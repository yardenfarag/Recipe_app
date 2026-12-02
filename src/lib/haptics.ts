/**
 * Hotfix 1.0.12 only (PIN-204 over-the-air update): the 1.0.12 store builds don't have the expo-haptics native module
 * (PIN-191 came later), so every haptic is a no-op here. Same names as master's src/lib/haptics.ts, so the remix code
 * that calls them runs unchanged. The next store build replaces this with the real module.
 */
const noop = () => undefined;

export const hapticsSupported = false;

export const haptics = {
  saved: noop,
  step: noop,
  timerDone: noop,
  cooked: noop,
  tick: noop,
  refresh: noop,
  error: noop,
  remixReady: noop,
  remixApplied: noop,
};
