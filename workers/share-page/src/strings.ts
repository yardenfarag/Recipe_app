// Page text for the share page in the app's five languages (ADR 022). Recipe text itself is
// never translated here: a share page shows it in the language it was saved in, and a Hub page
// in another language (/he/r/…) shows a translation already in the database.
// Store names, "Privacy" and "Terms" match landing/strings/<lang>.json.

export const PAGE_LANGUAGES = ['en', 'es', 'he', 'ru', 'ar'] as const;
export type PageLanguage = (typeof PAGE_LANGUAGES)[number];

/** Each language in its own words, for the language menu. */
export const LANGUAGE_NAMES: Record<PageLanguage, string> = {
  en: 'English',
  es: 'Español',
  he: 'עברית',
  ru: 'Русский',
  ar: 'العربية',
};

export interface PageStrings {
  sharedWithYou: string;
  /** Units of time, in the app’s words (recipe.durationMin, recipe.durationHr): "7 hr 5 min". */
  minutes: string;
  hours: string;
  serves: string;
  ingredientCount: string;
  /** Labels under the fact tiles, in the web app's words (recipe.factTime, recipe.servings, recipe.factCalories). */
  factTime: string;
  factServings: string;
  factCalories: string;
  ingredients: string;
  /** On an ingredient a later part of the recipe uses too. `alsoForPart` is for a heading that starts with "for". */
  alsoForPart: string;
  alsoInPart: string;
  steps: string;
  openInApp: string;
  saveOnWeb: string;
  /** A share page's button, in the apps' words (recipe.shareSave): save it, then Pinch fits it to the cook. */
  makeItYours: string;
  /**
   * The sender's own version (PIN-238), in the apps' words (recipe.shareVersion, madeYours.swap, madeYours.without).
   * {name} stands by itself, so no language has to inflect it.
   */
  versionNamed: string;
  versionOwn: string;
  versionChanged: string;
  versionUnlisted: string;
  swap: string;
  without: string;
  getApp: string;
  originalOn: string;
  originalAt: string;
  promoTitle: string;
  promoBody: string;
  appStore: string;
  googlePlay: string;
  privacy: string;
  terms: string;
  notFoundTitle: string;
  notFoundBody: string;
  goHome: string;
  unavailableTitle: string;
  unavailableBody: string;
  leadShared: string;
  leadSaved: string;
  /** Hub page eyebrow and description lead (PIN-124). {source} is a platform or a site. */
  creditFrom: string;
  /** Under the steps of a Hub page: the recipe is the creator's, the write-up is ours. */
  creditNote: string;
  hubNotFoundBody: string;
  /** Search title of a Hub page. {title} is the recipe's own title. */
  recipeTitle: string;
  /** Search description of a Hub page: "Dump Cake, made with blueberries and cake mix." */
  madeWith: string;
  caloriesEach: string;
  fullRecipe: string;
  moreLikeThis: string;
  /** Link to pinch-app.io/recipes/. */
  recipes: string;
  /** The light/dark button in the header. */
  darkMode: string;
  /** The language menu in the header. */
  language: string;
  /** Under the steps of a translated recipe, with a link to the recipe as it was written. */
  translatedNote: string;
  originalText: string;
  /** Under a list with guessed amounts, in the apps' words (recipe.amountsGuessedHint). */
  amountsGuessed: string;
  /** A treat for a pet (PIN-243), in the apps' words (petTreats): who it is for, how much of it, which peanut butter. */
  forDogs: string;
  forCats: string;
  forBoth: string;
  treatNote: string;
  treatPeanutButter: string;
}

const STRINGS: Record<PageLanguage, PageStrings> = {
  en: {
    sharedWithYou: 'Shared with you on Pinch',
    minutes: 'min',
    hours: 'hr',
    serves: 'Serves {n}',
    ingredientCount: '{n} ingredients',
    factTime: 'Total time',
    factServings: 'Servings',
    factCalories: 'Cal / serving',
    ingredients: 'Ingredients',
    alsoForPart: 'also {part}',
    alsoInPart: 'also in {part}',
    steps: 'Steps',
    openInApp: 'Open in Pinch',
    saveOnWeb: 'Save it on the web',
    makeItYours: 'Make it yours',
    versionNamed: '{name}’s version',
    versionOwn: 'A cook’s own version',
    versionChanged: 'Changed from the original:',
    versionUnlisted: 'This recipe was changed from the original.',
    swap: '{to} instead of {from}',
    without: 'no {from}',
    getApp: 'Get the app',
    originalOn: 'Original recipe on {platform}',
    originalAt: 'Original recipe at {site}',
    promoTitle: 'Save recipes from any cooking video',
    promoBody:
      'Pinch turns TikTok, Instagram and YouTube videos into recipes you can scale, shop for and cook from. Get the app to save this one with a tap.',
    appStore: 'Download on the App Store',
    googlePlay: 'Get it on Google Play',
    privacy: 'Privacy',
    terms: 'Terms',
    notFoundTitle: 'This recipe isn’t available',
    notFoundBody: 'The recipe may have been removed. Ask your friend to share it again.',
    goHome: 'Go to Pinch',
    unavailableTitle: 'Someone shared a recipe with you',
    unavailableBody: 'We couldn’t load the preview right now. Open it in Pinch instead.',
    leadShared: 'A recipe shared from Pinch',
    leadSaved: 'A recipe saved from {platform} with Pinch',
    creditFrom: 'Recipe from {source}',
    creditNote:
      'All credit goes to the original creator. Pinch wrote out these steps from the original on {source}. Watch it for every detail.',
    hubNotFoundBody: 'This recipe may have been removed from Pinch.',
    recipeTitle: '{title} Recipe',
    madeWith: '{title}, made with {items}.',
    caloriesEach: '~{n} calories per serving',
    fullRecipe: 'Full ingredients and steps.',
    moreLikeThis: 'More like this',
    recipes: 'Recipes',
    darkMode: 'Dark mode',
    language: 'Language',
    translatedNote: 'Pinch translated this recipe automatically.',
    originalText: 'Read it in the original language',
    amountsGuessed: '“≈” means the source gave no amount, so this is Pinch’s guess. Taste and adjust as you cook.',
    forDogs: 'For dogs',
    forCats: 'For cats',
    forBoth: 'For dogs and cats',
    treatNote: 'A small treat, not a meal. Keep treats under 10% of what your pet eats in a day. Not sure about an ingredient? Ask your vet.',
    treatPeanutButter: 'Check that the peanut butter has no xylitol. It is dangerous for dogs.',
  },
  es: {
    sharedWithYou: 'Compartida contigo en Pinch',
    minutes: 'min',
    hours: 'h',
    serves: 'Para {n}',
    ingredientCount: '{n} ingredientes',
    factTime: 'Tiempo total',
    factServings: 'Porciones',
    factCalories: 'Cal / ración',
    ingredients: 'Ingredientes',
    alsoForPart: 'también {part}',
    alsoInPart: 'también en: {part}',
    steps: 'Pasos',
    openInApp: 'Abrir en Pinch',
    saveOnWeb: 'Guardarla en la web',
    makeItYours: 'Hazla tuya',
    versionNamed: 'La versión de {name}',
    versionOwn: 'Una versión propia',
    versionChanged: 'Cambios respecto a la original:',
    versionUnlisted: 'Esta receta tiene cambios respecto a la original.',
    swap: '{to} en lugar de {from}',
    without: 'sin {from}',
    getApp: 'Descargar la app',
    originalOn: 'Receta original en {platform}',
    originalAt: 'Receta original en {site}',
    promoTitle: 'Guarda recetas de cualquier video de cocina',
    promoBody:
      'Pinch convierte videos de TikTok, Instagram y YouTube en recetas que puedes escalar, comprar y cocinar. Descarga la app para guardar esta con un toque.',
    appStore: 'Descárgalo en el App Store',
    googlePlay: 'Disponible en Google Play',
    privacy: 'Privacidad',
    terms: 'Términos',
    notFoundTitle: 'Esta receta no está disponible',
    notFoundBody: 'Puede que la receta se haya eliminado. Pídele a quien te la envió que la comparta de nuevo.',
    goHome: 'Ir a Pinch',
    unavailableTitle: 'Alguien compartió una receta contigo',
    unavailableBody: 'No pudimos cargar la vista previa. Ábrela en Pinch.',
    leadShared: 'Una receta compartida desde Pinch',
    leadSaved: 'Una receta guardada de {platform} con Pinch',
    creditFrom: 'Receta de {source}',
    creditNote:
      'Todo el mérito es de quien la creó. Pinch escribió estos pasos a partir del original en {source}. Míralo para no perderte ningún detalle.',
    hubNotFoundBody: 'Puede que esta receta se haya eliminado de Pinch.',
    recipeTitle: '{title}: receta',
    madeWith: '{title}, con {items}.',
    caloriesEach: '~{n} calorías por ración',
    fullRecipe: 'Ingredientes y pasos completos.',
    moreLikeThis: 'Más recetas parecidas',
    recipes: 'Recetas',
    darkMode: 'Modo oscuro',
    language: 'Idioma',
    translatedNote: 'Pinch tradujo esta receta automáticamente.',
    originalText: 'Leerla en el idioma original',
    amountsGuessed: '«≈» significa que la fuente no daba la cantidad, así que es una estimación de Pinch. Prueba y ajusta mientras cocinas.',
    forDogs: 'Para perros',
    forCats: 'Para gatos',
    forBoth: 'Para perros y gatos',
    treatNote: 'Un premio pequeño, no una comida. Que los premios no pasen del 10% de lo que come tu mascota al día. ¿Dudas con un ingrediente? Pregunta a tu veterinario.',
    treatPeanutButter: 'Comprueba que la crema de cacahuete no lleve xilitol. Es peligroso para los perros.',
  },
  he: {
    sharedWithYou: 'שותף איתך ב־Pinch',
    minutes: 'דק׳',
    hours: 'שע׳',
    serves: '{n} מנות',
    ingredientCount: '{n} מרכיבים',
    factTime: 'זמן כולל',
    factServings: 'מנות',
    factCalories: 'קל׳ למנה',
    ingredients: 'מרכיבים',
    alsoForPart: 'גם: {part}',
    alsoInPart: 'גם: {part}',
    steps: 'שלבים',
    openInApp: 'פתיחה ב־Pinch',
    saveOnWeb: 'שמירה בדפדפן',
    makeItYours: 'להפוך לשלכם',
    versionNamed: 'הגרסה של {name}',
    versionOwn: 'גרסה אישית',
    versionChanged: 'מה השתנה מהמקור:',
    versionUnlisted: 'המתכון הזה שונה מהמקור.',
    swap: '{to} במקום {from}',
    without: 'בלי {from}',
    getApp: 'להורדת האפליקציה',
    originalOn: 'המתכון המקורי ב־{platform}',
    originalAt: 'המתכון המקורי ב־{site}',
    promoTitle: 'שומרים מתכונים מכל סרטון בישול',
    promoBody:
      'Pinch הופכת סרטונים מ־TikTok, Instagram ו־YouTube למתכונים שאפשר להתאים לכמות, לקנות לפיהם ולבשל. הורידו את האפליקציה ושמרו את המתכון הזה בנגיעה.',
    appStore: 'להורדה מה־App Store',
    googlePlay: 'זמין ב־Google Play',
    privacy: 'פרטיות',
    terms: 'תנאים',
    notFoundTitle: 'המתכון הזה לא זמין',
    notFoundBody: 'ייתכן שהמתכון נמחק. בקשו ממי ששלח אותו לשתף שוב.',
    goHome: 'ל־Pinch',
    unavailableTitle: 'מישהו שיתף איתך מתכון',
    unavailableBody: 'לא הצלחנו לטעון את התצוגה המקדימה כרגע. אפשר לפתוח אותו ב־Pinch.',
    leadShared: 'מתכון ששותף מ־Pinch',
    leadSaved: 'מתכון שנשמר מ־{platform} עם Pinch',
    creditFrom: 'מתכון מ־{source}',
    creditNote:
      'כל הקרדיט ליוצר המקורי. Pinch כתבה את השלבים לפי המקור ב־{source}. כדאי לצפות בו לכל הפרטים.',
    hubNotFoundBody: 'ייתכן שהמתכון הוסר מ־Pinch.',
    recipeTitle: '{title}: מתכון',
    madeWith: '{title}, עם {items}.',
    caloriesEach: '~{n} קלוריות למנה',
    fullRecipe: 'כל המרכיבים והשלבים.',
    moreLikeThis: 'עוד מתכונים דומים',
    recipes: 'מתכונים',
    darkMode: 'מצב כהה',
    language: 'שפה',
    translatedNote: 'Pinch תרגמה את המתכון הזה אוטומטית.',
    originalText: 'למתכון בשפת המקור',
    amountsGuessed: 'הסימן ≈ אומר שלא הייתה כמות במקור, אז זה הניחוש של Pinch. טעמו והתאימו תוך כדי בישול.',
    forDogs: 'לכלבים',
    forCats: 'לחתולים',
    forBoth: 'לכלבים ולחתולים',
    treatNote: 'פינוק קטן, לא ארוחה. חטיפים צריכים להיות פחות מ-10% ממה שחיית המחמד אוכלת ביום. לא בטוחים לגבי מצרך? שאלו וטרינר.',
    treatPeanutButter: 'ודאו שאין קסיליטול בחמאת הבוטנים. הוא מסוכן לכלבים.',
  },
  ru: {
    sharedWithYou: 'С вами поделились в Pinch',
    minutes: 'мин',
    hours: 'ч',
    serves: 'Порций: {n}',
    ingredientCount: 'Ингредиентов: {n}',
    factTime: 'Общее время',
    factServings: 'Порции',
    factCalories: 'ккал / порция',
    ingredients: 'Ингредиенты',
    alsoForPart: 'также {part}',
    alsoInPart: 'также: {part}',
    steps: 'Шаги',
    openInApp: 'Открыть в Pinch',
    saveOnWeb: 'Сохранить в браузере',
    makeItYours: 'Сделать своим',
    versionNamed: 'Автор версии: {name}',
    versionOwn: 'Личная версия',
    versionChanged: 'Что изменено в оригинале:',
    versionUnlisted: 'Этот рецепт отличается от оригинала.',
    swap: '{to} (было: {from})',
    without: 'без: {from}',
    getApp: 'Скачать приложение',
    originalOn: 'Оригинальный рецепт в {platform}',
    originalAt: 'Оригинальный рецепт: {site}',
    promoTitle: 'Сохраняйте рецепты из любых кулинарных видео',
    promoBody:
      'Pinch превращает видео из TikTok, Instagram и YouTube в рецепты: их можно пересчитать на нужное число порций, составить список покупок и готовить по шагам. Скачайте приложение, чтобы сохранить этот рецепт одним нажатием.',
    appStore: 'Загрузите в App Store',
    googlePlay: 'Доступно в Google Play',
    privacy: 'Конфиденциальность',
    terms: 'Условия',
    notFoundTitle: 'Этот рецепт недоступен',
    notFoundBody: 'Возможно, рецепт удалили. Попросите прислать его ещё раз.',
    goHome: 'Перейти в Pinch',
    unavailableTitle: 'С вами поделились рецептом',
    unavailableBody: 'Сейчас не удалось загрузить превью. Откройте рецепт в Pinch.',
    leadShared: 'Рецепт из Pinch',
    leadSaved: 'Рецепт из {platform}, сохранённый в Pinch',
    creditFrom: 'Рецепт из {source}',
    creditNote:
      'Все заслуги принадлежат автору. Pinch записал эти шаги по оригиналу в {source}. Посмотрите его, чтобы не упустить детали.',
    hubNotFoundBody: 'Возможно, этот рецепт удалили из Pinch.',
    recipeTitle: '{title}: рецепт',
    madeWith: '{title}. В составе: {items}.',
    caloriesEach: '~{n} ккал на порцию',
    fullRecipe: 'Все ингредиенты и шаги.',
    moreLikeThis: 'Похожие рецепты',
    recipes: 'Рецепты',
    darkMode: 'Тёмная тема',
    language: 'Язык',
    translatedNote: 'Pinch перевёл этот рецепт автоматически.',
    originalText: 'Читать на языке оригинала',
    amountsGuessed: '«≈» значит, что в источнике не было количества и это оценка Pinch. Пробуйте и подстраивайте по ходу готовки.',
    forDogs: 'Для собак',
    forCats: 'Для кошек',
    forBoth: 'Для собак и кошек',
    treatNote: 'Маленькое лакомство, а не еда. Лакомства — не больше 10% того, что питомец съедает за день. Сомневаетесь в ингредиенте? Спросите ветеринара.',
    treatPeanutButter: 'Проверьте, что в арахисовой пасте нет ксилита. Он опасен для собак.',
  },
  ar: {
    sharedWithYou: 'تمت مشاركتها معك على Pinch',
    minutes: 'د',
    hours: 'س',
    serves: 'تكفي {n}',
    ingredientCount: '{n} مكونات',
    factTime: 'الوقت الكلي',
    factServings: 'حصص',
    factCalories: 'سعرة / حصة',
    ingredients: 'المكونات',
    alsoForPart: 'أيضًا: {part}',
    alsoInPart: 'أيضًا: {part}',
    steps: 'الخطوات',
    openInApp: 'افتح في Pinch',
    saveOnWeb: 'احفظها على الويب',
    makeItYours: 'اجعلها على طريقتك',
    versionNamed: 'نسخة {name}',
    versionOwn: 'نسخة خاصة',
    versionChanged: 'ما تغيّر عن الأصل:',
    versionUnlisted: 'هذه الوصفة معدّلة عن الأصل.',
    swap: '{to} بدل {from}',
    without: 'بدون {from}',
    getApp: 'حمّل التطبيق',
    originalOn: 'الوصفة الأصلية على {platform}',
    originalAt: 'الوصفة الأصلية على {site}',
    promoTitle: 'احفظ الوصفات من أي فيديو طبخ',
    promoBody:
      'يحوّل Pinch فيديوهات TikTok وInstagram وYouTube إلى وصفات يمكنك تعديل كمياتها والتسوّق لها والطبخ منها. حمّل التطبيق لتحفظ هذه الوصفة بلمسة.',
    appStore: 'تنزيل من App Store',
    googlePlay: 'احصل عليه من Google Play',
    privacy: 'الخصوصية',
    terms: 'الشروط',
    notFoundTitle: 'هذه الوصفة غير متاحة',
    notFoundBody: 'ربما تم حذف الوصفة. اطلب من صديقك مشاركتها مرة أخرى.',
    goHome: 'اذهب إلى Pinch',
    unavailableTitle: 'شارك أحدهم وصفة معك',
    unavailableBody: 'تعذّر تحميل المعاينة الآن. افتحها في Pinch بدلًا من ذلك.',
    leadShared: 'وصفة تمت مشاركتها من Pinch',
    leadSaved: 'وصفة محفوظة من {platform} عبر Pinch',
    creditFrom: 'وصفة من {source}',
    creditNote:
      'كل الفضل لصاحب الوصفة الأصلي. كتب Pinch هذه الخطوات من الأصل على {source}. شاهده لكل التفاصيل.',
    hubNotFoundBody: 'ربما أُزيلت هذه الوصفة من Pinch.',
    recipeTitle: 'وصفة {title}',
    madeWith: '{title}. المكونات الرئيسية: {items}.',
    caloriesEach: '~{n} سعرة لكل حصة',
    fullRecipe: 'كل المكونات والخطوات.',
    moreLikeThis: 'وصفات مشابهة',
    recipes: 'وصفات',
    darkMode: 'الوضع الداكن',
    language: 'اللغة',
    translatedNote: 'ترجم Pinch هذه الوصفة تلقائيًا.',
    originalText: 'اقرأها بلغتها الأصلية',
    amountsGuessed: 'علامة ≈ يعني الكمية ما كانت بالمصدر، وهذا تقدير Pinch. ذوقوا وعدّلوا وإنتو عم تطبخوا.',
    forDogs: 'للكلاب',
    forCats: 'للقطط',
    forBoth: 'للكلاب والقطط',
    treatNote: 'مكافأة صغيرة وليست وجبة. يجب ألا تتجاوز المكافآت 10% مما يأكله حيوانكم في اليوم. غير متأكدين من مكوّن؟ اسألوا الطبيب البيطري.',
    treatPeanutButter: 'تأكدوا أن زبدة الفول السوداني لا تحتوي على الزيليتول. إنه خطير على الكلاب.',
  },
};

const RTL: ReadonlySet<PageLanguage> = new Set<PageLanguage>(['he', 'ar']);

export function asPageLanguage(code: string | undefined | null): PageLanguage | undefined {
  const base = code?.trim().toLowerCase().split(/[-_]/)[0];
  if (base === 'iw') return 'he';
  return (PAGE_LANGUAGES as readonly string[]).includes(base ?? '') ? (base as PageLanguage) : undefined;
}

/**
 * The page speaks the visitor's browser language when we have it. Link-preview crawlers send
 * no Accept-Language, so they get the recipe's own language, which is the likeliest language of
 * the chat it was shared into. English is the fallback.
 */
export function pickLanguage(acceptLanguage: string | null | undefined, recipeLanguage?: string | null): PageLanguage {
  const ranked = (acceptLanguage ?? '')
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => /^q=([\d.]+)$/.exec(p.trim())).find(Boolean);
      return { tag, q: q ? Number(q[1]) : 1, index };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const entry of ranked) {
    const lang = asPageLanguage(entry.tag);
    if (lang) return lang;
  }
  if (ranked.length) return 'en';
  return asPageLanguage(recipeLanguage) ?? 'en';
}

export function stringsFor(lang: PageLanguage): PageStrings {
  return STRINGS[lang];
}

export function isRtl(lang: PageLanguage): boolean {
  return RTL.has(lang);
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
