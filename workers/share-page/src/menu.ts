// The menu of an event at https://pinch-app.io/m/<token> (PIN-223): what the guests will eat, in the order they eat
// it. They need no account and aren't asked to get the app: the only mention of Pinch is the line at the bottom.
// Pure functions only, like render.ts.

import {
  escapeHtml,
  factTiles,
  FALLBACK_IMAGE,
  guessNote,
  httpsUrl,
  ingredientHtml,
  ingredientList,
  instructionSteps,
  logo,
  page,
  type SharedRecipe,
  SITE_URL,
  sourceLine,
} from './render';
import { type Course, MENU_STRINGS } from './menuStrings';
import { type PageLanguage, stringsFor } from './strings';

export interface SharedMenuDish {
  course: Course;
  title: string;
  image_url?: string;
  /** Only when the host shares the recipes too. */
  recipe?: SharedRecipe;
}

/** The `event-share` response. Guests' allergies, diets and number are never in it. */
export interface SharedMenu {
  name: string;
  /** "2026-12-18" */
  date: string;
  dishes: SharedMenuDish[];
}

const COURSES: Course[] = ['starter', 'main', 'side', 'dessert'];

const STYLES = `
.menu{max-width:760px}
.menu .tile{padding:24px 20px;margin-top:8px}
.menu h1{margin-top:14px;font-size:36px;line-height:1.02}
[dir=rtl] .menu h1{line-height:1.15}
.menu .when{margin:12px 0 0;color:var(--muted);font-size:17px}
.menu .course{margin-top:32px}
.menu .course>ul{display:flex;flex-direction:column;gap:10px;list-style:none;margin:14px 0 0;padding:0}
.dish{border:1px solid var(--border);border-radius:20px;background:var(--surface);overflow:hidden}
.dish .line{display:flex;align-items:center;gap:14px;min-height:72px;padding:8px}
.dish .thumb{position:relative;flex:none;display:grid;place-items:center;width:72px;height:72px;border-radius:14px;overflow:hidden;background:var(--element)}
.dish .thumb svg{width:28px;height:28px;fill:var(--border)}
.dish .thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.dish h3{flex:1;min-width:0;margin:0;font:600 17px/1.3 var(--sans);overflow-wrap:anywhere}
.dish summary{cursor:pointer;list-style:none}
.dish summary::-webkit-details-marker{display:none}
.dish summary:hover{background:var(--element)}
.dish .open{flex:none;display:inline-flex;align-items:center;gap:10px;padding-inline-end:12px;color:var(--primary-text);font-size:14px;font-weight:600}
.dish .open::after{content:"";width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
.dish details[open] .open::after{transform:translateY(2px) rotate(225deg)}
.dish .full{display:flex;flex-direction:column;gap:20px;padding:16px;border-top:1px solid var(--border)}
.dish .full h4{margin:0;font:700 18px/1.2 var(--display)}
.dish .full .ingredients{position:static;max-height:none;overflow:visible;margin:0;padding:0}
.dish .full .steps li{padding:14px}
.made{margin-top:48px;text-align:center}
.made a{display:inline-flex;align-items:center;gap:8px;min-height:44px;color:var(--muted);font-size:14px;font-weight:600;text-decoration:none}
.made svg{width:20px;height:20px;fill:var(--primary)}
@media (min-width:640px){.menu .tile{padding:32px}.menu h1{font-size:52px}.dish .thumb{width:88px;height:88px}.dish h3{font-size:18px}}
footer{padding-bottom:32px}
@media print{.dish .open{display:none}}
`;

/** "Friday, December 18", with the year only when it isn't this one. */
export function menuDate(date: string, lang: PageLanguage, now = new Date()): string {
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime())) return '';
  return new Intl.DateTimeFormat(lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: day.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(day);
}

/** The menu's own language, for a visitor who doesn't ask for one (a chat making a preview). */
export function menuLanguage(menu: SharedMenu): string | undefined {
  return menu.dishes.find((dish) => dish.recipe?.source_language)?.recipe?.source_language;
}

function recipeHtml(recipe: SharedRecipe, lang: PageLanguage): string {
  const s = stringsFor(lang);
  const ingredients = ingredientList(recipe);
  const steps = instructionSteps(recipe);
  return [
    factTiles(recipe, s),
    ingredients.length &&
      `<section class="ingredients"><h4>${escapeHtml(s.ingredients)}</h4><ul>${ingredients.map((row) => ingredientHtml(row, s)).join('')}</ul>${guessNote(ingredients, s)}</section>`,
    steps.length &&
      `<section class="steps"><h4>${escapeHtml(s.steps)}</h4><ol>${steps.map((text) => `<li><span dir="auto">${escapeHtml(text)}</span></li>`).join('')}</ol></section>`,
    sourceLine(recipe, s),
  ]
    .filter(Boolean)
    .join('');
}

function dishHtml(dish: SharedMenuDish, lang: PageLanguage): string {
  const photo = httpsUrl(dish.image_url);
  const full = dish.recipe ? recipeHtml(dish.recipe, lang) : '';
  const line = `<span class="thumb">${logo()}${
    photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()" />` : ''
  }</span><h3 dir="auto">${escapeHtml(dish.title)}</h3>`;
  return full
    ? `<li class="dish"><details><summary class="line">${line}<span class="open">${escapeHtml(MENU_STRINGS[lang].recipe)}</span></summary><div class="full">${full}</div></details></li>`
    : `<li class="dish"><div class="line">${line}</div></li>`;
}

const madeWith = (lang: PageLanguage) =>
  `<p class="made"><a href="${SITE_URL}/">${logo()}${escapeHtml(MENU_STRINGS[lang].madeWith)}</a></p>`;

export function renderMenuPage(menu: SharedMenu, token: string, lang: PageLanguage = 'en', now = new Date()): string {
  const m = MENU_STRINGS[lang];
  const date = menuDate(menu.date, lang, now);
  const courses = COURSES.map((course) => ({ course, dishes: menu.dishes.filter((dish) => dish.course === course) })).filter(
    ({ dishes }) => dishes.length,
  );
  const photo = menu.dishes.map((dish) => httpsUrl(dish.image_url)).find(Boolean);
  return page({
    lang,
    title: menu.name,
    description: [date, menu.dishes.map((dish) => dish.title).join(', ')].filter(Boolean).join(' · '),
    canonical: `${SITE_URL}/m/${encodeURIComponent(token)}`,
    image: photo ?? FALLBACK_IMAGE,
    ogType: 'website',
    quiet: true,
    styles: STYLES,
    body: `    <main class="wrap menu">
      <div class="tile">
        <p class="eyebrow">${escapeHtml(m.eyebrow)}</p>
        <h1 dir="auto">${escapeHtml(menu.name)}</h1>
        ${date ? `<p class="when">${escapeHtml(date)}</p>` : ''}
      </div>
${courses
  .map(
    ({ course, dishes }) => `      <section class="course">
        <h2>${escapeHtml(m.courses[course])}</h2>
        <ul>${dishes.map((dish) => dishHtml(dish, lang)).join('')}</ul>
      </section>`,
  )
  .join('\n')}
      ${madeWith(lang)}
    </main>`,
  });
}

/** The link was turned off, or the menu couldn't be read just now. */
export function renderMenuNotice(kind: 'gone' | 'failed', lang: PageLanguage = 'en'): string {
  const m = MENU_STRINGS[lang];
  const [title, text] = kind === 'gone' ? [m.goneTitle, m.goneBody] : [m.failedTitle, m.failedBody];
  return page({
    lang,
    title,
    description: text,
    image: FALLBACK_IMAGE,
    ogType: 'website',
    quiet: true,
    styles: STYLES,
    body: `    <main class="wrap">
      <div class="tile notice">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(text)}</p>
      </div>
      ${madeWith(lang)}
    </main>`,
  });
}
