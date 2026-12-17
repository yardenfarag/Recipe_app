import { describe, expect, it } from 'vitest';

import { formatResetDate, nextFreeReset } from './freeCreditsReset';

describe('when the free credits come back', () => {
  it('is the first of next month, in UTC, also over New Year', () => {
    expect(nextFreeReset(new Date('2026-11-21T10:00:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(nextFreeReset(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it("is written in the reader's language", () => {
    expect(formatResetDate(new Date('2026-12-01T00:00:00Z'), 'en')).toBe('December 1');
    expect(formatResetDate(new Date('2026-12-01T00:00:00Z'), 'es')).toBe('1 de diciembre');
  });
});
