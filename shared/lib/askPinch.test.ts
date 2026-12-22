import { describe, expect, it } from 'vitest';

import { askAnswer, askIsLink, askPinchVisible, askSources, askStepAt, cantLeaveOutStop, cleanAsk, MAX_ASK_CHARS, recipeIsAsked } from './askPinch';
import type { AskResult } from './supabase/askRecipe';

describe('askPinchVisible', () => {
  it('shows Ask to admins until it is on for everyone', () => {
    expect(askPinchVisible({ isAdmin: false, access: undefined })).toBe(false);
    expect(askPinchVisible({ isAdmin: true, access: undefined })).toBe(true);
    expect(askPinchVisible({ isAdmin: false, access: 'everyone' })).toBe(true);
    expect(askPinchVisible({ isAdmin: true, access: 'off' })).toBe(false);
  });
});

describe('askSources', () => {
  it('reads the stored sources and drops anything that is not an https link with a site', () => {
    const recipe = {
      inspired_by: [
        { site: 'example.co.il', url: 'https://example.co.il/a' },
        { site: 'bad', url: 'javascript:alert(1)' },
        { site: '', url: 'https://x.example' },
        'nope',
      ],
    };
    expect(askSources(recipe)).toEqual([{ site: 'example.co.il', url: 'https://example.co.il/a' }]);
  });

  it('tells an Ask recipe with no sources from a recipe that is not one', () => {
    expect(askSources({ inspired_by: [] })).toEqual([]);
    expect(recipeIsAsked({ inspired_by: [] })).toBe(true);
    expect(recipeIsAsked({ inspired_by: null })).toBe(false);
    expect(recipeIsAsked({})).toBe(false);
    expect(recipeIsAsked(null)).toBe(false);
  });
});

describe('the ask itself', () => {
  it('sends a link alone to import', () => {
    expect(askIsLink('https://example.com/r')).toBe(true);
    expect(askIsLink('shakshuka like on https://example.com')).toBe(false);
  });

  it('is trimmed and capped by characters, not UTF-16 units', () => {
    expect(cleanAsk('  soup ')).toBe('soup');
    expect(Array.from(cleanAsk('🍕'.repeat(600))).length).toBe(MAX_ASK_CHARS);
  });

  it('the wait walks through the steps', () => {
    expect(askStepAt(0)).toBe('read');
    expect(askStepAt(5)).toBe('search');
    expect(askStepAt(20)).toBe('write');
    expect(askStepAt(60)).toBe('draw');
  });
});

describe('an ask refused for what it could not leave out', () => {
  const refused = (fields: Partial<AskResult>): AskResult => ({
    status: 'failed',
    platform: 'unknown',
    code: 'ask_cant_leave_out',
    message: "Pinch couldn't write that recipe without what it must leave out.",
    ...fields,
  });

  it('names what was found, so the cook knows why', () => {
    expect(askAnswer(refused({ problem: 'baby_food', ingredients: ['honey', ' salt '] }))).toEqual({
      phase: 'stopped',
      stop: { kind: 'cantLeaveOut', problem: 'baby_food', ingredients: ['honey', 'salt'] },
    });
  });

  it('keeps only names, at most three, and reads an unknown problem as left out by the ask', () => {
    expect(cantLeaveOutStop({ problem: 'avoid_list', ingredients: ['peanuts', 3, '', null, 'peanut oil', 'satay', 'more'] })).toEqual({
      kind: 'cantLeaveOut',
      problem: 'asked_without',
      ingredients: ['peanuts', 'peanut oil', 'satay'],
    });
  });

  it('with no name it is the usual failure', () => {
    expect(askAnswer(refused({ problem: 'pet_food', ingredients: 'onion' }))).toEqual({ phase: 'stopped', stop: { kind: 'failed' } });
    expect(askAnswer(refused({ problem: 'pet_food' }))).toEqual({ phase: 'stopped', stop: { kind: 'failed' } });
  });
});
