import { fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";
import type { Recipe } from "@shared/types/recipe";

import { fakeActions } from "@/components/recipe/actions/fakeActions";
import { RecipeActionsContext, type RecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { MadeYours } from "@/components/recipe/MadeYours";
import { SnapRevealProvider } from "@/components/recipe/SnapReveal";
import type { ReadingChoices, RecipeDisplay } from "@/components/recipe/types";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const home = vi.hoisted(() => ({ names: [] as string[] | null, failed: false }));
vi.mock("@/lib/pantry/useHomeNames", () => ({ useHomeNames: () => ({ ...home, retry: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const pasta = [
  { name: "Penne", quantity: 200, unit: "g" },
  { name: "Heavy cream", quantity: 1, unit: "cup" },
  { name: "Garlic", quantity: 2, unit: "clove" },
];
const recipe = { id: "r1", title: "Pasta", servings: 4, source_language: "en", ingredients: pasta, instructions: [], extraction_status: "full" } as unknown as Recipe;
const adaptedRecipe = {
  ...recipe,
  ingredients: [pasta[0], { name: "Coconut milk", quantity: 1, unit: "cup" }, pasta[2]],
  kitchen_adapted_summary: "Swapped the cream.",
  kitchen_original: { title: "Pasta", servings: 4, ingredients: pasta, instructions: [], language: "en" },
} as unknown as Recipe;

const displayOf = (of: Recipe, extra: Partial<RecipeDisplay> = {}): RecipeDisplay => ({
  recipe: of,
  title: of.title,
  ingredients: of.ingredients,
  instructions: [],
  contentLanguage: "en",
  translated: false,
  direction: "ltr",
  unitLanguage: "en",
  ...extra,
});

type Options = {
  display?: RecipeDisplay;
  profile?: KitchenProfile | null;
  known?: boolean;
  servings?: number;
  opensAt?: number;
  justSaved?: boolean;
  actions?: Partial<RecipeActions> | null;
  revealing?: boolean;
};

function show({ display = displayOf(recipe), profile = EMPTY_KITCHEN_PROFILE, known = true, servings, opensAt = 4, justSaved = false, actions = {}, revealing = false }: Options = {}) {
  const choices: ReadingChoices = { servings: servings ?? opensAt, onServingsChange: vi.fn(), system: "original", onSystemChange: vi.fn() };
  const value = actions ? fakeActions(display, actions) : null;
  const view = render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <RecipeActionsContext.Provider value={value}>
          <SnapRevealProvider value={revealing}>
            <MadeYours display={display} choices={choices} profile={profile} known={known} opensAt={opensAt} justSaved={justSaved} />
          </SnapRevealProvider>
        </RecipeActionsContext.Provider>
      </TooltipProvider>
    </I18nextProvider>,
  );
  return { ...view, choices, actions: value };
}

const dairyFree: KitchenProfile = { ...EMPTY_KITCHEN_PROFILE, diets: ["dairy_free"] };
const kitchenAdaptation = { adaptation: { kind: "kitchen", summary: "Swapped the cream." }, canRevert: true } as const;

beforeEach(() => {
  window.localStorage.clear();
  home.names = [];
  home.failed = false;
});

describe("the Made yours strip", () => {
  it("says what fits the recipe to this cook, and opens the sheet to change it", () => {
    home.names = ["garlic", "penne"];
    const { choices } = show({ profile: { ...EMPTY_KITCHEN_PROFILE, defaultServings: 2, tweaks: [{ kind: "less", food: "garlic" }] }, opensAt: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Made yours For 2\u00A0· in cups and spoons\u00A0· less garlic\u00A0· you have 2 of 3" }));

    const sheet = within(screen.getByRole("dialog", { name: "Made yours" }));
    expect(sheet.getByText("The recipe itself is for 4.")).toBeDefined();
    fireEvent.click(sheet.getByRole("button", { name: "Use 4" }));
    expect(choices.onServingsChange).toHaveBeenCalledWith(4);
    fireEvent.click(sheet.getByRole("radio", { name: /Grams/i }));
    expect(choices.onSystemChange).toHaveBeenCalledWith("metric");
    expect(sheet.getByText("You have 2 of 3 ingredients.")).toBeDefined();
    expect(sheet.getByText("Still needed: Heavy cream")).toBeDefined();
    expect(sheet.getByRole("heading", { name: "What you always change" })).toBeDefined();
    expect(sheet.queryByRole("heading", { name: "What changed" })).toBeNull();
    expect(sheet.getByRole("link", { name: "Change how I cook" }).getAttribute("href")).toBe("/settings/recipe");
  });

  it("isn't there for a treat for a pet, whatever the cook eats (PIN-243)", () => {
    const { container } = show({ display: displayOf({ ...recipe, treat_for: ["dog"] }), profile: { ...dairyFree, defaultServings: 2 }, opensAt: 2 });
    expect(container.textContent).toBe("");
  });

  it("a pet alone counts as nothing said about how they cook: the same invitation (PIN-241)", () => {
    const empty = show({});
    const invitation = empty.container.textContent;
    expect(invitation).not.toBe("");
    empty.unmount();
    expect(show({ profile: { ...EMPTY_KITCHEN_PROFILE, pets: ["dog"] } }).container.textContent).toBe(invitation);
  });

  it("stays put while the servings stepper is used", () => {
    const forTwo = { ...EMPTY_KITCHEN_PROFILE, defaultServings: 2 };
    // Passing the recipe's own count doesn't take it away.
    const first = show({ profile: forTwo, opensAt: 2, servings: 4 });
    expect(screen.getByRole("button", { name: "Made yours For 4\u00A0· in cups and spoons" })).toBeDefined();
    first.unmount();
    // A count picked by hand doesn't bring it in.
    show({ profile: { ...EMPTY_KITCHEN_PROFILE, dislikes: ["olives"] }, servings: 6 });
    expect(screen.queryByTestId("made-yours")).toBeNull();
  });

  it("keeps the way back and the label reminder on an adapted recipe, and counts its swaps", () => {
    const { actions } = show({
      display: displayOf(adaptedRecipe),
      profile: { ...dairyFree, allergies: ["peanuts"] },
      actions: kitchenAdaptation,
    });
    expect(screen.getByRole("button", { name: /^Made yours Coconut milk instead of heavy cream/ })).toBeDefined();
    expect(screen.getByText(i18n.t("avoid.checkLabels"))).toBeDefined();
    // Adapted some other day: nothing plays.
    expect(screen.queryByTestId("swap-moment")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revert to original" }));
    expect(actions?.revert).toHaveBeenCalledOnce();
  });

  it("keeps the way back when the profile can't be read, or the recipe shows in a translation", () => {
    const failed = show({ display: displayOf(adaptedRecipe), known: false, actions: kitchenAdaptation });
    expect(screen.getByRole("button", { name: "Revert to original" })).toBeDefined();
    failed.unmount();
    show({ display: displayOf(adaptedRecipe, { translated: true, contentLanguage: "he" }), profile: dairyFree, actions: kitchenAdaptation });
    expect(screen.getByRole("button", { name: /^Made yours Adapted to your kitchen/ })).toBeDefined();
  });

  it("plays the swaps after a Snap once the reveal is over, one spoken sentence each", () => {
    const options = { display: displayOf(adaptedRecipe), profile: dairyFree, justSaved: true, actions: kitchenAdaptation };
    const during = show({ ...options, revealing: true });
    expect(screen.getByTestId("swap-moment").getAttribute("data-swaps")).toBe("waiting");
    during.unmount();
    show(options);
    const moment = screen.getByTestId("swap-moment");
    expect(moment.getAttribute("data-swaps")).toBe("playing");
    expect(moment.querySelector("li > .sr-only")?.textContent).toBe("Heavy cream becomes coconut milk. Because you chose dairy-free");
  });

  it("plays them after Make it mine too, and the sheet lists them with the summary", () => {
    show({ display: displayOf(adaptedRecipe), profile: dairyFree, actions: { ...kitchenAdaptation, madeMine: true } });
    expect(screen.getByTestId("swap-moment").getAttribute("data-swaps")).toBe("playing");
    fireEvent.click(screen.getByRole("button", { name: /^Made yours/ }));
    const sheet = within(screen.getByRole("dialog", { name: "Made yours" }));
    expect(sheet.getByText("Swapped the cream.")).toBeDefined();
    expect(sheet.getByTestId("swap-moment").getAttribute("data-swaps")).toBe("still");
  });

  it("offers to make a recipe theirs when a diet calls for it", () => {
    const { actions, unmount } = show({ profile: dairyFree, justSaved: true });
    fireEvent.click(screen.getByRole("button", { name: "Make it mine" }));
    expect(actions?.open).toHaveBeenCalledWith({ kind: "mine" });
    unmount();
    // Not on a Hub recipe, a remix, or when the cook's answers couldn't be read.
    const hub = show({ profile: dairyFree, justSaved: true, actions: null });
    expect(screen.queryByRole("button", { name: "Make it mine" })).toBeNull();
    hub.unmount();
    const remix = show({ profile: dairyFree, justSaved: true, actions: { adaptation: { kind: "remix", variant: "vegan", summary: "Tofu." } } });
    expect(screen.queryByRole("button", { name: "Make it mine" })).toBeNull();
    remix.unmount();
    show({ profile: dairyFree, known: false, justSaved: true });
    expect(screen.queryByRole("button", { name: "Make it mine" })).toBeNull();
  });

  it("says it is being made theirs after a save from the Hub, without offering the same thing", () => {
    const misses = { ...recipe, diets: ["vegetarian"] } as Recipe;
    const checking = show({ display: displayOf(misses), profile: dairyFree, actions: { fitting: "checking" } });
    expect(screen.queryByRole("button", { name: "Make it mine" })).toBeNull();
    expect(screen.queryByText("Making it yours…")).toBeNull();
    checking.unmount();
    const working = show({ display: displayOf(misses), profile: dairyFree, actions: { fitting: "working" } });
    expect(screen.getByRole("status").textContent).toContain("Making it yours…");
    expect(screen.getByRole("status").textContent).toContain("already in your Library");
    expect(screen.queryByRole("button", { name: "Make it mine" })).toBeNull();
    working.unmount();
    // It didn't work: as posted, with the offer.
    show({ display: displayOf(misses), profile: dairyFree, actions: { fitting: null } });
    expect(screen.getByRole("button", { name: "Make it mine" })).toBeTruthy();
  });

  it("invites a cook it knows nothing about, until they put it away", () => {
    const first = show();
    expect(screen.getByRole("link", { name: "Set it up" }).getAttribute("href")).toBe("/settings/recipe");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("made-yours")).toBeNull();
    first.unmount();
    show();
    expect(screen.queryByTestId("made-yours")).toBeNull();
  });

  it("doesn't invite before it knows what's at home, or where the recipe isn't saved, and says nothing to a guest", () => {
    home.names = null;
    const waiting = show();
    expect(screen.queryByTestId("made-yours")).toBeNull();
    waiting.unmount();
    home.names = [];
    const hub = show({ actions: null });
    expect(screen.queryByTestId("made-yours")).toBeNull();
    hub.unmount();
    show({ profile: null, known: false, actions: null, servings: 8 });
    expect(screen.queryByTestId("made-yours")).toBeNull();
  });
});
