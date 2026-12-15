import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE } from "@shared/lib/kitchenProfile";
import type { Recipe } from "@shared/types/recipe";

import { useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { RecipeActionsProvider } from "@/components/recipe/actions/RecipeActionsProvider";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";
import type { ReadyRecipe } from "@/lib/recipe/useRecipe";

const calls = vi.hoisted(() => ({ shareRecipeLink: vi.fn(), getShareVersion: vi.fn() }));
vi.mock("@/lib/recipe/actions/share", () => ({ shareRecipeLink: calls.shareRecipeLink }));
vi.mock("@shared/lib/supabase/recipeShare", () => ({ getShareVersion: calls.getShareVersion }));
vi.mock("@shared/lib/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", user_metadata: {} } }) }));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en" }) }));
vi.mock("@/lib/library/useCollections", () => ({ useCollections: () => ({ collections: [] }) }));
vi.mock("@/lib/recipe/useKitchenProfile", () => ({ useKitchenProfile: () => ({ profile: EMPTY_KITCHEN_PROFILE, known: true }) }));
vi.mock("@/lib/settings/ownedAppliances", () => ({ useOwnedAppliances: () => ({ kitchen: null }) }));
vi.mock("@/lib/editor/useRecipeRecalc", () => ({ useRecipeRecalc: () => [] }));
vi.mock("@/components/recipe/remix/useRemixDoneNotice", () => ({ useRemixDoneNotice: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

function ShareButton() {
  return <button onClick={useRecipeActions()?.share}>share it</button>;
}

function show(patch: Partial<Recipe>) {
  const recipe = { id: "r1", title: "Pasta", servings: 2, source_language: "en", extraction_status: "full", ingredients: [], instructions: [], ...patch } as unknown as Recipe;
  const state = {
    display: { recipe, title: "Pasta", ingredients: [], instructions: [], contentLanguage: "en", translated: false, direction: "ltr", unitLanguage: "en" },
    replaceRecipe: vi.fn(),
    setView: vi.fn(),
    view: { kind: "auto" },
  } as unknown as ReadyRecipe;
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <RecipeActionsProvider state={state}>
          <ShareButton />
        </RecipeActionsProvider>
      </TooltipProvider>
    </I18nextProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "share it" }));
}

beforeEach(() => {
  calls.shareRecipeLink.mockReset().mockResolvedValue("shared");
  calls.getShareVersion.mockReset().mockResolvedValue({ status: "ok", version: { swaps: [{ from: "Cream", to: null }], choice: null } });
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
