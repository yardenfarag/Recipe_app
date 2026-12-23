import { describe, expect, it } from 'vitest';

import { actionBlocked, actionDetails, actionDuration, actionLabel, actionResult, actionWho, type ActionLogRow } from './adminActionLog';

const row: ActionLogRow = {
  key: 'ai:1',
  at: '2026-12-15T10:00:00Z',
  action: 'extract',
  status: 'full',
  background: false,
  user_id: 'u1',
  email: 'cook@example.com',
  is_admin: false,
  guest_install_id: null,
  title: null,
  detail: null,
  platform: null,
  source: null,
  language: null,
  variant: null,
  message: null,
  credits: null,
  cost_usd: null,
  duration_ms: null,
};

describe('the admin log in words', () => {
  it('names AI runs as the dashboard does, and everything else in its own words', () => {
    expect(actionLabel('translate')).toBe('Translation');
    expect(actionLabel('purchase')).toBe('Bought credits');
    expect(actionLabel('ask')).toBe('Ask Pinch');
    expect(actionLabel('recipe_chat')).toBe('Pinchat question');
    expect(actionLabel('something_new')).toBe('Something new');
  });

  it('marks what worked, what broke and what was only stopped by a limit', () => {
    expect(actionResult({ status: 'full' })).toEqual({ text: 'OK', tone: 'good' });
    expect(actionResult({ status: 'metering_error' })).toEqual({ text: 'Metering error', tone: 'bad' });
    expect(actionResult({ status: 'daily_limit' })).toEqual({ text: 'Daily limit', tone: undefined });
    expect(actionResult({ status: 'read_ask' })).toEqual({ text: 'Asked questions first', tone: undefined });
    expect(actionResult({ status: 'read_error' })).toEqual({ text: "Couldn't read the ask", tone: 'bad' });
    expect(actionResult({ status: 'fixed_words' })).toEqual({ text: 'Fixed safety text (word list)', tone: undefined });
    expect(actionResult({ status: 'photo_rejected' })).toEqual({ text: 'Photo not about cooking', tone: undefined });
  });

  it('puts what it was about on one line', () => {
    expect(actionDetails({ ...row, platform: 'tiktok', source: 'video', credits: 1 })).toBe('TikTok · from video · 1 credit');
    expect(actionDetails({ ...row, title: 'Soup', variant: 'high_protein', platform: 'unknown' })).toBe('“Soup” · High protein');
    expect(actionDetails({ ...row, language: 'he' })).toBe('to Hebrew');
    expect(actionDetails(row)).toBe('');
  });

  it('says why a save was blocked, with the text when it was kept', () => {
    const reasons = [
      { field: 'instructions', index: 0, code: 'unsafe' },
      { field: 'instructions', index: 1, code: 'spam' },
    ] as const;
    expect(actionBlocked({ blocked: { reasons: [...reasons], text: [{ field: 'instructions', index: 0, text: 'Add to crockpot' }] } })).toEqual([
      'Step 1, unsafe: “Add to crockpot”',
      'Step 2, spam',
    ]);
    expect(actionBlocked({ blocked: { reasons: [reasons[0]], text: null } })).toEqual(['Step 1, unsafe']);
    expect(actionBlocked(row)).toEqual([]);
  });

  it('says who did it, guests included', () => {
    expect(actionWho(row)).toBe('cook@example.com');
    expect(actionWho({ email: null, user_id: null, guest_install_id: 'abcdefghijkl' })).toBe('Guest abcdefgh');
    expect(actionWho({ email: null, user_id: null, guest_install_id: null })).toBe('Deleted account or server');
  });

  it('says how long it took', () => {
    expect([null, 420, 12_300, 65_000].map(actionDuration)).toEqual(['—', '0.4s', '12s', '1m 5s']);
  });
});
