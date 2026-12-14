// Builds the pages of pinch-app.io, once per language:
//   /                   the landing page, from landing/index.html
//   /guides/<name>/     a page per guide in content/guides/*.md, from landing/guide.html
//   /<lang>/…           the same pages in each other language (see SITE_LANGUAGES)
// so search engines and AI assistants can cite each one in the reader's language.
//
// Text comes from two places:
//   landing/strings/<lang>.json   every string in the two templates ({{t:key}}, or {{h:key}} for
//                                 the one string that carries HTML). English is en.json.
//   content/guides/<lang>/*.md    a guide's translation, under the same file name as the English.
// A language is live once it has a strings file. A string or a guide that has no translation
// falls back to English: the string is shown in English, and links go to the English guide.
//
// Each guide starts with a front matter block of `key: value` lines: title, description (the card
// text and meta description), order, and updated (YYYY-MM-DD). A translation leaves out order and
// adds sourceUpdated: the English guide's `updated` date it was translated from.
// An English guide can add `androidSoon: true` for a feature that is on iPhone and the web but not
// yet in the Android store build. Its card and page then say so, in every language.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Marked } from 'marked';

import { describeRecipe, DIETS, DISLIKES, FIRST_CHOICES, PEOPLE, UNITS } from '../landing/try-it.mjs';

export const SITE_URL = 'https://pinch-app.io';
export const DEFAULT_LANGUAGE = 'en';
// The app's languages (shared/lib/appLanguages.ts), in the same order.
export const SITE_LANGUAGES = [
  { code: 'en', label: 'English', dir: 'ltr', dateLocale: 'en-US' },
  { code: 'es', label: 'Español', dir: 'ltr', dateLocale: 'es' },
  { code: 'he', label: 'עברית', dir: 'rtl', dateLocale: 'he' },
  { code: 'ru', label: 'Русский', dir: 'ltr', dateLocale: 'ru' },
  // Western digits, like the rest of the Arabic copy.
  { code: 'ar', label: 'العربية', dir: 'rtl', dateLocale: 'ar-u-nu-latn' },
];
export const GUIDES_MARKER = '<!-- GUIDES -->';
export const GUIDE_LINKS_MARKER = '<!-- GUIDE LINKS -->';
// What the language menu and banner remember, so a visitor who chose is not asked again.
export const LANGUAGE_CHOICE_KEY = 'pinch:site-language';

const REQUIRED_FIELDS = ['title', 'description', 'order', 'updated'];
const TRANSLATION_FIELDS = ['title', 'description', 'updated', 'sourceUpdated'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LANDING_PLACEHOLDERS = [
  'LANG',
  'DIR',
  'URL',
  'ALTERNATES',
  'STRUCTURED_DATA',
  'LANG_BANNER',
  'LANG_MENU',
  'RECIPES',
  'SOCIAL_LINKS',
  'SOCIAL_FOOTER',
  'FAQ',
  'TRY_CHOICES',
  'TRY_LINE',
  'TRY_ROWS',
  'TRY_TEXT',
  'SUPPORT_TEXT',
];
const GUIDE_PLACEHOLDERS = [
  'LANG',
  'DIR',
  'TITLE',
  'DESCRIPTION',
  'URL',
  'ALTERNATES',
  'UPDATED',
  'UPDATED_LINE',
  'AVAILABILITY',
  'STRUCTURED_DATA',
  'LANG_BANNER',
  'LANG_MENU',
  'RECIPES',
  'SOCIAL_LINKS',
  'SOCIAL_FOOTER',
  'HOME',
  'BODY',
  'MORE_GUIDES',
  'SUPPORT_TEXT',
];
// Section subtitles a language may leave out ("") when no line reads well in it: the paragraph
// is dropped, rather than shown in English.
export const OPTIONAL_STRINGS = ['features.sub', 'how.sub', 'compare.sub', 'guides.sub'];
// Everything the support form (landing/support.js) shows, in the page's language.
const SUPPORT_TEXT_KEYS = [
  'title',
  'intro',
  'name',
  'email',
  'subject',
  'message',
  'cancel',
  'send',
  'required',
  'badEmail',
  'sending',
  'thanks',
  'failed',
];

const marked = new Marked();

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// JSON for an inline <script>: `</` would end the script tag early.
function scriptJson(data, indent) {
  return JSON.stringify(data, null, indent).replace(/<\//g, '<\\/');
}

function language(code) {
  const found = SITE_LANGUAGES.find((lang) => lang.code === code);
  if (!found) throw new Error(`"${code}" is not a site language`);
  return found;
}

export function homePath(lang = DEFAULT_LANGUAGE) {
  return lang === DEFAULT_LANGUAGE ? '/' : `/${lang}/`;
}

export function guidePath(slug, lang = DEFAULT_LANGUAGE) {
  return `${homePath(lang)}guides/${slug}/`;
}

// The public recipe lists, served by the share Worker (workers/share-page).
export function recipesPath(lang = DEFAULT_LANGUAGE) {
  return `${homePath(lang)}recipes/`;
}

export function parseGuide(source, file, requiredFields = REQUIRED_FIELDS) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const colon = line.indexOf(':');
    if (colon < 0) throw new Error(`${file}: bad front matter line "${line}"`);
    meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  for (const field of requiredFields) {
    if (!meta[field]) throw new Error(`${file}: front matter needs "${field}"`);
  }
  for (const field of ['updated', 'sourceUpdated']) {
    if (meta[field] && !DATE.test(meta[field])) {
      throw new Error(`${file}: "${field}" must be a YYYY-MM-DD date`);
    }
  }
  return { meta, markdown: match[2] };
}

export function markdownToHtml(markdown) {
  // Wide tables scroll sideways on phones instead of squeezing the page.
  return marked
    .parse(markdown, { async: false })
    .replace(/<table>/g, '<div class="table-scroll"><table>')
    .replace(/<\/table>/g, '</table></div>');
}

function readGuides(dir, lang, requiredFields) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const file = join(dir, name);
      const { meta, markdown } = parseGuide(readFileSync(file, 'utf8'), file, requiredFields);
      return { slug: name.slice(0, -3), lang, meta, html: markdownToHtml(markdown) };
    });
}

// The guides in one language, in the English guides' order. A translation is only a guide when
// the English guide of the same name exists.
export function loadGuides(contentDir, lang = DEFAULT_LANGUAGE) {
  const english = readGuides(join(contentDir, 'guides'), DEFAULT_LANGUAGE, REQUIRED_FIELDS).sort(
    (a, b) => Number(a.meta.order) - Number(b.meta.order),
  );
  if (lang === DEFAULT_LANGUAGE) return english;
  const dir = join(contentDir, 'guides', language(lang).code);
  if (!existsSync(dir)) return [];
  const translations = new Map(readGuides(dir, lang, TRANSLATION_FIELDS).map((guide) => [guide.slug, guide]));
  for (const slug of translations.keys()) {
    if (!english.some((guide) => guide.slug === slug)) {
      throw new Error(`${join(dir, `${slug}.md`)}: no English guide named "${slug}"`);
    }
  }
  return english
    .filter((guide) => translations.has(guide.slug))
    .map((guide) => {
      const translation = translations.get(guide.slug);
      const meta = { ...translation.meta, order: guide.meta.order };
      if (guide.meta.androidSoon) meta.androidSoon = guide.meta.androidSoon;
      return { ...translation, meta };
    });
}

// Everything the pages are built from: the live languages, their strings and their guides.
export function loadSite(root) {
  const stringsFile = (code) => join(root, 'landing', 'strings', `${code}.json`);
  if (!existsSync(stringsFile(DEFAULT_LANGUAGE))) throw new Error('landing/strings/en.json is missing');
  const languages = SITE_LANGUAGES.filter((lang) => existsSync(stringsFile(lang.code)));
  const strings = {};
  const guides = {};
  for (const { code } of languages) {
    strings[code] = JSON.parse(readFileSync(stringsFile(code), 'utf8'));
    guides[code] = loadGuides(join(root, 'content'), code);
  }
  return { languages, strings, guides };
}

function lookup(strings, key) {
  return key.split('.').reduce((value, part) => (value == null ? undefined : value[part]), strings);
}

// A string in `lang`, or in English when the translation is missing.
function translator(site, lang) {
  return (key) => {
    const value = lookup(site.strings[lang], key) ?? lookup(site.strings[DEFAULT_LANGUAGE], key);
    if (value === undefined) throw new Error(`landing/strings/en.json has no "${key}"`);
    return value;
  };
}

function findGuide(site, slug, lang) {
  return site.guides[lang]?.find((guide) => guide.slug === slug);
}

// The guide as `lang` readers get it: the translation, or the English guide when there is none.
function guideFor(site, slug, lang) {
  return findGuide(site, slug, lang) ?? findGuide(site, slug, DEFAULT_LANGUAGE);
}

// Every language a page exists in, English first. `page` is { lang } for a landing page or
// { lang, slug } for a guide.
function versions(site, page) {
  return site.languages
    .filter((lang) => !page.slug || findGuide(site, page.slug, lang.code))
    .map((lang) => ({
      ...lang,
      path: page.slug ? guidePath(page.slug, lang.code) : homePath(lang.code),
    }));
}

function renderAlternates(site, page) {
  const all = versions(site, page);
  if (all.length < 2) return '';
  return [...all.map((v) => [v.code, v.path]), ['x-default', all[0].path]]
    .map(([code, path]) => `<link rel="alternate" hreflang="${code}" href="${SITE_URL}${path}" />`)
    .join('\n    ');
}

// Pinch's social profiles. The header and the footer link them with each platform's logo (the
// glyphs from Simple Icons, CC0); the Organization's sameAs lists them.
const SOCIAL_PROFILES = [
  {
    key: 'instagram',
    url: 'https://www.instagram.com/pinch_recipe_library/',
    logo: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
  },
  {
    key: 'youtube',
    url: 'https://www.youtube.com/@Pinch_Recipe_Library',
    logo: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
  {
    key: 'linkedin',
    url: 'https://www.linkedin.com/company/pinch-rl',
    logo: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
];

// The header's is a labelled nav; the footer repeats the same links, so it is a plain row.
function renderSocialLinks(site, page, where) {
  const t = translator(site, page.lang);
  const links = SOCIAL_PROFILES.map(
    ({ key, url, logo }) =>
      `<a href="${url}" target="_blank" rel="noopener me" aria-label="${escapeHtml(t(`social.${key}`))}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${logo}" /></svg>
        </a>`,
  ).join('\n        ');
  if (where === 'footer') return `<div class="social">
        ${links}
      </div>`;
  return `<nav class="social" aria-label="${escapeHtml(t('social.label'))}">
        ${links}
      </nav>`;
}

// Real links, so it works without JavaScript and crawlers can follow it to every language.
// A page with no translation in a language links to that language's home page.
function renderLanguageMenu(site, page) {
  if (site.languages.length < 2) return '';
  const t = translator(site, page.lang);
  const paths = new Map(versions(site, page).map((v) => [v.code, v.path]));
  const links = site.languages
    .map((lang) => {
      const current = lang.code === page.lang ? ' aria-current="true"' : '';
      const href = paths.get(lang.code) ?? homePath(lang.code);
      return `<a href="${href}" lang="${lang.code}" hreflang="${lang.code}" data-lang="${lang.code}"${current}>${escapeHtml(lang.label)}</a>`;
    })
    .join('\n          ');
  return `<details class="lang-menu">
        <summary aria-label="${escapeHtml(t('lang.menuLabel'))}">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.5 2.5 3.75 5.5 3.75 9S14.5 18.5 12 21c-2.5-2.5-3.75-5.5-3.75-9S9.5 5.5 12 3z" />
          </svg>
          <span lang="${page.lang}">${escapeHtml(language(page.lang).label)}</span>
        </summary>
        <div class="lang-list">
          ${links}
        </div>
      </details>`;
}

// A slim bar above the page that offers it in the visitor's browser language. Nobody is
// redirected. It starts hidden and its script runs before the page below it paints, so it never
// shifts the layout, and crawlers and visitors without JavaScript never see it. Each offer is
// written in its own language, so every page carries all of them.
function renderLanguageBanner(site, page) {
  if (site.languages.length < 2) return '';
  const offers = {};
  for (const version of versions(site, page)) {
    if (version.code === page.lang) continue;
    const t = translator(site, version.code);
    offers[version.code] = {
      href: version.path,
      dir: version.dir,
      text: t('lang.banner'),
      close: t('lang.dismiss'),
    };
  }
  return `<div class="lang-banner" id="lang-banner" hidden>
      <a id="lang-banner-link" href="${homePath(page.lang)}"></a>
      <button type="button" id="lang-banner-close">×</button>
    </div>
    <script>
      (function () {
        var KEY = '${LANGUAGE_CHOICE_KEY}';
        var PAGE = '${page.lang}';
        var OFFERS = ${scriptJson(offers)};
        function remember(value) {
          try {
            localStorage.setItem(KEY, value);
          } catch (e) {}
        }
        // A pick in the language menu (or the banner) is remembered, and the menu closes on a click outside it.
        document.addEventListener('click', function (event) {
          var link = event.target.closest && event.target.closest('[data-lang]');
          if (link) remember(link.getAttribute('data-lang'));
          var menu = document.querySelector('.lang-menu');
          if (menu && menu.open && !menu.contains(event.target)) menu.open = false;
        });
        try {
          if (localStorage.getItem(KEY)) return;
        } catch (e) {}
        // The visitor's languages in their order of preference: the first one we have wins,
        // and when that is this page's language there is nothing to offer.
        var wanted = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
        for (var i = 0; i < wanted.length; i++) {
          var code = String(wanted[i]).toLowerCase().split('-')[0];
          if (code === 'iw') code = 'he';
          if (code === PAGE) return;
          if (!OFFERS[code]) continue;
          var banner = document.getElementById('lang-banner');
          var link = document.getElementById('lang-banner-link');
          var close = document.getElementById('lang-banner-close');
          banner.dir = OFFERS[code].dir;
          link.href = OFFERS[code].href;
          link.lang = code;
          link.setAttribute('data-lang', code);
          link.textContent = OFFERS[code].text;
          close.setAttribute('aria-label', OFFERS[code].close);
          close.addEventListener('click', function () {
            banner.hidden = true;
            remember('dismissed');
          });
          banner.hidden = false;
          return;
        }
      })();
    </script>`;
}

// A card (or a footer link) per guide, in the page's language where the guide is translated.
function guideLinks(site, lang, slugs) {
  return slugs.map((slug) => {
    const guide = guideFor(site, slug, lang);
    // An untranslated guide is marked as English for screen readers and crawlers.
    const foreign = guide.lang === lang ? '' : ` lang="${guide.lang}" hreflang="${guide.lang}"`;
    return { guide, href: guidePath(slug, guide.lang), foreign };
  });
}

function allSlugs(site) {
  return site.guides[DEFAULT_LANGUAGE].map((guide) => guide.slug);
}

// The id keeps old links like /#save-tiktok-recipes working: the page script follows them here.
function renderGuides(site, lang) {
  const t = translator(site, lang);
  return guideLinks(site, lang, allSlugs(site))
    .map(
      ({ guide, href, foreign }) => `<a class="card guide reveal" id="${guide.slug}" href="${href}"${foreign}>
            <h3>${escapeHtml(guide.meta.title)}</h3>
            <p>${escapeHtml(guide.meta.description)}</p>${androidSoonChip(t, guide)}
          </a>`,
    )
    .join('\n          ');
}

function renderGuideLinks(site, lang, slugs = allSlugs(site)) {
  return guideLinks(site, lang, slugs)
    .map(({ guide, href, foreign }) => `<a href="${href}"${foreign}>${escapeHtml(guide.meta.title)}</a>`)
    .join('\n          ');
}

// FAQ answers are plain text with Markdown links: [text](/path).
const ANSWER_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

function answerHtml(text) {
  return escapeHtml(text).replace(ANSWER_LINK, '<a href="$2">$1</a>');
}

function answerText(text) {
  return text.replace(ANSWER_LINK, '$1');
}

function renderFaq(items) {
  return items
    .map(({ q, a, more }, index) => {
      const answer = more ? `${a} ${more}` : a;
      return `<details class="card reveal"${index === 0 ? ' open' : ''}>
            <summary>${escapeHtml(q)}</summary>
            <p>${answerHtml(answer)}</p>
          </details>`;
    })
    .join('\n          ');
}

// The choices of "Watch one recipe become yours": real checkboxes and radio buttons that look like chips.
function renderTryChoices(text) {
  const group = (legend, type, name, options, picked) => `<fieldset>
              <legend>${escapeHtml(legend)}</legend>
              ${options
                .map(
                  ([value, label]) =>
                    `<label class="chip"><input type="${type}" name="${name}" value="${value}"${picked.includes(value) ? ' checked' : ''} /><span>${escapeHtml(label)}</span></label>`,
                )
                .join('\n              ')}
            </fieldset>`;
  const { diets, dislikes, people, units } = FIRST_CHOICES;
  return [
    group(text.eat, 'checkbox', 'diet', DIETS.map((key) => [key, text.diets[key]]), diets),
    group(text.avoid, 'checkbox', 'dislike', DISLIKES.map((key) => [key, text.foods[key]]), dislikes),
    group(text.cookFor, 'radio', 'people', PEOPLE.map((n) => [n, n]), [people]),
    group(text.measure, 'radio', 'units', UNITS.map((key) => [key, text[key]]), [units]),
  ].join('\n            ');
}

function renderTryRows(rows) {
  return rows
    .map(
      (row) => `<li${row.changed ? ' class="is-changed"' : ''} data-food="${row.food}">
                <div>
                  <span class="strike">${escapeHtml(row.from)}</span>
                  <div class="try-more" aria-hidden="${!row.changed}"><div><b class="try-to">${escapeHtml(row.to)}</b><span class="try-why">${escapeHtml(row.why)}</span></div></div>
                </div>
                <span class="try-amount">${escapeHtml(row.amount)}</span>
              </li>`,
    )
    .join('\n              ');
}

const APP_STORE_URL = 'https://apps.apple.com/us/app/pinch-recipe-library/id6796310453';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.pinch.myapp';
const ORGANIZATION_ID = `${SITE_URL}/#organization`;
const STORE_NAME = 'Pinch: Recipe Library';

// The landing page's structured data: who Pinch is, the three apps, and the FAQ.
function landingStructuredData(site, lang) {
  const t = translator(site, lang);
  const named = { name: STORE_NAME, alternateName: ['Pinch', 'Pinch Recipe Library'] };
  const appLanguages = SITE_LANGUAGES.map(({ code }) => code);
  const free = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  const publisher = { '@id': ORGANIZATION_ID };
  const mobileApp = (id, operatingSystem, storeUrl) => ({
    '@type': 'MobileApplication',
    '@id': `${SITE_URL}/#${id}`,
    ...named,
    url: `${SITE_URL}/`,
    description: t('meta.appDescription'),
    operatingSystem,
    applicationCategory: 'LifestyleApplication',
    applicationSubCategory: 'Food & Drink',
    image: `${SITE_URL}/icon-512.png`,
    installUrl: storeUrl,
    sameAs: [storeUrl],
    inLanguage: appLanguages,
    offers: free,
    publisher,
  });
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': ORGANIZATION_ID,
        ...named,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon-512.png`,
        disambiguatingDescription: t('meta.disambiguation'),
        sameAs: [APP_STORE_URL, PLAY_STORE_URL, ...SOCIAL_PROFILES.map((p) => p.url)],
      },
      mobileApp('ios-app', 'iOS', APP_STORE_URL),
      mobileApp('android-app', 'Android', PLAY_STORE_URL),
      {
        '@type': 'WebApplication',
        '@id': `${SITE_URL}/#web-app`,
        ...named,
        url: `${SITE_URL}/app/`,
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        applicationCategory: 'LifestyleApplication',
        offers: free,
        publisher,
      },
    ],
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: t('faq.items').map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: answerText(a) },
    })),
  };
  return [graph, faq]
    .map((data) => `<script type="application/ld+json">\n${scriptJson(data, 2)}\n    </script>`)
    .join('\n    ');
}

function guideStructuredData(guide, url) {
  return scriptJson(
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.meta.title,
      description: guide.meta.description,
      url,
      mainEntityOfPage: url,
      image: `${SITE_URL}/og-image.jpg`,
      dateModified: guide.meta.updated,
      inLanguage: guide.lang,
      author: { '@id': ORGANIZATION_ID },
      publisher: {
        '@type': 'Organization',
        '@id': ORGANIZATION_ID,
        name: STORE_NAME,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon-512.png`,
      },
    },
    2,
  );
}

function formatDate(isoDate, lang) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(language(lang).dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// "Updated {date}", with the date as a <time> wherever the language puts it.
// A feature that Android phones only get with the next store build (see androidSoon above).
function isAndroidSoon(guide) {
  return guide.meta.androidSoon === 'true';
}

function androidSoonChip(t, guide) {
  return isAndroidSoon(guide) ? `
            <span class="soon">${escapeHtml(t('availability.chip'))}</span>` : '';
}

function availabilityNote(t, guide) {
  return isAndroidSoon(guide) ? `<p class="soon-note">${escapeHtml(t('availability.note'))}</p>` : '';
}

function updatedLine(t, guide) {
  const time = `<time datetime="${guide.meta.updated}">${escapeHtml(formatDate(guide.meta.updated, guide.lang))}</time>`;
  return escapeHtml(t('guides.updated')).replace('{date}', time);
}

// Fills a template: {{t:key}} is a string as text, {{h:key}} a string that carries its own HTML,
// and {{NAME}} a value built here. Function replacers, so `$` in a guide is never read as a
// replacement pattern.
function fill(templateHtml, file, placeholders, values, t) {
  for (const name of placeholders) {
    if (!templateHtml.includes(`{{${name}}}`)) throw new Error(`${file} is missing {{${name}}}`);
  }
  return templateHtml
    .replace(/\r?\n[ \t]*<p[^>]*>\{\{t:([\w.]+)\}\}<\/p>/g, (line, key) =>
      OPTIONAL_STRINGS.includes(key) && t(key) === '' ? '' : line,
    )
    .replace(/\{\{(t|h):([\w.]+)\}\}/g, (_, mode, key) => (mode === 't' ? escapeHtml(t(key)) : t(key)))
    .replace(/\{\{([A-Z_]+)\}\}/g, (placeholder, name) => values[name] ?? placeholder);
}

function supportText(t) {
  return scriptJson(Object.fromEntries(SUPPORT_TEXT_KEYS.map((key) => [key, t(`support.${key}`)])));
}

export function buildLanding(landingHtml, site, lang = DEFAULT_LANGUAGE) {
  for (const marker of [GUIDES_MARKER, GUIDE_LINKS_MARKER]) {
    if (!landingHtml.includes(marker)) throw new Error(`landing/index.html is missing ${marker}`);
  }
  const t = translator(site, lang);
  const page = { lang };
  const tryText = t('try');
  const tryRecipe = describeRecipe(FIRST_CHOICES, tryText, lang);
  const values = {
    LANG: lang,
    DIR: language(lang).dir,
    URL: `${SITE_URL}${homePath(lang)}`,
    ALTERNATES: renderAlternates(site, page),
    STRUCTURED_DATA: landingStructuredData(site, lang),
    LANG_BANNER: renderLanguageBanner(site, page),
    LANG_MENU: renderLanguageMenu(site, page),
    RECIPES: recipesPath(lang),
    SOCIAL_LINKS: renderSocialLinks(site, page, 'header'),
    SOCIAL_FOOTER: renderSocialLinks(site, page, 'footer'),
    FAQ: renderFaq(t('faq.items')),
    TRY_CHOICES: renderTryChoices(tryText),
    TRY_LINE: escapeHtml(tryRecipe.line),
    TRY_ROWS: renderTryRows(tryRecipe.rows),
    TRY_TEXT: scriptJson(tryText),
    SUPPORT_TEXT: supportText(t),
  };
  return fill(landingHtml, 'landing/index.html', LANDING_PLACEHOLDERS, values, t)
    .replace(GUIDES_MARKER, () => renderGuides(site, lang))
    .replace(GUIDE_LINKS_MARKER, () => renderGuideLinks(site, lang));
}

// Links between guides stay in the reader's language where the other guide is translated.
function localizeGuideLinks(html, site, lang) {
  if (lang === DEFAULT_LANGUAGE) return html;
  return html.replace(/href="\/guides\/([a-z0-9-]+)\/"/g, (link, slug) =>
    findGuide(site, slug, lang) ? `href="${guidePath(slug, lang)}"` : link,
  );
}

export function buildGuidePage(templateHtml, site, guide) {
  const { lang, slug } = guide;
  const t = translator(site, lang);
  const page = { lang, slug };
  const url = `${SITE_URL}${guidePath(slug, lang)}`;
  const others = allSlugs(site).filter((other) => other !== slug);
  const values = {
    LANG: lang,
    DIR: language(lang).dir,
    TITLE: escapeHtml(guide.meta.title),
    DESCRIPTION: escapeHtml(guide.meta.description),
    URL: url,
    ALTERNATES: renderAlternates(site, page),
    UPDATED: guide.meta.updated,
    UPDATED_LINE: updatedLine(t, guide),
    AVAILABILITY: availabilityNote(t, guide),
    STRUCTURED_DATA: guideStructuredData(guide, url),
    LANG_BANNER: renderLanguageBanner(site, page),
    LANG_MENU: renderLanguageMenu(site, page),
    RECIPES: recipesPath(lang),
    SOCIAL_LINKS: renderSocialLinks(site, page, 'header'),
    SOCIAL_FOOTER: renderSocialLinks(site, page, 'footer'),
    HOME: homePath(lang),
    BODY: localizeGuideLinks(guide.html, site, lang),
    MORE_GUIDES: renderGuideLinks(site, lang, others),
    SUPPORT_TEXT: supportText(t),
  };
  return fill(templateHtml, 'landing/guide.html', GUIDE_PLACEHOLDERS, values, t);
}

// Every page of the site as { path, html }: a landing page per live language, and a page per
// guide in each language it is written in.
export function buildSitePages(site, { landingHtml, guideHtml }) {
  const pages = [];
  for (const { code } of site.languages) {
    pages.push({ path: homePath(code), html: buildLanding(landingHtml, site, code) });
    for (const guide of site.guides[code]) {
      pages.push({ path: guidePath(guide.slug, code), html: buildGuidePage(guideHtml, site, guide) });
    }
  }
  return pages;
}

function sitemapUrl(site, page, lastmod) {
  const all = versions(site, page);
  const path = all.find((v) => v.code === page.lang).path;
  const alternates =
    all.length < 2
      ? ''
      : [...all.map((v) => [v.code, v.path]), ['x-default', all[0].path]]
          .map(
            ([code, href]) =>
              `    <xhtml:link rel="alternate" hreflang="${code}" href="${SITE_URL}${href}" />\n`,
          )
          .join('');
  return `  <url>
    <loc>${SITE_URL}${path}</loc>
    <lastmod>${lastmod}</lastmod>
${alternates}  </url>
`;
}

// Adds the landing page in every language and a <url> per guide per language to
// public/sitemap.xml. Each one lists its other language versions.
export function buildSitemap(sitemapXml, site) {
  const home = /  <url>\s*<loc>https:\/\/pinch-app\.io\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/url>\r?\n/;
  const match = home.exec(sitemapXml);
  if (!match) throw new Error('public/sitemap.xml is missing the home page <url> with a lastmod');
  if (!sitemapXml.includes('</urlset>')) throw new Error('public/sitemap.xml is missing </urlset>');
  const homes = site.languages.map(({ code }) => sitemapUrl(site, { lang: code }, match[1])).join('');
  const guides = site.languages
    .flatMap(({ code }) =>
      site.guides[code].map((guide) => sitemapUrl(site, { lang: code, slug: guide.slug }, guide.meta.updated)),
    )
    .join('');
  const xhtml = site.languages.length < 2 ? '' : 'xmlns:xhtml="http://www.w3.org/1999/xhtml" ';
  return sitemapXml
    .replace('<urlset ', `<urlset ${xhtml}`)
    .replace(home, () => homes)
    .replace('</urlset>', () => `${guides}</urlset>`);
}

// /llms.txt for AI assistants, from landing/llms.txt: {{GUIDES}} becomes a link per English guide
// with its description, and {{LANGUAGES}} a link to the home page in each other language.
export function buildLlmsTxt(template, site) {
  for (const marker of ['{{GUIDES}}', '{{LANGUAGES}}']) {
    if (!template.includes(marker)) throw new Error(`landing/llms.txt is missing ${marker}`);
  }
  const guides = site.guides[DEFAULT_LANGUAGE]
    .map((guide) => `- [${guide.meta.title}](${SITE_URL}${guidePath(guide.slug)}): ${guide.meta.description}`)
    .join('\n');
  const languages = site.languages
    .filter(({ code }) => code !== DEFAULT_LANGUAGE)
    .map(({ code, label }) => `- [${label}](${SITE_URL}${homePath(code)})`)
    .join('\n');
  return template.replace('{{GUIDES}}', () => guides).replace('{{LANGUAGES}}', () => languages);
}

// The landing page's tracking and the support form (landing/support.js) talk to Supabase with
// the public key. Left as placeholders, tracking is off and the form says it couldn't send.
export function fillSupabaseConfig(html, url, key) {
  // Trimmed: a secret saved with a trailing newline breaks the JS string and blanks the page.
  const supabaseUrl = (url ?? '').trim().replace(/\/$/, '');
  const supabaseKey = (key ?? '').trim();
  if (!supabaseUrl || !supabaseKey) return html;
  return html.replace('__SUPABASE_URL__', supabaseUrl).replace('__SUPABASE_KEY__', supabaseKey);
}
