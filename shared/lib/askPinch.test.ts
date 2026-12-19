import { describe, expect, it } from 'vitest';

import { askIsLink, askPinchVisible, askSources, askStepAt, cleanAsk, MAX_ASK_CHARS, recipeIsAsked } from './askPinch';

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
