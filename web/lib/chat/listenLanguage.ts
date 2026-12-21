import { isChatLanguage, type ChatLanguage } from "@shared/lib/recipeChat/types";

/**
 * The language Pinchat's conversation mode listens in, as the cook chose it on the listening bar. A browser listens
 * in one language at a time and can't tell which is being spoken, so a cook whose app is in English and who talks
 * Hebrew has to say so once. Kept on this device, like the read-aloud setting.
 */
const KEY = "pinch:chatListenLanguage";

/** The cook's choice, or null when they never made one (or storage is blocked). */
export function keptListenLanguage(): ChatLanguage | null {
  if (typeof window === "undefined") return null;
  try {
    const kept = window.localStorage.getItem(KEY);
    return isChatLanguage(kept) ? kept : null;
  } catch {
    return null;
  }
}

export function keepListenLanguage(language: ChatLanguage): void {
  try {
    window.localStorage.setItem(KEY, language);
  } catch {
    // Storage is blocked: the choice lasts for this visit.
  }
}
