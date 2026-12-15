/** What goes on the picture of a menu (PIN-223): the dishes, never who the guests are or what they can't eat. */
import type { TFunction } from 'i18next';

import { COOKIE_MARK } from '../../constants/cookieMark';
import { PICTURE_COLORS } from '../../constants/pictureColors';
import type { CookEvent } from '../../types/event';
import { isAppLanguageCode, isRtlAppLanguage } from '../appLanguages';
import { courseName, eventDateText } from '../events/eventView';
import type { MenuView } from '../events/menu';
import type { MenuPicture } from './drawPicture';

/** Best photos first: the mains, then one from each other course, then the rest. */
function photosOf(view: MenuView): string[] {
  const of = (course: string) => view.courses.filter((one) => one.course === course).flatMap((one) => one.dishes.flatMap((dish) => dish.candidate?.imageUrl ?? []));
  const [mains, ...others] = ['main', 'starter', 'dessert', 'side'].map(of);
  return [...new Set([...mains.slice(0, 1), ...others.flatMap((urls) => urls.slice(0, 1)), ...mains.slice(1), ...others.flatMap((urls) => urls.slice(1))])];
}

export function menuPictureSpec(
  event: Pick<CookEvent, 'name' | 'date'>,
  view: MenuView,
  { language, today, fonts, t }: { language: string; today: string; fonts: MenuPicture['fonts']; t: TFunction },
): MenuPicture {
  return {
    title: event.name,
    date: eventDateText(event.date, language, today),
    courses: view.courses.map(({ course, dishes }) => ({ name: courseName(course, t), dishes: dishes.map((dish) => dish.title) })),
    photos: photosOf(view),
    direction: isAppLanguageCode(language) && isRtlAppLanguage(language) ? 'rtl' : 'ltr',
    fonts,
    colors: PICTURE_COLORS,
    logo: { path: COOKIE_MARK.path, size: 24, chips: COOKIE_MARK.chips },
  };
}

/** "pinch-friday-dinner.png": letters of any language stay, the rest becomes a dash. */
export function pictureFileName(name: string, fallback = 'menu', type: 'png' | 'jpg' = 'png'): string {
  const slug = name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `pinch-${slug || fallback}.${type}`;
}
