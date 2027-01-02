import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemePacks } from "@shared/constants/themes";
import { forgetMissingCopies } from "@shared/lib/coverSizes";
import type { Recipe } from "@shared/types/recipe";

import { RecipeCard, SHADE } from "@/components/recipes/RecipeCard";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const recipe: Recipe = {
  id: "r1",
  title: "Lemon Pasta",
  ingredients: [],
  instructions: [],
  servings: 2,
  estimated_time_minutes: 25,
  effort_level: "Easy",
  cost_estimate: "$",
  is_favorite: false,
} as unknown as Recipe;

const wrap = (ui: React.ReactNode) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);

describe("RecipeCard", () => {
  it("is one link to the recipe, with its time and nothing else about it", () => {
    wrap(<RecipeCard recipe={recipe} />);
    expect(screen.getByRole("link", { name: "Lemon Pasta" }).getAttribute("href")).toBe("/recipe/r1");
    expect(screen.getByText("25 min")).toBeDefined();
    expect(screen.queryByText(/Easy|Budget/)).toBeNull();
  });

  it("the heart says what it will do, reports its state, and toggles", () => {
    const toggle = vi.fn();
    const { rerender } = wrap(<RecipeCard recipe={recipe} onToggleFavorite={toggle} />);
    const add = screen.getByRole("button", { name: "Add Lemon Pasta to favorites" });
    expect(add.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(add);
    expect(toggle).toHaveBeenCalledWith(recipe);

    rerender(
      <I18nextProvider i18n={i18n}>
        <RecipeCard recipe={{ ...recipe, is_favorite: true }} onToggleFavorite={toggle} />
      </I18nextProvider>,
    );
    expect(screen.getByRole("button", { name: "Remove Lemon Pasta from favorites" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("can lead somewhere other than the saved recipe, e.g. a Hub recipe", () => {
    wrap(<RecipeCard recipe={recipe} href="/hub/c1" />);
    expect(screen.getByRole("link", { name: "Lemon Pasta" }).getAttribute("href")).toBe("/hub/c1");
  });

  it("in the Hub, saves the recipe, then opens the saved one", () => {
    const onSave = vi.fn();
    const { rerender } = wrap(<RecipeCard recipe={recipe} save={{ saved: false, onSave }} />);
    fireEvent.click(screen.getByRole("button", { name: "Save Lemon Pasta to your Library" }));
    expect(onSave).toHaveBeenCalled();
    rerender(
      <I18nextProvider i18n={i18n}>
        <RecipeCard recipe={recipe} variant="list" save={{ saved: true, recipeId: "mine" }} />
      </I18nextProvider>,
    );
    expect(screen.getByRole("link", { name: "Lemon Pasta is in your Library. Open it" }).getAttribute("href")).toBe("/recipe/mine");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("marks a picture Pinch drew, in the grid and in the list, and never a photo", () => {
    const withTooltips = (ui: React.ReactNode) => wrap(<TooltipProvider>{ui}</TooltipProvider>);
    const drawn = { ...recipe, image_url: "https://example.com/ai/pasta.jpg", image_generated: true };
    const { unmount } = withTooltips(<RecipeCard recipe={drawn} />);
    expect(screen.getByRole("img", { name: "AI image" })).toBeDefined();
    unmount();
    const list = withTooltips(<RecipeCard recipe={drawn} variant="list" />);
    expect(screen.getByRole("img", { name: "AI image" })).toBeDefined();
    list.unmount();
    withTooltips(<RecipeCard recipe={{ ...recipe, image_url: "https://example.com/pasta.jpg" }} />);
    expect(screen.queryByTestId("ai-image-mark")).toBeNull();
  });

  it("marks a saved recipe that became the cook's own version, and never a Hub card", () => {
    const mine = { ...recipe, own_version: true };
    const { unmount } = wrap(<RecipeCard recipe={mine} />);
    expect(screen.getByText("Your version")).toBeDefined();
    unmount();
    const list = wrap(<RecipeCard recipe={{ ...recipe, kitchen_adapted_summary: "Used oil." }} variant="list" />);
    expect(screen.getByText("Your version")).toBeDefined();
    list.unmount();
    const hub = wrap(<RecipeCard recipe={mine} save={{ saved: true, recipeId: "mine" }} />);
    expect(screen.queryByTestId("own-version")).toBeNull();
    hub.unmount();
    wrap(<RecipeCard recipe={{ ...recipe, own_version: false }} />);
    expect(screen.queryByTestId("own-version")).toBeNull();
  });

  it("a treat says which pet it is for, in the Hub and in the Library (PIN-243)", () => {
    const { rerender } = wrap(<RecipeCard recipe={{ ...recipe, treat_for: ["dog"] }} save={{ saved: false, onSave: vi.fn() } as never} />);
    expect(screen.getByTestId("pet-treat").textContent).toBe("For dogs");
    rerender(
      <I18nextProvider i18n={i18n}>
        <RecipeCard recipe={{ ...recipe, treat_for: ["dog", "cat"], own_version: true }} variant="list" />
      </I18nextProvider>,
    );
    expect(screen.getByTestId("pet-treat").textContent).toBe("For dogs and cats");
    expect(screen.queryByTestId("own-version")).toBeNull();
  });

  it("shows the translated title when there is one, and no buttons when nothing can be done", () => {
    wrap(<RecipeCard recipe={{ ...recipe, display_title: "Pasta al limone" }} />);
    expect(screen.getByRole("link", { name: "Pasta al limone" })).toBeDefined();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("the photo (PIN-258)", () => {
  const PHOTO = "https://p.supabase.co/storage/v1/object/public/recipe-thumbnails/web/abc.jpg";
  const pictured = { ...recipe, image_url: PHOTO };
  const photos = (container: HTMLElement) => [...container.querySelectorAll("img")].map((img) => img.getAttribute("src"));
  afterEach(forgetMissingCopies);

  it("is a copy the size of the card, or of the row", () => {
    const { container, unmount } = wrap(<RecipeCard recipe={pictured} />);
    expect(photos(container)).toEqual([`${PHOTO}.card.jpg`]);
    // The blurred shade comes from the same file, so it costs no second download.
    fireEvent.load(container.querySelector("img")!);
    expect(photos(container)).toEqual([`${PHOTO}.card.jpg`, `${PHOTO}.card.jpg`]);
    unmount();
    expect(photos(wrap(<RecipeCard recipe={pictured} variant="list" />).container)).toEqual([`${PHOTO}.row.jpg`]);
  });

  it("is the full one where there is no copy, asked for once, and the cookie when that fails too", () => {
    const { container, unmount } = wrap(<RecipeCard recipe={pictured} />);
    fireEvent.error(container.querySelector("img")!);
    expect(photos(container)).toEqual([PHOTO]);
    unmount();
    const again = wrap(<RecipeCard recipe={pictured} />).container;
    expect(photos(again)).toEqual([PHOTO]);
    fireEvent.error(again.querySelector("img")!);
    expect(photos(again)).toEqual([]);
  });

  it("loads first on the first cards, and when it comes near the screen on the others", () => {
    const { container, unmount } = wrap(<RecipeCard recipe={pictured} priority />);
    expect(container.querySelector("img")!.getAttribute("loading")).toBe("eager");
    expect(container.querySelector("img")!.getAttribute("fetchpriority")).toBe("high");
    unmount();
    expect(wrap(<RecipeCard recipe={pictured} />).container.querySelector("img")!.getAttribute("loading")).toBe("lazy");
  });
});

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (over: number[], under: number[], alpha: number) => over.map((v, i) => v * alpha + under[i] * (1 - alpha));

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (words: number[], under: number[]) => {
  const [dark, light] = [luminance(words), luminance(under)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};

describe("a card without a photo (PIN-262)", () => {
  const colours = () => screen.getByRole("article").className;

  it("is in the theme's own colours, and so is one whose photo can't be loaded", () => {
    const { unmount } = wrap(<RecipeCard recipe={recipe} />);
    const plain = colours();
    expect(plain).toContain("[--c-scrim:var(--c-primary-soft)]");
    expect(plain).toContain("[--c-on-scrim:var(--c-text)]");
    unmount();

    const { container } = wrap(<RecipeCard recipe={{ ...recipe, image_url: "https://example.com/gone.jpg" }} />);
    expect(colours()).not.toContain("--c-primary-soft");
    fireEvent.error(container.querySelector("img")!);
    expect(colours()).toBe(plain);
    expect(container.querySelector("img")).toBeNull();
  });

  it.each(Object.values(ThemePacks).flatMap((pack) => (["light", "dark"] as const).map((mode) => [`${pack.id} ${mode}`, pack[mode]] as const)))(
    "%s: the words, the cookie and the marks read at AA",
    (_id, colors) => {
      const soft = channels(colors.primarySoft);
      for (const words of [colors.text, colors.textSecondary, colors.primaryText]) expect(contrast(channels(words), soft)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(channels(colors.text), channels(colors.surface))).toBeGreaterThanOrEqual(4.5);
    },
  );
});

// A white photo is the worst one for pale words.
describe("words on the card", () => {
  it.each(Object.values(ThemePacks).map((pack) => [pack.id, pack.dark] as const))("%s reads at AA on any photo", (_id, dark) => {
    const white = [255, 255, 255];
    const shade = mix(channels(dark.background), white, SHADE.tint);
    expect(contrast(channels(dark.text), mix(shade, white, SHADE.underWords))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(channels(dark.textSecondary), shade)).toBeGreaterThanOrEqual(4.5);
  });
});
