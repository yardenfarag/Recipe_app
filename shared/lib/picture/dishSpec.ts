/** What goes on the picture of a dish someone cooked (PIN-219): their photo, its name and Pinch. Nothing about them. */
import { COOKIE_MARK } from '../../constants/cookieMark';
import { PICTURE_COLORS } from '../../constants/pictureColors';
import type { DishPicture } from './drawPicture';

/** Written right to left when its first letter is Hebrew or Arabic, whatever language the app is in. */
function directionOf(text: string): DishPicture['direction'] {
  const first = /\p{L}/u.exec(text)?.[0] ?? '';
  return /[֐-ࣿיִ-﷿ﹰ-ﻼ]/.test(first) ? 'rtl' : 'ltr';
}

export function dishPictureSpec(dish: string, photo: string, fonts: DishPicture['fonts']): DishPicture {
  const name = dish.trim();
  return {
    dish: name,
    photo,
    site: 'pinch-app.io',
    direction: directionOf(name),
    fonts,
    colors: PICTURE_COLORS,
    logo: { path: COOKIE_MARK.path, size: 24, chips: COOKIE_MARK.chips },
  };
}
