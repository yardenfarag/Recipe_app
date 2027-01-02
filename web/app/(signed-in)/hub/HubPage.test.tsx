import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeCard } from "@shared/types/recipeCard";

import i18n from "@/lib/i18n";
import type { useHub } from "@/lib/hub/useHub";

import HubPage from "./page";

type Hub = ReturnType<typeof useHub>;
let hub: Hub;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("@/lib/hub/useHub", () => ({ useHub: () => hub }));
let treatsAvailable = false;
vi.mock("@/lib/hub/usePetTreats", () => ({ usePetTreatsAvailable: () => treatsAvailable }));
vi.mock("@/lib/hub/useSavedHubCards", () => ({ useSavedHubCards: () => () => ({ saved: false, onSave: vi.fn() }) }));
vi.mock("@/components/library/LibraryTabs", () => ({ LibraryTabs: () => null }));
vi.mock("@/lib/library/useLibraryLayout", () => ({ useLibraryLayout: () => ({ layout: "grid", setLayout: vi.fn() }) }));

const base = (): Hub => ({
  cards: [],
  loading: false,
  querying: false,
  loadingMore: false,
  error: null,
  errorLoadingMore: false,
  hasMore: false,
  total: 0,
  listEpoch: 0,
  diets: [],
  avoidList: { allergies: [], otherAllergies: [], dislikes: [] },
  avoidsAllergies: false,
  avoidsDislikes: false,
  search: "",
  setSearch: vi.fn(),
  selectedTags: [],
  toggleTag: vi.fn(),
  quick: [],
  toggleQuick: vi.fn(),
  pickChip: vi.fn(),
  clearPanel: vi.fn(),
  sort: "popular",
  setSort: vi.fn(),
  platform: "all",
  setPlatform: vi.fn(),
  clearFilters: vi.fn(),
  availableTags: [],
  loadMore: vi.fn(),
  retry: vi.fn(),
});

const card = { id: "c1", title: "Hub Soup", platform: "youtube", save_count: 2, ingredients: [], instructions: [], servings: 2 } as unknown as RecipeCard;

const renderPage = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <HubPage />
    </I18nextProvider>,
  );

beforeEach(() => {
  hub = base();
  treatsAvailable = false;
  // jsdom has no IntersectionObserver.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

describe("Hub page", () => {
  it("shows the way to the treats only when there are enough of them (PIN-243)", () => {
    const without = renderPage();
    expect(screen.queryByRole("link", { name: "Treats for dogs and cats" })).toBeNull();
    without.unmount();
    treatsAvailable = true;
    renderPage();
    expect(screen.getByRole("link", { name: "Treats for dogs and cats" }).getAttribute("href")).toBe("/hub/treats");
  });

  it("an empty Hub invites a first Snap", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "The Hub is just getting started" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Snap a recipe" }).getAttribute("href")).toBe("/add");
  });

  it("with a search and nothing found, offers to clear it, or to snap a recipe", () => {
    hub = { ...base(), search: "zzz" };
    renderPage();
    expect(screen.getByRole("heading", { name: "No recipes match" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Snap a recipe" }).getAttribute("href")).toBe("/add");
    // The search field has its own small X; this is the button in the middle of the page.
    fireEvent.click(screen.getByText("Clear search"));
    expect(hub.clearFilters).toHaveBeenCalled();
  });

  it("with filters that fit nothing, offers to clear them", () => {
    hub = { ...base(), platform: "tiktok" };
    renderPage();
    // The first is in the chips, which keep the search; this one clears that too.
    fireEvent.click(screen.getAllByRole("button", { name: "Clear filters" }).at(-1)!);
    expect(hub.clearFilters).toHaveBeenCalled();
  });

  it("shows each card linking to its Hub page, with a save button", () => {
    hub = { ...base(), cards: [card], total: 1 };
    renderPage();
    expect(screen.getByRole("link", { name: "Hub Soup" }).getAttribute("href")).toBe("/hub/c1");
    expect(screen.getByRole("button", { name: "Save Hub Soup to your Library" })).toBeDefined();
    expect(screen.getByText("1 recipe")).toBeDefined();
  });

  it("flags the cook's allergies and dislikes on the cards, and says how the list is sorted (PIN-180)", () => {
    const peanut = { ...card, id: "c2", title: "Satay", ingredients: [{ name: "peanut butter" }], contains: ["peanuts", "onion"] } as unknown as RecipeCard;
    const onion = { ...card, id: "c3", title: "Onion tart", ingredients: [{ name: "onion" }], contains: ["onion"] } as unknown as RecipeCard;
    hub = {
      ...base(),
      cards: [card, onion, peanut],
      total: 3,
      avoidList: { allergies: ["peanuts"], otherAllergies: [], dislikes: ["Onion"] },
      avoidsAllergies: true,
      avoidsDislikes: true,
    };
    renderPage();
    expect(screen.getByText("Has ingredients from your allergies: Peanuts")).toBeDefined();
    expect(screen.getByText("Has foods you don’t like: Onion")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByText("Recipes with your allergies come last. Recipes with foods you don’t like come later.")).toBeDefined();
  });

  it("when the first load fails, says so and tries again", () => {
    hub = { ...base(), error: "offline" };
    renderPage();
    expect(screen.getByRole("heading", { name: "Couldn’t load the Hub" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(hub.retry).toHaveBeenCalled();
  });

  it("when the next page fails, keeps the cards and offers a retry", () => {
    hub = { ...base(), cards: [card], total: 5, error: "offline", errorLoadingMore: true };
    renderPage();
    expect(screen.getByRole("link", { name: "Hub Soup" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(hub.retry).toHaveBeenCalled();
  });
});
