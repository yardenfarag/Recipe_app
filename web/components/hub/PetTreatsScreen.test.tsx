import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeCard } from "@shared/types/recipeCard";

import { PetTreatsScreen } from "@/components/hub/PetTreatsScreen";
import { lastTreatsHref } from "@/lib/hub/hubAddress";
import type { usePetTreats } from "@/lib/hub/usePetTreats";
import i18n from "@/lib/i18n";

type Treats = ReturnType<typeof usePetTreats>;
let treats: Treats;
let askedFor: unknown;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("@/lib/hub/usePetTreats", () => ({
  usePetTreats: (pet: unknown) => {
    askedFor = pet;
    return treats;
  },
}));
vi.mock("@/lib/hub/useSavedHubCards", () => ({ useSavedHubCards: () => () => ({ saved: false, onSave: vi.fn() }) }));

const card = {
  id: "t1",
  title: "Pumpkin dog biscuits",
  platform: "web",
  save_count: 1,
  ingredients: [{ name: "pumpkin" }],
  instructions: [],
  servings: 20,
  treat_for: ["dog"],
} as unknown as RecipeCard;

const open = (query = "") => {
  window.history.replaceState(null, "", `/app/hub/treats${query}`);
  return render(
    <I18nextProvider i18n={i18n}>
      <PetTreatsScreen />
    </I18nextProvider>,
  );
};

beforeEach(() => {
  window.sessionStorage.clear();
  treats = { cards: [card], hasMore: false, failed: false, loadingMore: false, loadMore: vi.fn(), retry: vi.fn() };
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});

describe("PetTreatsScreen (PIN-243)", () => {
  it("lists the treats like the Hub does, each opening its Hub page", () => {
    open();
    expect(screen.getByRole("heading", { level: 1, name: "Treats for dogs and cats" })).toBeDefined();
    expect(askedFor).toBeNull();
    expect(screen.getByRole("link", { name: "Pumpkin dog biscuits" }).getAttribute("href")).toBe("/hub/t1");
    expect(screen.getByRole("button", { name: "Save Pumpkin dog biscuits to your Library" })).toBeDefined();
  });

  it("keeps the pet in the address, and remembers it for the way back from a treat", () => {
    open("?pet=cat");
    expect(askedFor).toBe("cat");
    expect(screen.getByRole("radio", { name: "Cats" }).getAttribute("aria-checked")).toBe("true");
    expect(lastTreatsHref()).toBe("/hub/treats?pet=cat");
    fireEvent.click(screen.getByRole("radio", { name: "Dogs" }));
    expect(window.location.search).toBe("?pet=dog");
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(window.location.search).toBe("");
  });

  it("shows the outline while it loads", () => {
    treats = { ...treats, cards: null };
    open();
    expect(screen.getByRole("status").textContent).toContain(i18n.t("a11y.loading"));
  });

  it("with none for this pet, offers all of them; with none at all, the Hub", () => {
    treats = { ...treats, cards: [] };
    const one = open("?pet=cat");
    expect(screen.getByRole("heading", { name: i18n.t("petTreats.emptyTitle") })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("petTreats.showAll") }));
    expect(window.location.search).toBe("");
    one.unmount();

    open();
    expect(screen.queryByRole("button", { name: i18n.t("petTreats.showAll") })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Back to Hub" })).toHaveLength(2);
  });

  it("says when it couldn't load, with Try again; cards already there stay", () => {
    treats = { ...treats, cards: null, failed: true };
    const none = open();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(treats.retry).toHaveBeenCalledOnce();
    none.unmount();

    treats = { ...treats, cards: [card], retry: vi.fn() };
    open();
    expect(screen.getByRole("link", { name: "Pumpkin dog biscuits" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.retry") }));
    expect(treats.retry).toHaveBeenCalledOnce();
  });
});
