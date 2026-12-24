// A collection someone shared, at https://pinch-app.io/c/<token> (PIN-220): the preview a chat shows, the recipes, and
// the way into the apps to save them. A recipe opens in the web app, which needs no account to read.
// The public lists at /recipes/ are collections.ts. Pure functions only, like render.ts.

import { appLink, cardList, type CardRecipe, escapeHtml, FALLBACK_IMAGE, httpsUrl, openAppScript, page, promo, SITE_URL, webAppLink } from './render';
import { type PageLanguage, stringsFor } from './strings';

/** The `collection-share` "get" response. It never says whose collection it is. */
export interface SharedCollection {
  name: string;
  recipes: (CardRecipe & { id: string; source_language?: string })[];
}

interface CollectionStrings {
  sharedWithYou: string;
  /** By plural form. */
  recipes: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
  saveAll: string;
  hint: string;
  goneTitle: string;
  goneBody: string;
  failedTitle: string;
  failedBody: string;
}

/** In the apps' words (sharedCollection.* in shared/i18n/locales). */
export const COLLECTION_STRINGS: Record<PageLanguage, CollectionStrings> = {
  en: {
    sharedWithYou: 'Someone shared this collection with you',
    recipes: { one: '{n} recipe', other: '{n} recipes' },
    saveAll: 'Save all',
    hint: 'Saving is free. They go into your Library, in a collection of their own.',
    goneTitle: 'This link doesn’t work anymore',
    goneBody: 'The person who sent it may have deleted the collection. Ask them for a new link.',
    failedTitle: 'Couldn’t load the collection',
    failedBody: 'Try again in a minute.',
  },
  es: {
    sharedWithYou: 'Han compartido esta colección contigo',
    recipes: { one: '{n} receta', other: '{n} recetas' },
    saveAll: 'Guardar todas',
    hint: 'Guardar es gratis. Van a tus recetas, en su propia colección.',
    goneTitle: 'Este enlace ya no funciona',
    goneBody: 'Puede que quien te lo envió haya eliminado la colección. Pídele un enlace nuevo.',
    failedTitle: 'No se pudo cargar la colección',
    failedBody: 'Inténtalo de nuevo en un minuto.',
  },
  he: {
    sharedWithYou: 'שיתפו אתכם באוסף הזה',
    recipes: { one: 'מתכון אחד', other: '{n} מתכונים' },
    saveAll: 'שמירת הכול',
    hint: 'השמירה בחינם. הם נשמרים במתכונים שלכם, באוסף משלהם.',
    goneTitle: 'הקישור הזה כבר לא עובד',
    goneBody: 'אולי מי ששלח אותו מחק את האוסף. בקשו קישור חדש.',
    failedTitle: 'לא הצלחנו לטעון את האוסף',
    failedBody: 'נסו שוב בעוד דקה.',
  },
  ru: {
    sharedWithYou: 'С вами поделились этой коллекцией',
    recipes: { one: '{n} рецепт', few: '{n} рецепта', many: '{n} рецептов', other: '{n} рецепта' },
    saveAll: 'Сохранить все',
    hint: 'Это бесплатно. Рецепты сохранятся у вас в отдельной коллекции.',
    goneTitle: 'Эта ссылка больше не работает',
    goneBody: 'Возможно, отправитель удалил коллекцию. Попросите новую ссылку.',
    failedTitle: 'Не получилось загрузить коллекцию',
    failedBody: 'Попробуйте ещё раз через минуту.',
  },
  ar: {
    sharedWithYou: 'شاركوا معك هذه المجموعة',
    recipes: { one: 'وصفة واحدة', two: 'وصفتان', few: '{n} وصفات', many: '{n} وصفة', other: '{n} وصفة' },
    saveAll: 'حفظ الكل',
    hint: 'الحفظ مجاني. تُحفظ في وصفاتك ضمن مجموعة خاصة بها.',
    goneTitle: 'هذا الرابط لم يعد يعمل',
    goneBody: 'ربما حذف المرسل المجموعة. اطلب منه رابطًا جديدًا.',
    failedTitle: 'ما قدرنا نحمّل المجموعة',
    failedBody: 'جرّب مرة ثانية بعد دقيقة.',
  },
};

const STYLES = `
.shared .tile.about{padding:24px 20px;margin-top:8px}
.shared h1{margin-top:14px;font-size:36px;line-height:1.02;overflow-wrap:anywhere}
[dir=rtl] .shared h1{line-height:1.15}
.shared .count{margin:12px 0 0;color:var(--muted);font-size:17px}
.shared .about .actions{margin-top:20px}
.shared .hint{margin:14px 0 0;color:var(--muted);font-size:14px}
@media (min-width:640px){.shared .tile.about{padding:32px}.shared h1{font-size:52px}}
`;

/** "12 recipes" */
export function recipeCount(count: number, lang: PageLanguage): string {
  const { recipes } = COLLECTION_STRINGS[lang];
  return (recipes[new Intl.PluralRules(lang).select(count)] ?? recipes.other).replace('{n}', String(count));
}

/** The recipes' own language, for a visitor who doesn't ask for one (a chat making a preview): what most are in. */
export function sharedCollectionLanguage({ recipes }: SharedCollection): string | undefined {
  const counts = new Map<string, number>();
  for (const { source_language: code } of recipes) if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function renderSharedCollectionPage(collection: SharedCollection, token: string, lang: PageLanguage = 'en'): string {
  const { name, recipes } = collection;
  const c = COLLECTION_STRINGS[lang];
  const s = stringsFor(lang);
  const route = `c/${encodeURIComponent(token)}`;
  // A signed-in cook gets them saved without a second tap.
  const save = `${route}?save=1`;
  const pageUrl = `${SITE_URL}/${route}`;
  const count = recipeCount(recipes.length, lang);
  const saveAll = escapeHtml(c.saveAll);
  return page({
    lang,
    title: `${name} · Pinch`,
    description: [count, recipes.slice(0, 5).map((recipe) => recipe.title).join(', ')].filter(Boolean).join(' · '),
    canonical: pageUrl,
    image: recipes.map((recipe) => httpsUrl(recipe.image_url)).find(Boolean) ?? FALLBACK_IMAGE,
    imageAlt: name,
    appArgument: pageUrl,
    ogType: 'website',
    styles: STYLES,
    // track.js (landing/) counts the visit and the taps on "Save all", as on a shared recipe.
    body: `    <main class="wrap shared">
      <div class="tile about">
        <p class="eyebrow">${escapeHtml(c.sharedWithYou)}</p>
        <h1 dir="auto">${escapeHtml(name)}</h1>
        <p class="count">${escapeHtml(count)}</p>
        ${
          recipes.length
            ? `<div class="actions">
          <a class="btn btn-primary mobile-only" data-open-app data-save-shared href="${appLink(save)}">${saveAll}</a>
          <a class="btn btn-primary desktop-only" data-save-shared href="${webAppLink(save)}">${saveAll}</a>
          <a class="btn btn-outline" href="#get">${escapeHtml(s.getApp)}</a>
        </div>
        <p class="hint">${escapeHtml(c.hint)}</p>`
            : ''
        }
      </div>
      ${cardList(recipes, lang, 'h2', (recipe) => webAppLink(`${route}/${encodeURIComponent(recipe.id)}`))}
${promo(s)}
    </main>
    ${openAppScript(save)}
    <script src="/track.js" defer></script>`,
  });
}

/** The collection was deleted, or couldn't be read just now. */
export function renderSharedCollectionNotice(kind: 'gone' | 'failed', lang: PageLanguage = 'en'): string {
  const c = COLLECTION_STRINGS[lang];
  const s = stringsFor(lang);
  const [title, text] = kind === 'gone' ? [c.goneTitle, c.goneBody] : [c.failedTitle, c.failedBody];
  return page({
    lang,
    title: `${title} · Pinch`,
    description: text,
    image: FALLBACK_IMAGE,
    ogType: 'website',
    body: `    <main class="wrap">
      <div class="tile notice">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(text)}</p>
      </div>
${promo(s)}
    </main>`,
  });
}
