import { describe, expect, it } from 'vitest';

import { parseAuthCallbackParams } from './authCallbackParams';

describe('parseAuthCallbackParams', () => {
  it('reads PKCE code from query', () => {
    expect(parseAuthCallbackParams('pinch://reset-password?code=abc123')).toEqual({
      code: 'abc123',
      accessToken: undefined,
      refreshToken: undefined,
      tokenHash: undefined,
      type: undefined,
    });
  });

  it('reads implicit-flow tokens from hash fragments', () => {
    expect(
      parseAuthCallbackParams(
        'pinch://reset-password#access_token=at&refresh_token=rt&type=recovery',
      ),
    ).toEqual({
      code: undefined,
      accessToken: 'at',
      refreshToken: 'rt',
      tokenHash: undefined,
      type: 'recovery',
    });
  });

  it('reads token_hash for verifyOtp recovery links', () => {
    expect(
      parseAuthCallbackParams('pinch://reset-password?token_hash=thash&type=recovery'),
    ).toEqual({
      code: undefined,
      accessToken: undefined,
      refreshToken: undefined,
      tokenHash: 'thash',
      type: 'recovery',
    });
  });

  // An iPhone can hand the link back with a fragment after the code; the code must come out unchanged.
  it.each(['#', '#sb=', '#_=_'])('keeps the code intact when the link ends in %s', (ending) => {
    expect(parseAuthCallbackParams(`pinch://auth-callback?code=abc-123${ending}`).code).toBe('abc-123');
    expect(parseAuthCallbackParams(`https://pinch-app.io/app/auth-callback?code=abc-123${ending}`).code).toBe('abc-123');
  });

  it('reads the query and the hash when a link has both', () => {
    expect(
      parseAuthCallbackParams('pinch://reset-password?type=recovery#access_token=at&refresh_token=rt&type=other'),
    ).toEqual({
      code: undefined,
      accessToken: 'at',
      refreshToken: 'rt',
      tokenHash: undefined,
      type: 'recovery',
    });
  });

  it('returns nothing for text that is not a link', () => {
    expect(parseAuthCallbackParams('not a link')).toEqual({});
  });
});
