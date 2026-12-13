import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import type { MenuDish, MenuView } from '../events/menu';
import { menuPictureSpec, pictureFileName } from './menuSpec';

const t = ((key: string) => key) as unknown as TFunction;
const dish = (title: string, imageUrl: string | null): MenuDish => ({ id: title, title, candidate: { imageUrl } }) as unknown as MenuDish;
const view = {
  courses: [
    { course: 'starter', dishes: [dish('Soup', 'soup')] },
    { course: 'main', dishes: [dish('Chicken', 'chicken'), dish('Risotto', 'risotto')] },
    { course: 'dessert', dishes: [dish('Cake', null)] },
  ],
  dishes: [],
  notes: [{ key: 'kosher' }],
  warnings: [],
} as unknown as MenuView;
const spec = (language: string) => menuPictureSpec({ name: 'Friday dinner', date: '2026-12-18' }, view, { language, today: '2026-12-13', fonts: { display: 'a', body: 'b' }, t });

describe('the picture of a menu', () => {
  it('starts with a main, then one photo from each other course', () => {
    expect(spec('en').photos).toEqual(['chicken', 'soup', 'risotto']);
  });

  it('reads from the right in Hebrew and Arabic', () => {
    expect([spec('en'), spec('he'), spec('ar')].map((one) => one.direction)).toEqual(['ltr', 'rtl', 'rtl']);
  });

  it('never says what guests can’t eat', () => {
    expect(JSON.stringify(spec('en'))).not.toContain('kosher');
  });

  it('is named after the event', () => {
    expect(pictureFileName('Friday dinner!')).toBe('pinch-friday-dinner.png');
    expect(pictureFileName('ארוחת שישי')).toBe('pinch-ארוחת-שישי.png');
    expect(pictureFileName('../..')).toBe('pinch-menu.png');
  });
});
