import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Recipe } from "@shared/types/recipe";

import { LibraryScreen } from "@/components/library/LibraryScreen";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const recipe = (id: string, title: string, extra: Partial<Recipe> = {}): Recipe => ({
  id,
  title,
  ingredients: [{ name: "salt", quantity: 1, unit: "pinch" }],
  instructions: [{ step: 1, text: "Cook it." }],
  servings: 2,
  extraction_status: "full",
  source_language: "en",
  ...extra,
});

let recipes: Recipe[];
let loadingMore: boolean;
let homeNames: string[] | null;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("@/components/library/HomeTop", () => ({ CARDS: "", ROWS: "", HomeTop: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/snapbar/SnapBarField", () => ({ SnapBarField: () => null }));
vi.mock("@/components/events/EventsCard", () => ({ EventsCard: () => null }));
vi.mock("@/components/library/CookVerdictCard", () => ({ CookVerdictCard: () => null }));
vi.mock("@/lib/usePhoneLayout", () => ({ usePhoneLayout: () => false, isPhoneLayout: () => false }));
vi.mock("@/lib/pantry/useHomeNames", () => ({ useHomeNames: () => ({ names: homeNames, failed: false, retry: vi.fn() }) }));
vi.mock("@/lib/library/useCollections", () => ({ useCollections: () => ({ collections: [] }) }));
vi.mock("@/lib/library/recipeChanges", () => ({ recipeChanges: {} }));
vi.mock("@/lib/library/useRecipes", () => ({
  useRecipes: () => ({
    recipes,
    loading: false,
    loadingMore,
    hasMore: loadingMore,
    total: recipes.length,
    error: null,
    refresh: vi.fn(),
    loadMore: vi.fn(),
    ensureAllLoaded: vi.fn(),
  }),
}));

function open(query: string) {
  window.history.replaceState(null, "", `/app${query}`);
  return render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <LibraryScreen />
      </TooltipProvider>
    </I18nextProvider>,
  );
}

const cards = () => screen.queryAllByRole("article");

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  loadingMore = false;
  homeNames = null;
  recipes = [
    recipe("r1", "Lemon Pasta", { own_version: true, estimated_time_minutes: 20 }),
    recipe("r2", "Oat Pancakes", { kitchen_adapted_summary: "Dairy-free" }),
    recipe("r3", "Beef Ragu"),
    recipe("r4", "Grandma's Soup", { own_version: true, extraction_source: "manual" }),
  ];
});

describe("the Library's filter for your versions (PIN-239)", () => {
  it("shows exactly the cards with the mark, and keeps that in the address", () => {
    open("");
    const marked = cards().filter((card) => card.querySelector("[data-testid=own-version]")).map((card) => card.textContent);
    expect(marked).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Your versions" }));
    expect(cards().map((card) => card.textContent)).toEqual(marked);
    expect(window.location.search).toBe("?quick=ownVersion");
  });

  it("works together with the other filters in the address", () => {
    open("?q=pa&quick=under30,ownVersion");
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.textContent).toContain("Lemon Pasta");
  });

  it("says how a recipe becomes yours when none is, with a way back to all of them", () => {
    recipes = [recipe("r3", "Beef Ragu")];
    open("?quick=ownVersion");
    expect(cards()).toHaveLength(0);
    expect(screen.getByText("Make a recipe yours")).toBeDefined();
    expect(screen.getByText(/Swap an ingredient, remix a recipe or edit it/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Show all recipes" }));
    expect(cards()).toHaveLength(1);
    expect(window.location.search).toBe("");
  });

  it("blames the other filters when there are versions of yours, and nothing while the rest is loading", () => {
    const first = open("?q=ragu&quick=ownVersion");
    expect(screen.queryByText("Make a recipe yours")).toBeNull();
    first.unmount();

    recipes = [recipe("r3", "Beef Ragu")];
    loadingMore = true;
    open("?quick=ownVersion");
    expect(screen.queryByText("Make a recipe yours")).toBeNull();
  });
});

describe("the chips tell when the list is filtered (PIN-262)", () => {
  const all = () => screen.getByRole("button", { name: "All" });
  const clear = () => screen.queryByRole("button", { name: "Clear filters" });

  it.each(["All", "Clear filters"])("All isn't lit with two filters on, and a tap on %s shows everything again", (chip) => {
    open("?quick=under30,ownVersion");
    expect(cards()).toHaveLength(1);
    expect(all().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: chip }));
    expect(cards()).toHaveLength(4);
    expect(all().getAttribute("aria-pressed")).toBe("true");
    expect(clear()).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("a tag counts as a filter; an order doesn't, since every recipe is still there", () => {
    recipes = [recipe("r1", "Lemon Pasta", { tags: ["pasta"] }), recipe("r2", "Cake")];
    const tagged = open("?tag=pasta");
    expect(all().getAttribute("aria-pressed")).toBe("false");
    expect(clear()).not.toBeNull();
    tagged.unmount();
    open("?sort=title_asc");
    expect(all().getAttribute("aria-pressed")).toBe("true");
    expect(clear()).toBeNull();
  });
});

it("what can be cooked with what's at home never includes a treat for a pet (PIN-243)", () => {
  homeNames = ["oats", "pumpkin", "eggs"];
  const ingredients = homeNames.map((name) => ({ name, quantity: 1, unit: "" }));
  recipes = [recipe("r1", "Pumpkin Porridge", { ingredients }), recipe("r2", "Dog biscuits", { ingredients, treat_for: ["dog"] })];
  open("?quick=atHome");
  expect(cards()).toHaveLength(1);
  expect(cards()[0]!.textContent).toContain("Pumpkin Porridge");
});
