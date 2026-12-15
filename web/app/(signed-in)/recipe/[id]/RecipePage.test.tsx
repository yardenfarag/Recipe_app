import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/lib/i18n";

import RecipePage from "./page";

let search = "";
const recipeView = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/lib/recipe/useRecipe", () => ({
  useRecipe: () => ({ status: "ready", display: { title: "Soup", recipe: { id: "r1" } }, toggleFavorite: vi.fn() }),
}));
vi.mock("@/lib/library/recipeChanges", () => ({ recipeChanges: {} }));
vi.mock("@/components/recipe/actions/RecipeActionsProvider", () => ({
  RecipeActionsProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/recipe/AutoSavedNotice", () => ({ AutoSavedNotice: () => null }));
vi.mock("@/components/recipe/RecipeView", () => ({
  RecipeView: (props: object) => {
    recipeView(props);
    return null;
  },
}));

const show = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <RecipePage />
    </I18nextProvider>,
  );

beforeEach(() => recipeView.mockReset());

describe("a recipe saved from a friend's link (?fromShare=1)", () => {
  it("offers “Make it mine” at once, without the Snap reveal", () => {
    search = "fromShare=1";
    const { container } = show();
    expect(recipeView).toHaveBeenLastCalledWith(expect.objectContaining({ justSaved: true }));
    expect(container.querySelector("[data-snap-reveal]")).toBeNull();
  });

  it("is not assumed on any other visit", () => {
    search = "";
    show();
    expect(recipeView).toHaveBeenLastCalledWith(expect.objectContaining({ justSaved: false }));
  });
});
