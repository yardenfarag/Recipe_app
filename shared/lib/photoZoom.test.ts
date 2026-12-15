import { describe, expect, it } from 'vitest';

import { photoZoom } from './photoZoom';

describe('photoZoom', () => {
  it('zooms a YouTube cover until what is between its bars fills the frame', () => {
    const cover = 'https://i.ytimg.com/vi/abc/maxresdefault.jpg';
    expect(photoZoom(cover, 0.8)).toBeCloseTo(0.8 / (9 / 16));
    expect(photoZoom(cover, 0.5)).toBeCloseTo(4 / 3);
    expect(photoZoom(cover, 16 / 9)).toBe(2);
  });

  it('leaves every other picture as it is', () => {
    expect(photoZoom('https://example.com/soup.jpg', 0.8)).toBe(1);
    expect(photoZoom('https://example.com/?from=https://i.ytimg.com/', 0.8)).toBe(1);
    expect(photoZoom('data:image/webp;base64,AAAA', 0.8)).toBe(1);
  });
});
