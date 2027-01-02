"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";

import { isAppLanguageCode, type AppLanguageCode } from "@shared/lib/appLanguages";

import { useAuth } from "@/components/AuthProvider";
import { accountPreferences, useAccountPreferences } from "@/lib/accountPreferences";
import { logSetting } from "@/lib/activity/activityLog";
import i18n, { changeLanguage, hasLanguage, loadLanguage, pickLanguage, textDirection } from "@/lib/i18n";
import { LANGUAGE_STORAGE_KEY, LANGUAGE_WAIT_ATTRIBUTE } from "@/lib/theme";

// The head script knows which language this browser will want: start loading it now, not once the session has been read.
if (typeof document !== "undefined") {
  const expected = document.documentElement.getAttribute(LANGUAGE_WAIT_ATTRIBUTE);
  // A failure is handled where the language is switched to, which asks again.
  if (expected && isAppLanguageCode(expected)) loadLanguage(expected).catch(() => {});
}

interface LanguageState {
  language: AppLanguageCode;
  setLanguage: (next: AppLanguageCode) => void;
  /**
   * The language has been worked out and its strings are loaded (or couldn't be). Until then `t` speaks English, which
   * is the language the server draws every page in; someone who reads another doesn't see that page (see below).
   */
  ready: boolean;
}

const LanguageContext = createContext<LanguageState | null>(null);

function readSavedLanguage(): AppLanguageCode | null {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return saved && isAppLanguageCode(saved) ? saved : null;
  } catch {
    return null;
  }
}

function writeSavedLanguage(language: AppLanguageCode) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage blocked: the account still remembers it.
  }
}

/**
 * Which language the app speaks, in this order: the signed-in account's (`user_metadata.locale`, which the mobile
 * app reads and writes too), one picked in this browser (stored under the old Expo web app's key), the
 * browser's. The account's language becomes this browser's pick, so the head script paints it next time and it
 * stays after signing out. An account without a language gets the one in use, so its emails (welcome, codes,
 * receipts) match (PIN-154).
 *
 * Nobody sees the page in English first and then in their own language (PIN-255): the page is hidden by an attribute on
 * <html> (LANGUAGE_WAIT_ATTRIBUTE) until the words are there. The head script sets it before the first paint. It is set here
 * again when someone signs in to an account that speaks a language this browser hasn't loaded. It is an attribute and not
 * a gate in React, so the server's HTML stays whole and nothing is mounted twice.
 * Changing the language in Settings never hides the page.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const sessionLocale = user?.user_metadata?.locale;
  const accountLanguage = useAccountPreferences().prefs.language;
  const [picked, setPicked] = useState<AppLanguageCode | null>(null);
  const [language, setLanguageState] = useState<AppLanguageCode>("en");
  const [ready, setReady] = useState(false);
  /** The last language that finished loading, or failed to. */
  const [settled, setSettled] = useState<AppLanguageCode | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    // The saved pick only exists in the browser, so it is read after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(readSavedLanguage());
  }, []);

  // The account's language becomes this browser's pick. Declared after the read above, so it wins on the first render.
  useEffect(() => {
    if (!accountLanguage) return;
    writeSavedLanguage(accountLanguage);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(accountLanguage);
  }, [accountLanguage]);

  // `loading` is true on the server and in the first render, so the browser's language is only read in the browser.
  const wanted = loading ? null : (accountLanguage ?? picked ?? pickLanguage(sessionLocale, navigator.language));

  // Before the paint that would show a signed-in page in English. Only when the account changes, not the language.
  useLayoutEffect(() => {
    if (wanted && userId && !hasLanguage(wanted)) document.documentElement.setAttribute(LANGUAGE_WAIT_ATTRIBUTE, wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // In the same paint as the words that were waited for.
  useLayoutEffect(() => {
    if (wanted && settled === wanted) document.documentElement.removeAttribute(LANGUAGE_WAIT_ATTRIBUTE);
  }, [wanted, settled]);

  useEffect(() => {
    if (!wanted) return;
    const root = document.documentElement;
    root.lang = wanted;
    root.dir = textDirection(wanted);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLanguageState(wanted);
    let current = true;
    void changeLanguage(wanted)
      .catch((error) => {
        console.warn("[i18n] language load failed", error);
        if (!current) return;
        // The page stays in the language it has, English on a first load: lay it out and read it aloud as that.
        root.lang = i18n.language;
        root.dir = textDirection(i18n.language as AppLanguageCode);
      })
      // Failed or not, the page now shows what it can: hiding it longer wouldn't help.
      .finally(() => {
        // A newer language has its own turn.
        if (!current) return;
        setReady(true);
        setSettled(wanted);
      });
    // Fills an account that has no language yet (saved once it has been read from the server).
    if (!accountLanguage) accountPreferences().reportDevice({ language: wanted });
    return () => {
      current = false;
    };
  }, [wanted, accountLanguage]);

  const setLanguage = useCallback((next: AppLanguageCode) => {
    writeSavedLanguage(next);
    setPicked(next);
    accountPreferences().save({ language: next });
    logSetting("language", next);
  }, []);

  const value = useMemo(() => ({ language, setLanguage, ready }), [language, setLanguage, ready]);
  return (
    <LanguageContext.Provider value={value}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageState {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside <LanguageProvider>");
  return value;
}
