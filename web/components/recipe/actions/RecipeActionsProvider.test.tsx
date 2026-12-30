import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";
import type { Recipe } from "@shared/types/recipe";

import { useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { RecipeActionsProvider } from "@/components/recipe/actions/RecipeActionsProvider";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";
import type { ReadyRecipe } from "@/lib/recipe/useRecipe";
import { forgetLeftUntranslated, markLeftUntranslated } from "@/lib/snap/leftUntranslated";

const calls = vi.hoisted(() => ({ shareRecipeLink: vi.fn(), getShareVersion: vi.fn(), hold: vi.fn(), setRecipeCooked: vi.fn(), transformRecipe: vi.fn(), saveRecipeContent: vi.fn(), translateRecipeTo: vi.fn() }));
let profile: KitchenProfile = EMPTY_KITCHEN_PROFILE;
vi.mock("@/lib/hub/useHubFit", () => ({ useHoldHubFit: calls.hold, useHubFitted: () => ({ fits: null, fitting: null, fitted: false }) }));
vi.mock("@/lib/recipe/actions/share", () => ({ shareRecipeLink: calls.shareRecipeLink }));
vi.mock("@/lib/recipe/actions/translate", async (original) => ({ ...(await original<object>()), translateRecipeTo: calls.translateRecipeTo }));
vi.mock("@shared/lib/supabase/recipeShare", () => ({ getShareVersion: calls.getShareVersion }));
vi.mock("@shared/lib/supabase/transformRecipe", async (original) => ({ ...(await original<object>()), transformRecipe: calls.transformRecipe }));
vi.mock("@/lib/recipe/actions/saveContent", () => ({ saveRecipeContent: calls.saveRecipeContent }));
vi.mock("@shared/lib/supabase/client", () => ({ supabase: {} }));
vi.mock("@shared/lib/supabase/recipes", async (original) => ({ ...(await original<object>()), setRecipeCooked: calls.setRecipeCooked }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", user_metadata: {} } }) }));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en" }) }));
vi.mock("@/lib/library/useCollections", () => ({ useCollections: () => ({ collections: [] }) }));
vi.mock("@/lib/recipe/useKitchenProfile", () => ({ useKitchenProfile: () => ({ profile, known: true }) }));
vi.mock("@/lib/settings/ownedAppliances", () => ({ useOwnedAppliances: () => ({ kitchen: null }) }));
vi.mock("@/lib/editor/useRecipeRecalc", () => ({ useRecipeRecalc: () => [] }));
vi.mock("@/components/recipe/remix/useRemixDoneNotice", () => ({ useRemixDoneNotice: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

function ShareButton() {
  return <button onClick={useRecipeActions()?.share}>share it</button>;
}

function NoteButton() {
  const actions = useRecipeActions();
  return <button onClick={() => actions?.open({ kind: "note" })}>write a note</button>;
}

function RemixButton() {
  const actions = useRecipeActions();
  return <button onClick={() => actions?.open({ kind: "remix" })}>remix it</button>;
}

function draw(patch: Partial<Recipe>) {
  const recipe = { id: "r1", title: "Pasta", servings: 2, source_language: "en", extraction_status: "full", ingredients: [], instructions: [], ...patch } as unknown as Recipe;
  const state = {
    display: { recipe, title: "Pasta", ingredients: recipe.ingredients, instructions: recipe.instructions, contentLanguage: "en", translated: false, direction: "ltr", unitLanguage: "en" },
    replaceRecipe: vi.fn(),
    setView: vi.fn(),
    view: { kind: "auto" },
  } as unknown as ReadyRecipe;
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <RecipeActionsProvider state={state}>
          <ShareButton />
          <NoteButton />
          <RemixButton />
        </RecipeActionsProvider>
      </TooltipProvider>
    </I18nextProvider>,
  );
}

function show(patch: Partial<Recipe>) {
  draw(patch);
  fireEvent.click(screen.getByRole("button", { name: "share it" }));
}

beforeEach(() => {
  window.localStorage.clear();
  profile = EMPTY_KITCHEN_PROFILE;
  calls.shareRecipeLink.mockReset().mockResolvedValue("shared");
  calls.getShareVersion.mockReset().mockResolvedValue({ status: "ok", version: { swaps: [{ from: "Cream", to: null }], choice: null } });
});

describe("a recipe in another language than the app's, when it opens", () => {
  const hebrew = {
    title: "מרק עדשים",
    source_language: "he",
    ingredients: [{ name: "עדשים כתומות", quantity: 1, unit: "כוס" }],
    instructions: [{ step: 1, text: "מבשלים את העדשים עד שהן רכות." }],
  } as Partial<Recipe>;

  beforeEach(() => {
    forgetLeftUntranslated();
    // Still translating.
    calls.translateRecipeTo.mockReset().mockReturnValue(new Promise(() => undefined));
  });

  it("waits for its translation instead of showing it and then changing it", async () => {
    draw(hebrew);
    expect(screen.queryByRole("button", { name: "share it" })).toBeNull();
    await waitFor(() => expect(calls.translateRecipeTo).toHaveBeenCalledTimes(1));
  });

  it("opens at once, as it is, when the Snap that brought it already tried and said so (PIN-252)", async () => {
    markLeftUntranslated("r1", "en");
    draw(hebrew);
    expect(screen.getByRole("button", { name: "share it" })).toBeTruthy();
    await new Promise((done) => setTimeout(done, 20));
    expect(calls.translateRecipeTo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "share it" })).toBeTruthy();
  });
});

describe("Share (PIN-238)", () => {
  it("is one click for a recipe that wasn't changed: no dialog, no extra request", async () => {
    show({});
    await waitFor(() => expect(calls.shareRecipeLink).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }), "Pasta"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.getShareVersion).not.toHaveBeenCalled();
  });

  it("first shows what the link says about the cook's own version, then closes", async () => {
    show({ own_version: true });
    expect(screen.getByRole("dialog", { name: "Share your version" })).toBeDefined();
    expect(calls.shareRecipeLink).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.shareRecipeLink).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }), "Pasta", { swaps: true, name: null });
  });

  it("stays open when the share sheet was put away, and when there is no link", async () => {
    calls.shareRecipeLink.mockResolvedValueOnce("dismissed").mockResolvedValueOnce("failed");
    show({ own_version: true });
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    await waitFor(() => expect(calls.shareRecipeLink).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t share");
  });

  it("shares at once when the server has nothing to show", async () => {
    calls.getShareVersion.mockResolvedValue({ status: "ok", version: null });
    show({ own_version: true });
    await waitFor(() => expect(calls.shareRecipeLink).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }), "Pasta"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("A recipe still being fitted after a save from the Hub (PIN-233)", () => {
  it("stays as it is while the note's question is open (PIN-237)", async () => {
    calls.setRecipeCooked.mockResolvedValue({ last_cooked_at: "2026-12-15T10:00:00Z", cook_count: 1, cook_note: "Less garlic" });
    draw({
      last_cooked_at: "2026-12-15T10:00:00Z",
      ingredients: [{ name: "Garlic", quantity: 3, unit: "clove" }],
      instructions: [{ step: 1, text: "Fry the garlic." }],
    });
    expect(calls.hold).toHaveBeenLastCalledWith("r1", false);
    fireEvent.click(screen.getByRole("button", { name: "write a note" }));
    const note = await screen.findByRole("textbox");
    fireEvent.change(note, { target: { value: "Less garlic" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByTestId("note-changes")).toBeDefined();
    expect(calls.hold).toHaveBeenLastCalledWith("r1", true);
    fireEvent.click(screen.getByRole("button", { name: "Leave it as it is" }));
    await waitFor(() => expect(calls.hold).toHaveBeenLastCalledWith("r1", false));
  });
});

describe("The offer of a warning after a remix for a pet (PIN-241)", () => {
  const ask = i18n.t("pets.offerTitle.dog");

  /** Opens the remixes, takes the first version of this one and waits for the sheet to close. */
  async function remix(variant: string) {
    const result = { servings: 2, summary: "No onion.", ingredients: [], instructions: [] };
    calls.transformRecipe.mockReset().mockResolvedValue({ status: "ok", recipe: result });
    calls.saveRecipeContent.mockReset().mockImplementation(async (recipe: Recipe) => ({ saved: recipe, textChanged: true }));
    draw({ instructions: [{ step: 1, text: "Fry the onion." }] });
    fireEvent.click(screen.getByRole("button", { name: "remix it" }));
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${i18n.t(`recipe.variants.${variant}.label`)}`) }));
    fireEvent.click(await screen.findByRole("button", { name: /^(Use this one|.*No onion\\.)/ }));
    const use = screen.queryByRole("button", { name: "Use this one" });
    if (use && calls.saveRecipeContent.mock.calls.length === 0) fireEvent.click(use);
    await waitFor(() => expect(calls.saveRecipeContent).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Use this one" })).toBeNull());
  }

  it("comes once the dish is saved, and not again after a no", async () => {
    await remix("dog_friendly");
    expect(await screen.findByRole("heading", { name: ask })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("pets.offerNo") }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: ask })).toBeNull());
    cleanup();

    await remix("dog_friendly");
    expect(screen.queryByRole("heading", { name: ask })).toBeNull();
  });

  it("doesn't come for a pet already in the profile, or after another remix", async () => {
    profile = { ...EMPTY_KITCHEN_PROFILE, pets: ["dog"] };
    await remix("dog_friendly");
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    profile = EMPTY_KITCHEN_PROFILE;
    await remix("vegan");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
