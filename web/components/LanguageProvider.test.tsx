import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => {
  type Snapshot = { userId: string | null; loaded: boolean; prefs: Record<string, unknown> };
  let snapshot: Snapshot = { userId: null, loaded: true, prefs: {} };
  const listeners = new Set<() => void>();
  const set = (next: Snapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  const sync = {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    // Like the real store: signed in, the change shows on the account at once.
    save: vi.fn((changes: Record<string, unknown>) => {
      if (snapshot.userId) set({ ...snapshot, prefs: { ...snapshot.prefs, ...changes } });
    }),
    reportDevice: vi.fn(),
  };
  return { set, sync, reset: () => (snapshot = { userId: null, loaded: true, prefs: {} }) };
});

const words = vi.hoisted(() => ({ loaded: false, change: vi.fn(async () => {}) }));
const auth = vi.hoisted(() => ({ value: { user: null as unknown, loading: false } }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth.value }));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  changeLanguage: words.change,
  hasLanguage: () => words.loaded,
}));

vi.mock("@/lib/accountPreferences", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    accountPreferences: () => store.sync,
    useAccountPreferences: () => useSyncExternalStore(store.sync.subscribe, store.sync.getSnapshot, store.sync.getSnapshot),
  };
});

import { LanguageProvider, useLanguage } from "./LanguageProvider";

const html = () => document.documentElement;
const KEY = "pinch:appLanguage";
const held = () => html().hasAttribute("data-language-wait");

describe("holding an English page back from someone who reads another language (PIN-255)", () => {
  beforeEach(() => {
    store.reset();
    window.localStorage.clear();
    html().removeAttribute("data-language-wait");
    words.loaded = false;
    words.change.mockReset().mockResolvedValue(undefined);
  });

  it("lets the page go once its words are in, not before", async () => {
    window.localStorage.setItem(KEY, "he");
    html().setAttribute("data-language-wait", "he"); // the head script's
    auth.value = { user: null, loading: false };
    let arrive = () => {};
    words.change.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    await act(async () => {});
    expect(held()).toBe(true);
    expect(result.current.ready).toBe(false);
    await act(async () => arrive());
    expect(held()).toBe(false);
    expect(result.current.ready).toBe(true);
  });

  it("shows the page in English, left to right, when the words can't be loaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    window.localStorage.setItem(KEY, "he");
    html().setAttribute("data-language-wait", "he");
    auth.value = { user: null, loading: false };
    words.change.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    await act(async () => {});
    expect(held()).toBe(false);
    expect(result.current.ready).toBe(true);
    expect(html().lang).toBe("en");
    expect(html().dir).toBe("ltr");
  });

  it("holds it again on signing in to an account with a language this browser hasn't loaded", async () => {
    window.localStorage.setItem(KEY, "en");
    auth.value = { user: null, loading: false };
    const { rerender } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    await act(async () => {});
    expect(held()).toBe(false);

    let arrive = () => {};
    words.change.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    auth.value = { user: { id: "u1", user_metadata: { locale: "he" } }, loading: false };
    await act(async () => {
      store.set({ userId: "u1", loaded: false, prefs: { language: "he" } });
      rerender();
    });
    expect(held()).toBe(true);
    await act(async () => arrive());
    expect(held()).toBe(false);
  });

  it("never hides the page when the language is changed in Settings", async () => {
    auth.value = { user: { id: "u1" }, loading: false };
    store.set({ userId: "u1", loaded: true, prefs: { language: "en" } });
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    await act(async () => {});
    words.change.mockReturnValue(new Promise<void>(() => {}));
    await act(async () => result.current.setLanguage("ar"));
    expect(held()).toBe(false);
  });
});

describe("LanguageProvider and the account (PIN-154)", () => {
  beforeEach(() => {
    store.reset();
    window.localStorage.clear();
    auth.value = { user: null, loading: false };
    vi.clearAllMocks();
  });

  it("signed out: this browser's pick, else the browser's language, offered for the first sync", () => {
    window.localStorage.setItem(KEY, "ru");
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    expect(result.current.language).toBe("ru");
    expect(html().lang).toBe("ru");
    expect(store.sync.reportDevice).toHaveBeenLastCalledWith({ language: "ru" });
  });

  it("the account's language wins over this browser's pick and becomes the pick", () => {
    window.localStorage.setItem(KEY, "en");
    auth.value = { user: { id: "u1", user_metadata: { locale: "he" } }, loading: false };
    store.set({ userId: "u1", loaded: false, prefs: { language: "he" } });
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    expect(result.current.language).toBe("he");
    expect(html().dir).toBe("rtl");
    expect(window.localStorage.getItem(KEY)).toBe("he");
    expect(store.sync.save).not.toHaveBeenCalled();

    // Changed on the phone; signing out afterwards keeps it.
    act(() => store.set({ userId: "u1", loaded: true, prefs: { language: "es" } }));
    expect(result.current.language).toBe("es");
    act(() => store.set({ userId: null, loaded: true, prefs: {} }));
    expect(result.current.language).toBe("es");
  });

  it("a change here is saved on the account", () => {
    store.set({ userId: "u1", loaded: true, prefs: { language: "en" } });
    const { result } = renderHook(() => useLanguage(), { wrapper: LanguageProvider });
    act(() => result.current.setLanguage("ar"));
    expect(result.current.language).toBe("ar");
    expect(html().dir).toBe("rtl");
    expect(store.sync.save).toHaveBeenCalledWith({ language: "ar" });
    expect(window.localStorage.getItem(KEY)).toBe("ar");
  });
});
