import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { AvoidMatches } from "@shared/lib/avoidList";
import { petWarningLineText, type PetWarning } from "@shared/lib/pets";
import type { Recipe } from "@shared/types/recipe";

import { fakeActions } from "@/components/recipe/actions/fakeActions";
import { RecipeActionsContext, type RecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { addRecipeActionStrings } from "@/components/recipe/actions/testStrings";
import { RecipeHeader } from "@/components/recipe/RecipeHeader";
import { AllergyWarning, RecipeNotices } from "@/components/recipe/RecipeNotices";
import type { RecipeDisplay } from "@/components/recipe/types";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("@/lib/library/useCollections", () => ({
  useCollections: () => ({
    collections: [
      { id: "c1", name: "Weeknights", recipeIds: ["r1"] },
      { id: "c2", name: "Baking", recipeIds: ["other"] },
    ],
  }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const recipe = {
  id: "r1",
  title: "Lemon Pasta",
  servings: 2,
  calories: 400,
  estimated_time_minutes: 25,
  effort_level: "Easy",
  cost_estimate: "$",
  extraction_status: "full",
  is_favorite: false,
  original_url: "https://example.com/pasta",
  ingredients: [],
  instructions: [],
} as unknown as Recipe;

const displayOf = (patch: Partial<Recipe> = {}, extra: Partial<RecipeDisplay> = {}): RecipeDisplay => ({
  recipe: { ...recipe, ...patch },
  title: patch.title ?? recipe.title,
  ingredients: [],
  instructions: [],
  contentLanguage: "en",
  translated: false,
  direction: "ltr",
  unitLanguage: "en",
  ...extra,
});

const wrap = (ui: React.ReactNode) =>
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>{ui}</TooltipProvider>
    </I18nextProvider>,
  );

describe("RecipeHeader", () => {
  it("says which pet a treat is for, without calories or macros (PIN-243)", () => {
    const nutrition = { protein_g: 60, carbs_g: 80, fat_g: 36 };
    wrap(<RecipeHeader display={displayOf({ treat_for: ["dog", "cat"], nutrition })} servings={2} />);
    expect(screen.getByText("For dogs and cats")).toBeDefined();
    expect(screen.queryByRole("group", { name: "Per serving" })).toBeNull();
    expect(screen.queryByText(/cal\/serving/)).toBeNull();
    expect(screen.getByText("25 min")).toBeDefined();
  });

  it("has the title as the one heading, the facts, its collection and the original post", () => {
    wrap(<RecipeHeader display={displayOf()} servings={2} onToggleFavorite={vi.fn()} />);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Lemon Pasta"]);
    expect(screen.getByText("~200 cal/serving")).toBeDefined();
    expect(screen.getByText("25 min")).toBeDefined();
    expect(screen.getByRole("link", { name: "Open collection Weeknights" }).getAttribute("href")).toBe("/?collection=c1");
    expect(screen.queryByText("Baking")).toBeNull();
    const original = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "https://example.com/pasta");
    expect(original?.getAttribute("target")).toBe("_blank");
    expect(original?.getAttribute("rel")).toContain("noopener");
  });

  it("shows calories, protein, carbs and fat per serving in their own tile, whatever the servings chosen (PIN-80)", () => {
    const nutrition = { protein_g: 60, carbs_g: 80, fat_g: 36 };
    wrap(<RecipeHeader display={displayOf({ nutrition })} servings={6} />);
    const tile = within(screen.getByRole("group", { name: "Per serving" }));
    expect(tile.getAllByRole("listitem").map((item) => item.querySelector(".sr-only")?.textContent)).toEqual([
      "Calories: 200",
      "Protein: 30 g",
      "Carbs: 40 g",
      "Fat: 18 g",
    ]);
    // A meter of each macro's share of the calories (4/4/9 a gram): 120, 160 and 162 of 442.
    expect(tile.getAllByTestId("macro-meter").map((meter) => (meter.firstElementChild as HTMLElement).style.width)).toEqual(["27%", "36%", "37%"]);
    // The calories are in the tile now, not a fact of their own as well.
    expect(screen.queryByText("~200 cal/serving")).toBeNull();
  });

  it("shows no macros without them, or next to calories the cook set by hand", () => {
    const { unmount } = wrap(<RecipeHeader display={displayOf()} servings={2} />);
    expect(screen.queryByTestId("recipe-nutrition")).toBeNull();
    unmount();
    const nutrition = { protein_g: 60, carbs_g: 80, fat_g: 36 };
    wrap(<RecipeHeader display={displayOf({ nutrition, locked_fields: ["calories"] })} servings={2} />);
    expect(screen.getByText("~200 cal/serving")).toBeDefined();
    expect(screen.queryByTestId("recipe-nutrition")).toBeNull();
  });

  it("the heart says what it will do and reports its state", () => {
    const toggle = vi.fn();
    wrap(<RecipeHeader display={displayOf({ is_favorite: true })} servings={2} onToggleFavorite={toggle} />);
    const heart = screen.getByRole("button", { name: "Remove Lemon Pasta from favorites" });
    expect(heart.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(heart);
    expect(toggle).toHaveBeenCalledOnce();
  });
});

describe("allergies that couldn't be read (PIN-266)", () => {
  it("says the recipe wasn't checked, before the facts, and checks again", async () => {
    let answer: (read: boolean) => void = () => undefined;
    const again = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    wrap(<RecipeHeader display={displayOf()} servings={2} onCheckAgain={again} />);
    const notice = screen.getByTestId("allergy-unchecked");
    expect(notice.textContent).toContain("Couldn’t check this recipe for your allergies");
    expect(notice.closest("[aria-live=polite]")?.previousElementSibling?.tagName).toBe("H1");
    const button = within(notice).getByRole("button", { name: "Try again" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(again).toHaveBeenCalledOnce();
    await act(async () => answer(false));
    expect(screen.getByTestId("allergy-unchecked")).toBeDefined();
  });

  it("says nothing when they were read", () => {
    wrap(<RecipeHeader display={displayOf()} servings={2} />);
    expect(screen.queryByTestId("allergy-unchecked")).toBeNull();
  });
});

describe("the allergy warning in the header (PIN-259)", () => {
  const peanuts: AvoidMatches = { allergies: [{ item: "peanuts", allergen: "peanuts", ingredients: ["peanut butter"] }], dislikes: [], byIngredient: [] };
  const cook = {
    video: { platform: "youtube", label: "YouTube", embedUrl: "https://example.com/embed", pageUrl: "https://example.com", shape: "landscape" } as never,
    playerOpen: false,
    playerId: "player",
    onTogglePlayer: vi.fn(),
    onCookMode: vi.fn(),
    hasStepTimes: false,
  };
  const withPhoto = displayOf({ image_url: "https://example.com/soup.jpg" });

  it("comes right after the title, before every button that starts cooking, the video's too", () => {
    wrap(<RecipeHeader display={withPhoto} servings={2} avoid={peanuts} cook={cook} />);
    const warning = screen.getByTestId("allergy-warning");
    expect(screen.getByRole("heading", { level: 1 }).nextElementSibling?.contains(warning)).toBe(true);
    const buttons = [screen.getByRole("button", { name: /Start cooking/ }), screen.getByRole("button", { name: /Cook along/ })];
    for (const button of buttons) expect(warning.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is said by a screen reader when the cook's answers arrive after the page; the video stays on the photo until then", () => {
    const page = (avoid: AvoidMatches | null) => (
      <I18nextProvider i18n={i18n}>
        <TooltipProvider>
          <RecipeHeader display={withPhoto} servings={2} avoid={avoid} cook={cook} />
        </TooltipProvider>
      </I18nextProvider>
    );
    const { container, rerender } = render(page(null));
    const region = container.querySelector("h1 + [aria-live=polite]")!;
    expect(region.childNodes).toHaveLength(0);
    const photo = container.querySelector("[data-recipe-cover]")!;
    expect(within(photo as HTMLElement).getByRole("button", { name: /Cook along/ })).toBeDefined();

    rerender(page(peanuts));
    // The same element, so the change in it is announced.
    expect(container.querySelector("h1 + [aria-live=polite]")).toBe(region);
    expect(region.contains(screen.getByTestId("allergy-warning"))).toBe(true);
    expect(within(photo as HTMLElement).queryByRole("button", { name: /Cook along/ })).toBeNull();
  });
});

const noMatches: AvoidMatches = { allergies: [], dislikes: [], byIngredient: [] };

describe("RecipeNotices", () => {
  const onion: PetWarning = { lines: [{ pets: ["dog", "cat"], foods: ["onion"] }], ingredients: ["red onion"], checkLabels: ["chicken stock"] };

  it("says what is bad for the cook's pets after their allergies, and that it can miss something (PIN-241)", () => {
    const avoid: AvoidMatches = { allergies: [{ item: "peanuts", allergen: "peanuts", ingredients: ["peanut butter"] }], dislikes: [], byIngredient: [] };
    wrap(
      <>
        <AllergyWarning display={displayOf()} avoid={avoid} />
        <RecipeNotices display={displayOf()} avoid={avoid} pets={onion} />
      </>,
    );
    const warning = screen.getByTestId("pet-warning");
    const lines = Array.from(warning.querySelectorAll("p")).map((line) => line.textContent?.replace(/[\u2068\u2069]/g, ""));
    expect(lines).toEqual([
      petWarningLineText(onion.lines[0], i18n.t),
      i18n.t("pets.foundIn", { ingredients: "red onion" }),
      i18n.t("pets.checkLabels", { ingredients: "chicken stock" }),
      i18n.t("pets.canMiss"),
    ]);
    expect(screen.getByText(i18n.t("avoid.bannerAllergyTitle")).compareDocumentPosition(warning) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Quieter than the allergy: none of its colour.
    expect(warning.outerHTML).not.toContain("danger");
  });

  it("says when nothing was found, and what isn't checked; never next to a warning (PIN-241)", () => {
    const { unmount } = wrap(<RecipeNotices display={displayOf()} avoid={null} petsClear="dog" />);
    expect(Array.from(screen.getByTestId("pet-nothing-found").querySelectorAll("p")).map((line) => line.textContent)).toEqual([
      i18n.t("pets.nothingFound.dog"),
      i18n.t("pets.notChecked"),
    ]);
    unmount();
    wrap(<RecipeNotices display={displayOf()} avoid={null} pets={onion} petsClear="both" />);
    expect(screen.queryByTestId("pet-nothing-found")).toBeNull();
  });

  it("with only a label to check, says just that", () => {
    wrap(<RecipeNotices display={displayOf()} avoid={null} pets={{ lines: [], ingredients: [], checkLabels: ["stock cube"] }} />);
    expect(screen.getByTestId("pet-warning").querySelectorAll("p")).toHaveLength(2);
  });

  it("starts a treat for a pet with how much to give, and the peanut butter when there is some (PIN-243)", () => {
    const peanutButter = [{ name: "peanut butter", quantity: 1, unit: "tbsp" }];
    const first = wrap(<RecipeNotices display={displayOf({ treat_for: ["dog"] }, { ingredients: peanutButter })} avoid={null} />);
    expect(screen.getByTestId("treat-note").textContent).toBe(i18n.t("petTreats.note"));
    expect(screen.getByText(i18n.t("petTreats.peanutButter"))).toBeDefined();
    first.unmount();

    wrap(<RecipeNotices display={displayOf({ treat_for: ["dog"] })} avoid={null} />);
    expect(screen.getByTestId("treat-note")).toBeDefined();
    expect(screen.queryByText(i18n.t("petTreats.peanutButter"))).toBeNull();
  });

  it("shows nothing for a complete recipe with nothing to avoid", () => {
    const { container } = wrap(<RecipeNotices display={displayOf()} avoid={noMatches} />);
    expect(container.textContent).toBe("");
  });

  it("lists allergies in the warning and dislikes in the notices, each once, with the ingredients that matched", () => {
    const avoid: AvoidMatches = {
      allergies: [{ item: "peanuts", allergen: "peanuts", ingredients: ["peanut butter"] }],
      dislikes: [{ item: "cilantro", ingredients: ["fresh cilantro"] }],
      byIngredient: [],
    };
    const { unmount } = wrap(<RecipeNotices display={displayOf()} avoid={avoid} />);
    expect(screen.queryByText(i18n.t("avoid.bannerAllergyTitle"))).toBeNull();
    unmount();
    wrap(
      <>
        <AllergyWarning display={displayOf()} avoid={avoid} />
        <RecipeNotices display={displayOf()} avoid={avoid} />
      </>,
    );
    expect(screen.getByText(i18n.t("avoid.bannerAllergyTitle"))).toBeDefined();
    expect(screen.getByText("peanut butter")).toBeDefined();
    expect(screen.getByText(i18n.t("avoid.bannerDislikeTitle"))).toBeDefined();
    expect(screen.getByText("fresh cilantro")).toBeDefined();
  });

  it("says when an import is partial, adapted or translated", () => {
    wrap(
      <RecipeNotices
        display={displayOf({ extraction_status: "partial", kitchen_adapted_summary: "Swapped butter for oil." }, { translated: true, contentLanguage: "he" })}
        avoid={null}
      />,
    );
    expect(screen.getByText(i18n.t("recipe.partialExtraction"))).toBeDefined();
    expect(screen.getByText("Swapped butter for oil.")).toBeDefined();
    expect(screen.getByText("Showing Hebrew")).toBeDefined();
  });

  it("a Hub card in a saved translation offers its original language, and the way back (PIN-77)", () => {
    const setShowOriginal = vi.fn();
    const translated = wrap(
      <RecipeNotices
        display={displayOf({ source_language: "en" }, { translated: true, contentLanguage: "he" })}
        avoid={null}
        languageToggle={{ showingOriginal: false, setShowOriginal, language: "he" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show original language" }));
    expect(setShowOriginal).toHaveBeenCalledWith(true);
    translated.unmount();

    wrap(
      <RecipeNotices
        display={displayOf({ source_language: "en" })}
        avoid={null}
        languageToggle={{ showingOriginal: true, setShowOriginal, language: "he" }}
      />,
    );
    expect(screen.getByText("This recipe is in English")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Translate to Hebrew" }));
    expect(setShowOriginal).toHaveBeenLastCalledWith(false);
  });

  it("a translated recipe without actions or a toggle has no Show original button", () => {
    wrap(<RecipeNotices display={displayOf({}, { translated: true, contentLanguage: "he" })} avoid={null} />);
    expect(screen.queryByRole("button", { name: "Show original language" })).toBeNull();
  });
});

describe("with recipe actions (a saved recipe's page)", () => {
  beforeAll(() => addRecipeActionStrings());

  const inContext = (ui: React.ReactNode, actions: RecipeActions) =>
    wrap(<RecipeActionsContext.Provider value={actions}>{ui}</RecipeActionsContext.Provider>);

  it("adds Share and a more menu with Edit and Delete, and takes the collections from the page", async () => {
    const display = displayOf();
    const actions = fakeActions(display, { collections: [{ id: "c9", name: "Sundays", recipeIds: ["r1"] }] as RecipeActions["collections"] });
    const onDelete = vi.fn();
    inContext(<RecipeHeader display={display} servings={2} onToggleFavorite={vi.fn()} onDelete={onDelete} />, actions);
    fireEvent.keyDown(screen.getByRole("button", { name: "More options" }), { key: "Enter" });
    expect((await screen.findByRole("menuitem", { name: "Edit recipe" })).getAttribute("href")).toBe("/recipe/edit?id=r1");
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(actions.share).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Open collection Sundays" })).toBeDefined();
    expect(screen.queryByText("Weeknights")).toBeNull();
  });

  it("a treat for a pet can be translated from the more menu, and not planned as a meal (PIN-243)", async () => {
    const display = displayOf({ treat_for: ["dog"] });
    const actions = fakeActions(display);
    inContext(<RecipeHeader display={display} servings={2} onDelete={vi.fn()} />, actions);
    fireEvent.keyDown(screen.getByRole("button", { name: "More options" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Edit recipe" })).toBeDefined();
    expect(screen.queryByRole("menuitem", { name: i18n.t("plan.add.title") })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: i18n.t("recipe.translate") }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "translate" });
  });

  it("has 'I cooked this', and 'Cooked it again' once it has been cooked", () => {
    const display = displayOf();
    const actions = fakeActions(display);
    const { unmount } = inContext(<RecipeHeader display={display} servings={2} />, actions);
    fireEvent.click(screen.getByRole("button", { name: "I cooked this" }));
    expect(actions.markCooked).toHaveBeenCalledOnce();
    unmount();

    const cooked = displayOf({ last_cooked_at: "2026-11-01T00:00:00Z" });
    inContext(<RecipeHeader display={cooked} servings={2} />, fakeActions(cooked));
    expect(screen.getByRole("button", { name: "Cooked it again" })).toBeDefined();
  });

  it("shows where the recipe was saved from, and the cost as a tier, never an amount", () => {
    wrap(<RecipeHeader display={displayOf({ platform: "tiktok", original_url: "https://www.tiktok.com/@lazy.chef/video/1" })} servings={2} />);
    expect(screen.getByText("Saved from TikTok · @lazy.chef")).toBeDefined();
    expect(screen.getByText("Budget")).toBeDefined();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it("offers Add tags, or Edit tags once there are some", () => {
    const actions = fakeActions(displayOf());
    const { unmount } = inContext(<RecipeHeader display={displayOf()} servings={2} />, actions);
    fireEvent.click(screen.getByRole("button", { name: "Add tags" }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "tags" });
    unmount();
    inContext(<RecipeHeader display={displayOf({ tags: ["dinner"] })} servings={2} />, actions);
    expect(screen.getByRole("button", { name: "Edit tags" })).toBeDefined();
  });

  it("shows 'Updating…' for the facts Pinch is recalculating, read out with the field", () => {
    const display = displayOf({ nutrition: { protein_g: 60, carbs_g: 80, fat_g: 36 } });
    inContext(<RecipeHeader display={display} servings={2} />, fakeActions(display, { updatingFields: ["calories", "tags"] }));
    expect(screen.queryByText("~200 cal/serving")).toBeNull();
    expect(screen.queryByTestId("recipe-nutrition")).toBeNull();
    const updating = screen.getAllByTestId("updating-fact");
    expect(updating).toHaveLength(1);
    expect(updating[0].textContent).toBe("Calories: Updating…");
    expect(screen.getByText("25 min")).toBeDefined();
  });

  it("says when the note is in the recipe already, for that note only (PIN-237)", () => {
    const kitchen_original = { title: "Lemon Pasta", servings: 2, ingredients: [], instructions: [], from_note: "Less salt" };
    const cooked = { last_cooked_at: "2026-11-01T10:00:00Z", kitchen_original };
    const { unmount } = inContext(<RecipeHeader display={displayOf({ ...cooked, cook_note: "Less salt" })} servings={2} />, fakeActions(displayOf()));
    expect(screen.getByTestId("cook-history").textContent).toContain("“Less salt”");
    expect(screen.getByTestId("note-in-recipe").textContent).toBe("Already in your recipe");
    unmount();
    inContext(<RecipeHeader display={displayOf({ ...cooked, cook_note: "More lemon" })} servings={2} />, fakeActions(displayOf()));
    expect(screen.queryByTestId("note-in-recipe")).toBeNull();
  });

  it("shows the cook's own history near the title, and opens the note from it", () => {
    const display = displayOf({ last_cooked_at: "2026-11-01T10:00:00Z", cook_count: 4 });
    const actions = fakeActions(display);
    const { unmount } = inContext(<RecipeHeader display={display} servings={2} />, actions);
    const history = screen.getByTestId("cook-history");
    expect(history.textContent).toContain("Cooked 4 times · Last time, Nov 1");
    expect(history.textContent).toContain("Add a note");
    expect(history.querySelector("img")).toBeNull();
    fireEvent.click(history);
    expect(actions.open).toHaveBeenCalledWith({ kind: "note" });
    unmount();

    const noted = displayOf({ last_cooked_at: "2026-11-01T10:00:00Z", cook_note: "Less salt" });
    const photo = { ...fakeActions(noted).cookPhoto, url: "https://example.com/mine.jpg" };
    inContext(<RecipeHeader display={noted} servings={2} />, fakeActions(noted, { cookPhoto: photo }));
    const second = screen.getByTestId("cook-history");
    expect(second.textContent).toContain("“Less salt”");
    expect(second.querySelector("img")?.getAttribute("src")).toBe("https://example.com/mine.jpg");
  });

  it("has no history before the first cook, or on a recipe that isn't the cook's", () => {
    const display = displayOf();
    const { unmount } = inContext(<RecipeHeader display={display} servings={2} />, fakeActions(display));
    expect(screen.queryByTestId("cook-history")).toBeNull();
    unmount();
    wrap(<RecipeHeader display={displayOf({ last_cooked_at: "2026-11-01T10:00:00Z" })} servings={2} />);
    expect(screen.queryByTestId("cook-history")).toBeNull();
  });

  it("holds the picture's place with a loader while Pinch draws one, then marks the drawing as AI", () => {
    const drawing = displayOf();
    const { unmount } = inContext(<RecipeHeader display={drawing} servings={2} />, fakeActions(drawing, { updatingFields: ["image"] }));
    expect(screen.getByTestId("drawing-picture").textContent).toBe("Drawing a picture…");
    expect(screen.getByRole("status")).toBeDefined();
    unmount();

    const drawn = displayOf({ image_url: "https://example.com/ai/soup.jpg", image_generated: true });
    const second = inContext(<RecipeHeader display={drawn} servings={2} />, fakeActions(drawn));
    expect(screen.queryByTestId("drawing-picture")).toBeNull();
    expect(screen.getByRole("img", { name: "AI image" })).toBeDefined();
    second.unmount();

    // A photo is never marked, and nothing waits when no picture is being drawn.
    inContext(<RecipeHeader display={displayOf({ image_url: "https://example.com/soup.jpg" })} servings={2} />, fakeActions(drawing));
    expect(screen.queryByTestId("ai-image-mark")).toBeNull();
    expect(screen.queryByTestId("drawing-picture")).toBeNull();
  });
});

describe("the Made with AI tag (PIN-227)", () => {
  it("shows next to the source tag, and says who labelled the post", () => {
    wrap(<RecipeHeader display={displayOf({ ai_label: "tiktok" })} servings={2} />);
    fireEvent.click(screen.getByRole("button", { name: "Made with AI" }));
    expect(screen.getByRole("dialog", { name: "TikTok labels this post as made with AI" }).textContent).toContain("could turn out differently");
  });

  it("shows nothing when no label was found", () => {
    wrap(<RecipeHeader display={displayOf({ ai_label: null })} servings={2} />);
    expect(screen.queryByTestId("ai-label")).toBeNull();
    expect(screen.queryByText(/AI/)).toBeNull();
  });
});

const check_notes = [
  { kind: "missing_heat", message: "La receta no dice a qué temperatura va el horno.", translations: { en: "The recipe doesn't say how hot the oven should be." } },
  { kind: "amount", message: "9 cucharadas de sal parecen mucho." },
];

describe("notes on what looks wrong (PIN-231)", () => {
  it("shows them in the app's language, else in the recipe's own words", () => {
    wrap(<RecipeNotices display={displayOf({ check_notes })} avoid={null} />);
    const notes = within(screen.getByTestId("check-notes"));
    expect(notes.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "The recipe doesn't say how hot the oven should be.",
      "9 cucharadas de sal parecen mucho.",
    ]);
    // A Hub recipe isn't the cook's own: nothing to put away.
    expect(notes.queryByRole("button")).toBeNull();
  });

  it("says nothing about a recipe that was checked and is fine", () => {
    const { container } = wrap(<RecipeNotices display={displayOf({ check_notes: [] })} avoid={null} />);
    expect(container.textContent).toBe("");
  });
});

describe("RecipeNotices with recipe actions", () => {
  beforeAll(() => addRecipeActionStrings());

  const inContext = (display: RecipeDisplay, actions: RecipeActions, avoid: AvoidMatches | null = null) =>
    wrap(
      <RecipeActionsContext.Provider value={actions}>
        <AllergyWarning display={display} avoid={avoid} />
        <RecipeNotices display={display} avoid={avoid} />
      </RecipeActionsContext.Provider>,
    );

  it("offers 'Make it without these' on the allergy notice", () => {
    const display = displayOf();
    const actions = fakeActions(display, { canFix: true });
    inContext(display, actions, {
      allergies: [{ item: "peanuts", allergen: "peanuts", ingredients: ["peanut butter"] }],
      dislikes: [{ item: "cilantro", ingredients: ["cilantro"] }],
      byIngredient: [],
    });
    const buttons = screen.getAllByRole("button", { name: "Make it without these" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(actions.open).toHaveBeenCalledWith({ kind: "fix" });
  });

  it("offers it on the foods they don't like when there is no allergy", () => {
    const display = displayOf();
    const actions = fakeActions(display, { canFix: true });
    inContext(display, actions, { allergies: [], dislikes: [{ item: "cilantro", ingredients: ["cilantro"] }], byIngredient: [] });
    expect(screen.queryByTestId("allergy-warning")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Make it without these" }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "fix" });
  });

  it("puts the notes on what looks wrong away", () => {
    const display = displayOf({ check_notes });
    const actions = fakeActions(display);
    inContext(display, actions);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("recipe.notesDismiss") }));
    expect(actions.dismissNotes).toHaveBeenCalledOnce();
  });

  it("offers Repair on a partial import, with what it costs", () => {
    const display = displayOf({ extraction_status: "partial" });
    const actions = fakeActions(display, { canRepair: true });
    inContext(display, actions);
    expect(screen.getByText(i18n.t("recipe.repairHint"))).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Repair recipe" }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "repair" });
  });

  it("names a remix, says what changed and goes back to the original", () => {
    const display = displayOf();
    const actions = fakeActions(display, { adaptation: { kind: "remix", variant: "vegan", summary: "Used tofu." }, canRevert: true });
    inContext(display, actions);
    expect(screen.getByText("Vegan version")).toBeDefined();
    expect(screen.getByText("Used tofu.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Revert to original" }));
    expect(actions.revert).toHaveBeenCalledOnce();
  });

  it("leaves a kitchen adaptation to the strip under the title", () => {
    const display = displayOf({ kitchen_adapted_summary: "Used oil." });
    const actions = fakeActions(display, { adaptation: { kind: "kitchen", summary: "Used oil." }, canRevert: true });
    const { container } = inContext(display, actions);
    expect(container.textContent).toBe("");
  });

  it("goes back from a translation, and offers one when the recipe is in another language", () => {
    const translated = displayOf({}, { translated: true, contentLanguage: "he" });
    const first = fakeActions(translated);
    const { unmount } = inContext(translated, first);
    fireEvent.click(screen.getByRole("button", { name: "Show original language" }));
    expect(first.showOriginalLanguage).toHaveBeenCalledOnce();
    unmount();

    const hebrew = displayOf({ title: "שקשוקה", source_language: "he" }, { contentLanguage: "he" });
    const second = fakeActions(hebrew, { translateOffer: "en" });
    inContext(hebrew, second);
    expect(screen.getByText("This recipe is in Hebrew")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Translate to English" }));
    expect(second.translateToAppLanguage).toHaveBeenCalledOnce();
  });
});
