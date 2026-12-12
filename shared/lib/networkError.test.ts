import { describe, expect, it } from 'vitest';

import { isNetworkError } from './networkError';

describe('isNetworkError', () => {
  it.each([
    ['React Native', new TypeError('Network request failed')],
    ['a timeout', new TypeError('Network request timed out')],
    ['Chrome', new TypeError('Failed to fetch')],
    ['Safari', new TypeError('Load failed')],
    ['a database read that got no answer', { message: 'TypeError: Network request failed', code: '' }],
    ['a session refresh that got no answer', { name: 'AuthRetryableFetchError', message: 'x', status: 0 }],
    ['a function that was never reached', { name: 'FunctionsFetchError', message: 'Failed to send a request' }],
  ])('%s', (_name, err) => {
    expect(isNetworkError(err)).toBe(true);
  });

  it.each([
    ['a server answer', { message: 'permission denied for table recipes', code: '42501' }],
    ['a 503 on a session refresh', { name: 'AuthRetryableFetchError', message: 'x', status: 503 }],
    ['an ordinary error', new Error('Recipe not found.')],
    ['nothing', null],
    ['a string', 'Network request failed'],
  ])('not %s', (_name, err) => {
    expect(isNetworkError(err)).toBe(false);
  });
});
