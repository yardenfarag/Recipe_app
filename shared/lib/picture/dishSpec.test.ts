import { describe, expect, it } from 'vitest';

import { dishPictureSpec } from './dishSpec';
import { pictureFonts } from './drawPicture';

const fonts = { display: 'a', body: 'b' };
const spec = (dish: string) => dishPictureSpec(dish, 'https://x/mine.jpg', fonts);

describe('the picture of a dish', () => {
  it('reads the way its name is written, not the way the app is', () => {
    expect(['Shakshuka', 'שקשוקה', '2 פיתות', 'شكشوكة', '7UP cake', '🍋'].map((dish) => spec(dish).direction)).toEqual(['ltr', 'rtl', 'rtl', 'rtl', 'ltr', 'ltr']);
  });

  it('holds the photo, the name and where to find Pinch, and nothing about the cook', () => {
    expect(Object.keys(spec(' Soup ')).sort()).toEqual(['colors', 'direction', 'dish', 'fonts', 'logo', 'photo', 'site']);
    expect(spec(' Soup ')).toMatchObject({ dish: 'Soup', photo: 'https://x/mine.jpg', site: 'pinch-app.io' });
  });

  it('loads its fonts for every word on it', () => {
    expect(pictureFonts(spec('Soup')).text).toBe('Soup pinch-app.io Pinch');
  });
});
