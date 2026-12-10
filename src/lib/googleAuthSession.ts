/**
 * On Android, Google's redirect (pinch://auth-callback?code=…) reaches the app twice: expo-web-browser hands it to
 * the sign-in screen, and Expo Router opens /auth-callback with it. Both used the one-time code; the second got
 * `flow_state_not_found`, and /auth-callback sent new accounts back to onboarding as if they weren't signed in.
 *
 * While the sign-in screen's browser is open, +native-intent drops the router's copy, so only the sign-in screen
 * uses the code. A cold start (Android closed the app while the browser was open) still goes to /auth-callback.
 */
let sessionOpen = false;

export function setGoogleAuthSessionOpen(open: boolean): void {
  sessionOpen = open;
}

/** An auth-callback link that arrived while the app was running: matches pinch://auth-callback and /auth-callback. */
function isAuthCallbackLink(path: string): boolean {
  return /(?:^|:\/\/|\/)auth-callback(?=[/?#]|$)/.test(path);
}

/** True when the router should leave this link alone because the open Google sign-in will finish it. */
export function isHandledByGoogleAuthSession(path: string, initial: boolean): boolean {
  return sessionOpen && !initial && isAuthCallbackLink(path);
}
