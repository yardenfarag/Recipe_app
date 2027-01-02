import { afterEach, describe, expect, it } from 'vitest';

import { coverCopy, coverFailed, coverSource, coverSources, forgetMissingCopies } from './coverSizes';

const OURS = 'https://p.supabase.co/storage/v1/object/public/recipe-thumbnails/web/abc.jpg';

afterEach(forgetMissingCopies);

describe('small copies of a photo', () => {
  it('sit next to our own JPEGs and PNGs', () => {
    expect(coverCopy(OURS, 'card')).toBe(`${OURS}.card.jpg`);
    expect(coverCopy(OURS.replace('.jpg', '.png'), 'dot')).toBe(`${OURS.replace('.jpg', '.png')}.dot.jpg`);
  });

  it.each([
    ['another site', 'https://i.ytimg.com/vi/abc/mqdefault.jpg'],
    ['another bucket', 'https://p.supabase.co/storage/v1/object/public/avatars/abc.jpg'],
    ['a WebP', OURS.replace('.jpg', '.webp')],
    ['an address with a query', `${OURS}?v=2`],
    ['a copy', `${OURS}.card.jpg`],
    ['a photo on the phone', 'file:///photos/abc.jpg'],
  ])('%s has none', (_what, url) => {
    expect(coverCopy(url, 'card')).toBeNull();
    expect(coverSources(url, 'dot')).toEqual([url]);
  });
});

describe('where a photo is loaded from', () => {
  it('a card takes its copy, then the photo, then nothing', () => {
    expect(coverSource(OURS, 'card', [])).toBe(`${OURS}.card.jpg`);
    expect(coverSource(OURS, 'card', [`${OURS}.card.jpg`])).toBe(OURS);
    expect(coverSource(OURS, 'card', [`${OURS}.card.jpg`, OURS])).toBeNull();
    expect(coverSource(undefined, 'card', [])).toBeNull();
  });

  it('the recipe page takes the photo, and the copy only when the photo fails', () => {
    expect(coverSource(OURS, 'full', [])).toBe(OURS);
    expect(coverSource(OURS, 'full', [OURS])).toBe(`${OURS}.card.jpg`);
  });

  it('a copy that is not there is not asked for again, but the photo always is', () => {
    coverFailed(OURS, `${OURS}.row.jpg`);
    coverFailed(OURS, OURS);
    expect(coverSource(OURS, 'row', [])).toBe(OURS);
    expect(coverSource(OURS, 'card', [])).toBe(`${OURS}.card.jpg`);
  });
});
