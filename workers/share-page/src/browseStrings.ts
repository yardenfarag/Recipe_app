// The words on the recipe list pages (/recipes/) that aren't about one collection, in the app's languages.

import type { CollectionGroup } from './collections';
import type { PageLanguage } from './strings';

export interface BrowseStrings {
  heading: string;
  /** Search title of /recipes/. */
  title: string;
  intro: string;
  promo: string;
  browse: string;
  categories: string;
  groups: Record<CollectionGroup, string>;
  newest: string;
  seeAll: string;
  breadcrumb: string;
  pages: string;
  page: string;
  /** After a collection's name or description from the second page on. */
  onPage: string;
  /** Search description of a collection, after its intro. */
  count: string;
  dietNote: string;
  /** In place of `dietNote` on the kosher and halal pages: the label says nothing about certification. */
  kosherNote: string;
  halalNote: string;
}

export const BROWSE_STRINGS: Record<PageLanguage, BrowseStrings> = {
  en: {
    heading: 'What do you feel like cooking?',
    title: 'Recipes from cooking videos and food blogs',
    intro:
      'Recipes from TikTok, Instagram, YouTube and food blogs, written out with amounts, steps, time and calories. Each one links to its creator.',
    promo:
      'Pinch turns TikTok, Instagram and YouTube videos into recipes you can scale, shop for and cook from. Get the app to keep the ones you like.',
    browse: 'Browse by category',
    categories: 'Categories',
    groups: {
      meals: 'By meal',
      diets: 'By diet',
      quick: 'Quick and easy',
      ingredients: 'By ingredient',
      cuisines: 'By cuisine',
    },
    newest: 'Newest recipes',
    seeAll: 'See all recipes',
    breadcrumb: 'Breadcrumb',
    pages: 'Pages',
    page: 'Page {n}',
    onPage: ', page {n}',
    count: '{n} recipes with ingredients, steps and calories',
    dietNote:
      'Pinch works out the diet labels from each recipe’s ingredients. If you have an allergy, check the ingredients and the packaging yourself.',
    kosherNote:
      'Pinch calls a recipe kosher from its ingredients alone and doesn’t check for certification. Use meat, wine and packaged foods that are certified kosher.',
    halalNote:
      'Pinch calls a recipe halal from its ingredients alone and doesn’t check for certification. Use meat and packaged foods that are certified halal.',
  },
  es: {
    heading: '¿Qué te apetece cocinar?',
    title: 'Recetas de videos de cocina y blogs',
    intro:
      'Recetas de TikTok, Instagram, YouTube y blogs de cocina, escritas con cantidades, pasos, tiempo y calorías. Cada una enlaza a su creador.',
    promo:
      'Pinch convierte videos de TikTok, Instagram y YouTube en recetas que puedes escalar, comprar y cocinar. Descarga la app para guardar las que te gusten.',
    browse: 'Ver por categoría',
    categories: 'Categorías',
    groups: {
      meals: 'Por comida',
      diets: 'Por dieta',
      quick: 'Rápido y fácil',
      ingredients: 'Por ingrediente',
      cuisines: 'Por cocina',
    },
    newest: 'Recetas más nuevas',
    seeAll: 'Ver todas las recetas',
    breadcrumb: 'Ruta de navegación',
    pages: 'Páginas',
    page: 'Página {n}',
    onPage: ', página {n}',
    count: '{n} recetas con ingredientes, pasos y calorías',
    dietNote:
      'Pinch deduce las etiquetas de dieta a partir de los ingredientes de cada receta. Si tienes una alergia, comprueba por tu cuenta los ingredientes y los envases.',
    kosherNote:
      'Pinch marca una receta como kosher solo por sus ingredientes y no comprueba certificaciones. Usa carne, vino y productos envasados con certificación kosher.',
    halalNote:
      'Pinch marca una receta como halal solo por sus ingredientes y no comprueba certificaciones. Usa carne y productos envasados con certificación halal.',
  },
  he: {
    heading: 'מה בא לכם לבשל?',
    title: 'מתכונים מסרטוני בישול ומבלוגי אוכל',
    intro:
      'מתכונים מ־TikTok, מ־Instagram, מ־YouTube ומבלוגי אוכל, כתובים עם כמויות, שלבים, זמן וקלוריות. בכל מתכון יש קישור ליוצר המקורי.',
    promo:
      'Pinch הופכת סרטונים מ־TikTok, Instagram ו־YouTube למתכונים שאפשר להתאים לכמות, לקנות לפיהם ולבשל. הורידו את האפליקציה ושמרו את המתכונים שאהבתם.',
    browse: 'לפי קטגוריה',
    categories: 'קטגוריות',
    groups: {
      meals: 'לפי ארוחה',
      diets: 'לפי תזונה',
      quick: 'מהיר וקל',
      ingredients: 'לפי מרכיב',
      cuisines: 'לפי מטבח',
    },
    newest: 'המתכונים החדשים',
    seeAll: 'לכל המתכונים',
    breadcrumb: 'מיקום באתר',
    pages: 'עמודים',
    page: 'עמוד {n}',
    onPage: ', עמוד {n}',
    count: '{n} מתכונים עם מרכיבים, שלבים וקלוריות',
    dietNote:
      'Pinch קובעת את תוויות התזונה לפי המרכיבים בכל מתכון. אם יש לכם אלרגיה, בדקו בעצמכם את המרכיבים ואת האריזות.',
    kosherNote:
      'Pinch מסמנת מתכון ככשר לפי המרכיבים בלבד, ולא בודקת תעודות כשרות. השתמשו בבשר, ביין ובמוצרים ארוזים עם הכשר.',
    halalNote:
      'Pinch מסמנת מתכון כחלאל לפי המרכיבים בלבד, ולא בודקת אישורים. השתמשו בבשר ובמוצרים ארוזים עם אישור חלאל.',
  },
  ru: {
    heading: 'Что хочется приготовить?',
    title: 'Рецепты из кулинарных видео и блогов',
    intro:
      'Рецепты из TikTok, Instagram, YouTube и кулинарных блогов: с количествами, шагами, временем и калориями. В каждом есть ссылка на автора.',
    promo:
      'Pinch превращает видео из TikTok, Instagram и YouTube в рецепты: их можно пересчитать на нужное число порций, составить список покупок и готовить по шагам. Скачайте приложение, чтобы сохранить те, что понравились.',
    browse: 'По категориям',
    categories: 'Категории',
    groups: {
      meals: 'По приёму пищи',
      diets: 'По диете',
      quick: 'Быстро и просто',
      ingredients: 'По ингредиенту',
      cuisines: 'По кухне',
    },
    newest: 'Новые рецепты',
    seeAll: 'Все рецепты',
    breadcrumb: 'Навигация',
    pages: 'Страницы',
    page: 'Страница {n}',
    onPage: ', страница {n}',
    count: 'Рецептов: {n}, с ингредиентами, шагами и калориями',
    dietNote:
      'Pinch определяет диету по ингредиентам рецепта. Если у вас аллергия, сами проверьте ингредиенты и состав на упаковке.',
    kosherNote:
      'Pinch отмечает рецепт как кошерный только по ингредиентам и не проверяет сертификаты. Берите мясо, вино и готовые продукты с кошерным сертификатом.',
    halalNote:
      'Pinch отмечает рецепт как халяльный только по ингредиентам и не проверяет сертификаты. Берите мясо и готовые продукты с сертификатом «халяль».',
  },
  ar: {
    heading: 'ماذا تحب أن تطبخ؟',
    title: 'وصفات من فيديوهات الطبخ ومدونات الطعام',
    intro:
      'وصفات من TikTok وInstagram وYouTube ومدونات الطعام، مكتوبة بالمقادير والخطوات والوقت والسعرات. في كل وصفة رابط إلى صاحبها.',
    promo:
      'يحوّل Pinch فيديوهات TikTok وInstagram وYouTube إلى وصفات يمكنك تعديل كمياتها والتسوّق لها والطبخ منها. حمّل التطبيق لتحفظ ما يعجبك.',
    browse: 'تصفّح حسب الفئة',
    categories: 'الفئات',
    groups: {
      meals: 'حسب الوجبة',
      diets: 'حسب النظام الغذائي',
      quick: 'سريع وسهل',
      ingredients: 'حسب المكوّن',
      cuisines: 'حسب المطبخ',
    },
    newest: 'أحدث الوصفات',
    seeAll: 'كل الوصفات',
    breadcrumb: 'مسار التنقل',
    pages: 'الصفحات',
    page: 'الصفحة {n}',
    onPage: '، الصفحة {n}',
    count: 'عدد الوصفات: {n}، مع المكونات والخطوات والسعرات',
    dietNote: 'يحدد Pinch النظام الغذائي من مكونات كل وصفة. إذا كانت لديك حساسية، فتحقق بنفسك من المكونات والعبوات.',
    kosherNote:
      'يصنّف Pinch الوصفة كوشير من مكوناتها فقط ولا يتحقق من الشهادات. استخدم لحمًا ونبيذًا ومنتجات معلبة بشهادة كوشير.',
    halalNote:
      'يصنّف Pinch الوصفة حلالًا من مكوناتها فقط ولا يتحقق من الشهادات. استخدم لحمًا ومنتجات معلبة بشهادة حلال.',
  },
};
