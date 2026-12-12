import { describe, expect, it } from 'vitest';

import { recipeCover } from './recipeCover';

const drawn = { image_url: 'https://x/o.jpg', image_generated: true };
const mine = 'https://x/mine.jpg';

describe('recipeCover', () => {
  it('is the recipe’s own picture until the cook uses theirs', () => {
    expect(recipeCover(drawn)).toEqual({ url: 'https://x/o.jpg', generated: true, own: false });
    expect(recipeCover({ ...drawn, cook_photo_url: mine })).toEqual({ url: 'https://x/o.jpg', generated: true, own: false });
  });

  it('is the cook’s photo once it is the cover, never marked as drawn', () => {
    expect(recipeCover({ ...drawn, cook_photo_url: mine, cook_photo_is_cover: true })).toEqual({ url: mine, generated: false, own: true });
  });

  it('prefers the cook’s photo when asked to, if there is one', () => {
    expect(recipeCover({ ...drawn, cook_photo_url: mine }, { preferOwn: true })).toEqual({ url: mine, generated: false, own: true });
    expect(recipeCover(drawn, { preferOwn: true }).url).toBe('https://x/o.jpg');
  });

  it('copes with no picture, and with a cover flag left without a photo', () => {
    expect(recipeCover({})).toEqual({ url: undefined, generated: false, own: false });
    expect(recipeCover({ ...drawn, cook_photo_url: null, cook_photo_is_cover: true }).url).toBe('https://x/o.jpg');
  });
});
