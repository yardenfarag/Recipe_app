import { afterEach, describe, expect, it } from 'vitest';

import { isHandledByGoogleAuthSession, setGoogleAuthSessionOpen } from './googleAuthSession';

const CALLBACK = 'pinch://auth-callback?code=abc-123';

describe('isHandledByGoogleAuthSession', () => {
  afterEach(() => setGoogleAuthSessionOpen(false));

  it('leaves the callback link to the open Google sign-in, so its code is used once', () => {
    setGoogleAuthSessionOpen(true);
    expect(isHandledByGoogleAuthSession(CALLBACK, false)).toBe(true);
    expect(isHandledByGoogleAuthSession('pinch:///auth-callback?code=abc', false)).toBe(true);
    expect(isHandledByGoogleAuthSession('/auth-callback?code=abc', false)).toBe(true);
  });

  it('lets the router open /auth-callback when no sign-in is waiting for it', () => {
    expect(isHandledByGoogleAuthSession(CALLBACK, false)).toBe(false);
  });

  it('lets the router open /auth-callback on a cold start, when the sign-in screen is gone', () => {
    setGoogleAuthSessionOpen(true);
    expect(isHandledByGoogleAuthSession(CALLBACK, true)).toBe(false);
  });

  it('never holds back other links', () => {
    setGoogleAuthSessionOpen(true);
    expect(isHandledByGoogleAuthSession('pinch://s/AbC_-123', false)).toBe(false);
    expect(isHandledByGoogleAuthSession('pinch://auth-callback-other', false)).toBe(false);
    expect(isHandledByGoogleAuthSession('pinch://reset-password?code=x', false)).toBe(false);
  });
});
