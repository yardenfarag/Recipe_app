// Page text for a shared event menu (PIN-223), in the app's words (events.* in shared/i18n/locales).
import type { PageLanguage } from './strings';

export type Course = 'starter' | 'main' | 'side' | 'dessert';

export interface MenuStrings {
  courses: Record<Course, string>;
  eyebrow: string;
  /** Under a dish that opens: its ingredients and steps. */
  recipe: string;
  goneTitle: string;
  goneBody: string;
  failedTitle: string;
  failedBody: string;
  madeWith: string;
}

export const MENU_STRINGS: Record<PageLanguage, MenuStrings> = {
  en: {
    courses: { starter: 'Starters', main: 'Mains', side: 'Sides', dessert: 'Desserts' },
    eyebrow: 'Menu',
    recipe: 'Recipe',
    goneTitle: 'This menu isn’t shared any more',
    goneBody: 'The host may have deleted the event. Ask them for a new link.',
    failedTitle: 'Couldn’t load the menu',
    failedBody: 'Try again in a minute.',
    madeWith: 'Made with Pinch',
  },
  es: {
    courses: { starter: 'Entrantes', main: 'Platos principales', side: 'Guarniciones', dessert: 'Postres' },
    eyebrow: 'Menú',
    recipe: 'Receta',
    goneTitle: 'Este menú ya no se comparte',
    goneBody: 'Puede que el anfitrión haya eliminado el evento. Pídele un enlace nuevo.',
    failedTitle: 'No se pudo cargar el menú',
    failedBody: 'Inténtalo de nuevo en un minuto.',
    madeWith: 'Hecho con Pinch',
  },
  he: {
    courses: { starter: 'ראשונות', main: 'עיקריות', side: 'תוספות', dessert: 'קינוחים' },
    eyebrow: 'תפריט',
    recipe: 'מתכון',
    goneTitle: 'התפריט הזה כבר לא משותף',
    goneBody: 'ייתכן שהמארחים מחקו את האירוע. בקשו מהם קישור חדש.',
    failedTitle: 'לא הצלחנו לטעון את התפריט',
    failedBody: 'נסו שוב בעוד דקה.',
    madeWith: 'הוכן עם Pinch',
  },
  ru: {
    courses: { starter: 'Закуски', main: 'Основные блюда', side: 'Гарниры', dessert: 'Десерты' },
    eyebrow: 'Меню',
    recipe: 'Рецепт',
    goneTitle: 'Этим меню больше не делятся',
    goneBody: 'Возможно, событие удалили. Попросите новую ссылку.',
    failedTitle: 'Не удалось загрузить меню',
    failedBody: 'Попробуйте ещё раз через минуту.',
    madeWith: 'Сделано в Pinch',
  },
  ar: {
    courses: { starter: 'مقبلات', main: 'أطباق رئيسية', side: 'أطباق جانبية', dessert: 'حلويات' },
    eyebrow: 'قائمة الطعام',
    recipe: 'الوصفة',
    goneTitle: 'لم تعد قائمة الطعام هذه مشتركة',
    goneBody: 'ربما حذف المضيف المناسبة. اطلب منه رابطًا جديدًا.',
    failedTitle: 'تعذّر تحميل قائمة الطعام',
    failedBody: 'حاول مرة أخرى بعد دقيقة.',
    madeWith: 'أُعدّ بواسطة Pinch',
  },
};
