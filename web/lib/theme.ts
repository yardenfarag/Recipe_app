import {
  DEFAULT_THEME_PACK,
  THEME_PACK_ORDER,
  ThemePacks,
  type ThemePack,
  type ThemePackColors,
  type ThemePackId,
} from "@shared/constants/themes";
import { APP_LANGUAGES, isRtlAppLanguage } from "@shared/lib/appLanguages";

export type ThemePreference = "system" | "light" | "dark";
export type Scheme = "light" | "dark";

/** The keys the old Expo web app stored them under, so choices carried over when /app switched (PIN-147). */
export const THEME_STORAGE = { preference: "pinch.themePreference", pack: "pinch.themePack" } as const;
export const LANGUAGE_STORAGE_KEY = "pinch:appLanguage";
/**
 * On <html>, with the language, while the page must not show yet because its words are still English (PIN-255). The head
 * script below sets it, components/LanguageProvider.tsx lifts it once the language has loaded (or couldn't be), and
 * globals.css hides the page under it, behind a spinner.
 */
export const LANGUAGE_WAIT_ATTRIBUTE = "data-language-wait";
/** Spoons or grams: the same key and values as the mobile app (src/hooks/useMeasurementPreference.tsx). */
export const MEASUREMENT_STORAGE_KEY = "pinch:measurementSystem";
/** Metric or US (PIN-53): the same key and values as the mobile app (src/hooks/useUnitSystemPreference.tsx). */
export const UNIT_SYSTEM_STORAGE_KEY = "pinch:unitSystem";

/** Theme pack colour → CSS variable. Tailwind reads these through @theme in globals.css. */
const VARIABLES: Partial<Record<keyof ThemePackColors, string>> = {
  text: "--c-text",
  textSecondary: "--c-text-secondary",
  background: "--c-background",
  surface: "--c-surface",
  surfaceSoft: "--c-surface-soft",
  backgroundElement: "--c-element",
  backgroundSelected: "--c-selected",
  primary: "--c-primary",
  primarySoft: "--c-primary-soft",
  onPrimary: "--c-on-primary",
  primaryText: "--c-primary-text",
  accent: "--c-accent",
  accentSoft: "--c-accent-soft",
  accentText: "--c-accent-text",
  border: "--c-border",
  danger: "--c-danger",
  dangerSoft: "--c-danger-soft",
  warning: "--c-warning",
  warningSoft: "--c-warning-soft",
  success: "--c-success",
  successSoft: "--c-success-soft",
  tabBar: "--c-tab-bar",
  overlay: "--c-overlay",
  frosted: "--c-frosted",
  frostedBorder: "--c-frosted-border",
  mistOrbA: "--c-orb-a",
  mistOrbB: "--c-orb-b",
  mistOrbC: "--c-orb-c",
};

/**
 * Text over a photo (the fade at the bottom of a photo tile) can't follow light and dark: a photo is a photo. It
 * always uses the pack's dark colours, so a light page still gets light text on a dark fade, in the pack's own hue.
 */
const PHOTO_VARIABLES: Partial<Record<keyof ThemePackColors, string>> = {
  background: "--c-scrim",
  text: "--c-on-scrim",
  textSecondary: "--c-on-scrim-muted",
  primary: "--c-scrim-primary",
  onPrimary: "--c-on-scrim-primary",
};

function variables(map: Partial<Record<keyof ThemePackColors, string>>, colors: ThemePackColors): string {
  return Object.entries(map)
    .map(([key, variable]) => `${variable}:${colors[key as keyof ThemePackColors] as string};`)
    .join("");
}

function declarations(pack: ThemePack, scheme: Scheme): string {
  return variables(VARIABLES, pack[scheme]) + variables(PHOTO_VARIABLES, pack.dark);
}

/**
 * Every pack in light and dark, as CSS. `<html data-pack data-scheme>` picks one. Without them (no script yet),
 * Mist follows the system's light or dark setting.
 */
export function themeCss(): string {
  const fallback = ThemePacks[DEFAULT_THEME_PACK];
  const rules = [
    `:root{color-scheme:light;${declarations(fallback, "light")}}`,
    `@media (prefers-color-scheme: dark){:root:not([data-scheme]){color-scheme:dark;${declarations(fallback, "dark")}}}`,
  ];
  for (const id of THEME_PACK_ORDER) {
    for (const scheme of ["light", "dark"] as const) {
      rules.push(
        `:root[data-pack="${id}"][data-scheme="${scheme}"]{color-scheme:${scheme};${declarations(ThemePacks[id], scheme)}}`,
      );
    }
  }
  return rules.join("\n");
}

/**
 * Runs in <head> before the page paints: applies the saved theme and language, so nothing flashes.
 * Kept small and dependency-free; it is inlined as a string. It reads this browser's copy; when signed in, the
 * account's choice replaces it once loaded and is copied back here, so the next visit paints it straight away.
 *
 * The server draws every page in English. For someone who reads another language (the saved one, else the browser's) the
 * page is held until its words have loaded, so they never see the English one first. An English reader's page isn't
 * touched. If one of the app's scripts can't be loaded, the page shows as it is, in English.
 */
export function bootScript(): string {
  const packs = JSON.stringify(THEME_PACK_ORDER);
  const rtl = JSON.stringify(APP_LANGUAGES.map(({ code }) => code).filter(isRtlAppLanguage));
  const codes = JSON.stringify(APP_LANGUAGES.map(({ code }) => code));
  return `(function(){try{
var d=document.documentElement,s=localStorage;
var p=s.getItem(${JSON.stringify(THEME_STORAGE.preference)});
var k=s.getItem(${JSON.stringify(THEME_STORAGE.pack)});
if(k==="potter")k="wizard";
if(${packs}.indexOf(k)<0)k=${JSON.stringify(DEFAULT_THEME_PACK)};
var dark=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);
d.setAttribute("data-pack",k);d.setAttribute("data-scheme",dark?"dark":"light");
var l=s.getItem(${JSON.stringify(LANGUAGE_STORAGE_KEY)});
if(${codes}.indexOf(l)<0){l=(navigator.language||"").toLowerCase().split("-")[0];if(${codes}.indexOf(l)<0)l="en";}
d.lang=l;d.dir=${rtl}.indexOf(l)<0?"ltr":"rtl";
if(l!=="en"){var w=${JSON.stringify(LANGUAGE_WAIT_ATTRIBUTE)};d.setAttribute(w,l);
addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="SCRIPT"&&/\\/_next\\/static\\//.test(t.src)){d.removeAttribute(w);d.lang="en";d.dir="ltr";}},true);}
}catch(e){}})();`;
}

export function resolveScheme(preference: ThemePreference): Scheme {
  if (preference === "light" || preference === "dark") return preference;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function parsePreference(value: string | null): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function parsePack(value: string | null): ThemePackId {
  if (value === "potter") return "wizard";
  return THEME_PACK_ORDER.includes(value as ThemePackId) ? (value as ThemePackId) : DEFAULT_THEME_PACK;
}
