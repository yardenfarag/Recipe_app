import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getRemixJob, resetRemixJobsForTests } from "@shared/lib/remixJobs";
import type { RemixTake, TransformRecipeResult } from "@shared/lib/supabase/transformRecipe";
import type { Ingredient, Recipe } from "@shared/types/recipe";

import { EditTagsDialog } from "@/components/recipe/actions/EditTagsDialog";
import { fakeActions } from "@/components/recipe/actions/fakeActions";
import { MakeItYours } from "@/components/recipe/actions/MakeItYours";
import { NoteUpdateDialog } from "@/components/recipe/actions/NoteUpdateDialog";
import { RemixSheet } from "@/components/recipe/actions/RemixSheet";
import { SwapDialog } from "@/components/recipe/actions/SwapDialog";
import { addRecipeActionStrings } from "@/components/recipe/actions/testStrings";
import { TranslateDialog } from "@/components/recipe/actions/TranslateDialog";
import type { RecipeDisplay } from "@/components/recipe/types";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const swapLib = vi.hoisted(() => ({ findAlternatives: vi.fn(), stepsAfterSwap: vi.fn() }));
vi.mock("@/lib/recipe/actions/swap", () => swapLib);
const remixLib = vi.hoisted(() => ({ transformRecipe: vi.fn() }));
vi.mock("@shared/lib/supabase/transformRecipe", async (original) => ({
  ...(await original<typeof import("@shared/lib/supabase/transformRecipe")>()),
  transformRecipe: remixLib.transformRecipe,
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
  title: "Pancakes",
  servings: 2,
  source_language: "en",
  extraction_status: "full",
  ingredients: [
    { name: "flour", quantity: 1, unit: "cup" },
    { name: "milk", quantity: 0.5, unit: "cup" },
  ],
  instructions: [{ step: 1, text: "Whisk the flour and milk." }],
} as unknown as Recipe;

const display: RecipeDisplay = {
  recipe,
  title: "Pancakes",
  ingredients: recipe.ingredients,
  instructions: recipe.instructions,
  contentLanguage: "en",
  translated: false,
  direction: "ltr",
  unitLanguage: "en",
};

const wrap = (ui: React.ReactNode) =>
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>{ui}</TooltipProvider>
    </I18nextProvider>,
  );

beforeAll(() => addRecipeActionStrings());
beforeEach(() => {
  swapLib.findAlternatives.mockReset();
  swapLib.stepsAfterSwap.mockReset();
  remixLib.transformRecipe.mockReset();
  resetRemixJobsForTests();
});

describe("SwapDialog", () => {
  const target = { index: 1, ingredient: recipe.ingredients[1], servingsShown: 2 };
  const oat = { name: "oat milk", quantity: 0.5, unit: "cup", reason: "Creamy and mild." };

  it("shows what is replaced, the alternatives and why, then saves the one chosen with the new steps", async () => {
    swapLib.findAlternatives.mockResolvedValue([oat, { name: "water", quantity: 0.5, unit: "cup", reason: "Lighter." }]);
    const steps = [{ step: 1, text: "Whisk the flour and oat milk." }];
    swapLib.stepsAfterSwap.mockResolvedValue(steps);
    const onApply = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    wrap(<SwapDialog target={target} display={display} system="original" onClose={onClose} onApply={onApply} />);

    const dialog = screen.getByRole("dialog", { name: "Swap ingredient" });
    expect(within(dialog).getByText(/^½ cups? milk$/)).toBeDefined();
    expect(await within(dialog).findByText("Creamy and mild.")).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Use oat milk instead" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(target, oat, steps));
    expect(onClose).toHaveBeenCalled();
  });

  it("says when there are no alternatives, and tries again", async () => {
    swapLib.findAlternatives.mockResolvedValueOnce(null).mockResolvedValueOnce([oat]);
    wrap(<SwapDialog target={target} display={display} system="original" onClose={vi.fn()} onApply={vi.fn()} />);
    expect(await screen.findByText(i18n.t("recipe.swapFailed"))).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Creamy and mild.")).toBeDefined();
  });

  it("says the day's swaps are used up, with no Try again", async () => {
    swapLib.findAlternatives.mockResolvedValueOnce({ code: "daily_limit", message: "daily_limit" });
    wrap(<SwapDialog target={target} display={display} system="original" onClose={vi.fn()} onApply={vi.fn()} />);
    expect(await screen.findByText(i18n.t("serverErrors.swapDailyLimit"))).toBeDefined();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("stays open and says why when saving fails, leaving the recipe alone", async () => {
    swapLib.findAlternatives.mockResolvedValue([oat]);
    swapLib.stepsAfterSwap.mockResolvedValue(recipe.instructions);
    const onClose = vi.fn();
    wrap(<SwapDialog target={target} display={display} system="original" onClose={onClose} onApply={vi.fn().mockRejectedValue(new Error("offline"))} />);
    fireEvent.click(await screen.findByRole("button", { name: "Use oat milk instead" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("Couldn’t save the change");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes with Escape", async () => {
    swapLib.findAlternatives.mockResolvedValue([oat]);
    const onClose = vi.fn();
    wrap(<SwapDialog target={target} display={display} system="original" onClose={onClose} onApply={vi.fn()} />);
    await screen.findByText("Creamy and mild.");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("RemixSheet", () => {
  const take = (id: string, name: string, summary: string, ingredients: Ingredient[], swaps: RemixTake["key_swaps"] = []): RemixTake => ({
    id,
    name,
    summary,
    key_swaps: swaps,
    recipe: { servings: 2, summary: `${name}: the model's own summary`, ingredients, instructions: [{ step: 1, text: `Cook the ${name}.` }] },
  });
  const oat = take(
    "t1",
    "Oat milk pancakes",
    "Swapped milk for oat milk.",
    [
      { name: "flour", quantity: 1, unit: "cup" },
      { name: "oat milk", quantity: 0.5, unit: "cup" },
    ],
    [{ old: "milk", new: "oat milk" }],
  );
  const soy = take(
    "t2",
    "Fluffy soy stack",
    "Soy milk and a little more flour.",
    [
      { name: "flour", quantity: 1.5, unit: "cup" },
      { name: "soy milk", quantity: 0.5, unit: "cup" },
    ],
    [{ old: "milk", new: "soy milk" }],
  );
  const banana = take("t3", "Banana pancakes", "Banana instead of milk.", [{ name: "banana", quantity: 1, unit: "" }]);
  const takes: TransformRecipeResult = { status: "ok", takes: [oat, soy, banana], recipe: oat.recipe };
  const result = { servings: 2, summary: "Swapped milk for oat milk.", ingredients: [], instructions: [] };

  /** A remix that answers only when told to, to look at the wait. */
  function deferred() {
    let resolve: (value: TransformRecipeResult) => void = () => undefined;
    remixLib.transformRecipe.mockImplementation(() => new Promise<TransformRecipeResult>((done) => (resolve = done)));
    return (value: TransformRecipeResult) => act(async () => resolve(value));
  }

  const sheet = (patch: Partial<React.ComponentProps<typeof RemixSheet>> = {}) => (
    <RemixSheet open preset={null} allergies={null} display={display} onClose={vi.fn()} onApply={vi.fn()} onOutOfCredits={vi.fn()} {...patch} />
  );

  it("waits like Snap, then shows the takes; one opens in full, and only 'Use this one' saves it", async () => {
    const answer = deferred();
    const onApply = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    wrap(sheet({ allergies: "I am allergic to peanuts", onApply, onClose }));
    fireEvent.click(screen.getByRole("button", { name: /^Vegan/ }));

    expect(screen.getByRole("progressbar")).toBeDefined();
    expect(screen.getByRole("status").textContent).toBe(i18n.t("recipe.remixStatusReading"));
    expect(screen.getByText(i18n.t("recipe.remixLeaveHint"))).toBeDefined();
    expect(remixLib.transformRecipe).toHaveBeenCalledWith("vegan", expect.objectContaining({ id: "r1" }), "I am allergic to peanuts", { takes: 3, onTakes: expect.any(Function) });

    await answer(takes);
    expect(await screen.findByText("Pick your take")).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
    const tile = screen.getByRole("button", { name: /Oat milk pancakes/ });
    expect(tile.textContent).toContain("Swapped milk for oat milk.");
    expect(tile.textContent).toContain("oat milk instead of milk");
    expect(screen.getByRole("button", { name: /Banana pancakes/ })).toBeDefined();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(tile);
    expect(screen.getByRole("heading", { name: "Oat milk pancakes" })).toBeDefined();
    const rows = Array.from(document.querySelectorAll("[data-change]")).map((row) => [row.getAttribute("data-change"), row.textContent]);
    expect(rows).toEqual([
      ["same", "1 cupflour"],
      ["added", "½ cupoat milkNew"],
      ["removed", "½ cupmilkRemoved"],
    ]);
    expect(screen.getByText("Cook the Oat milk pancakes.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Use this one" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ ...oat.recipe, summary: "Swapped milk for oat milk." }, "vegan", "remix"));
    expect(onClose).toHaveBeenCalled();
    expect(getRemixJob("r1")).toBeUndefined();
  });

  it("ends with the remixes to share with a pet, whose takes say it is only a treat (PIN-241)", async () => {
    remixLib.transformRecipe.mockResolvedValue(takes);
    wrap(sheet({ allergies: "I am allergic to peanuts" }));
    const heading = screen.getByRole("heading", { name: i18n.t("pets.remixTitle") });
    const dog = screen.getByRole("button", { name: new RegExp(`^${i18n.t("recipe.variants.dog_friendly.label")}`) });
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByRole("button", { name: /^Vegan/ }), heading)).toBe(true);
    expect(follows(heading, dog)).toBe(true);
    expect(dog.getAttribute("data-track")).toBe("recipe.remix.dog_friendly");

    fireEvent.click(dog);
    expect(remixLib.transformRecipe).toHaveBeenCalledWith("dog_friendly", expect.anything(), "I am allergic to peanuts", { takes: 3, onTakes: expect.any(Function) });
    fireEvent.click(await screen.findByRole("button", { name: /Oat milk pancakes/ }));
    expect(screen.getByText(i18n.t("pets.remixNote"))).toBeDefined();
  });

  it("a take of any other remix says nothing about pets", async () => {
    remixLib.transformRecipe.mockResolvedValue(takes);
    wrap(sheet());
    fireEvent.click(screen.getByRole("button", { name: /^Vegan/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Oat milk pancakes/ }));
    expect(screen.queryByText(i18n.t("pets.remixNote"))).toBeNull();
  });

  it("sends the cook's own words with Ctrl+Enter", async () => {
    remixLib.transformRecipe.mockResolvedValue(takes);
    wrap(sheet());
    const field = screen.getByLabelText("What should change?");
    fireEvent.change(field, { target: { value: "for 2, no cream" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    expect(remixLib.transformRecipe).toHaveBeenCalledWith("custom", expect.anything(), "for 2, no cream", { takes: 3, onTakes: expect.any(Function) });
    await screen.findByText("Pick your take");
  });

  it("'Make it without these' asks for one take, opens it straight away, and is saved as a kitchen fix", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "ok", recipe: result });
    const onApply = vi.fn().mockResolvedValue(undefined);
    wrap(sheet({ preset: "No peanuts", onApply }));
    expect(screen.getByRole("dialog", { name: "Make it without these" })).toBeDefined();
    await screen.findByText("Swapped milk for oat milk.");
    expect(remixLib.transformRecipe).toHaveBeenCalledWith("custom", expect.anything(), "No peanuts", { takes: 1 });
    expect(screen.queryByText("Pick your take")).toBeNull();
    expect(screen.queryByRole("button", { name: "All takes" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use this one" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(result, "custom", "fix"));
  });

  it("'Make it mine' works the same way, under its own name", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "ok", recipe: result });
    const onApply = vi.fn().mockResolvedValue(undefined);
    wrap(sheet({ preset: "Adapt this recipe to be dairy free", presetKind: "mine", onApply }));
    expect(screen.getByRole("dialog", { name: "Make it mine" })).toBeDefined();
    fireEvent.click(await screen.findByRole("button", { name: "Use this one" }));
    expect(remixLib.transformRecipe).toHaveBeenCalledWith("custom", expect.anything(), "Adapt this recipe to be dairy free", { takes: 1 });
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(result, "custom", "mine"));
  });

  it("a note's version hands the note back with it (PIN-237)", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "ok", recipe: result });
    const onApply = vi.fn().mockResolvedValue(undefined);
    wrap(sheet({ preset: "Make it without milk", presetKind: "note", presetNote: "no milk", onApply }));
    expect(screen.getByRole("dialog", { name: "Update my recipe" })).toBeDefined();
    fireEvent.click(await screen.findByRole("button", { name: "Use this one" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(result, "custom", "note", "no milk"));
  });

  it("compares a take with the original, switching sides on a phone, and goes back to all takes", async () => {
    remixLib.transformRecipe.mockResolvedValue(takes);
    wrap(sheet());
    fireEvent.click(screen.getByRole("button", { name: /^Vegan/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Fluffy soy stack/ }));

    const compare = screen.getByRole("button", { name: "Compare with the original" });
    expect(compare.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(compare);
    expect(compare.getAttribute("aria-pressed")).toBe("true");
    const original = screen.getByRole("region", { name: "Original" });
    const mine = screen.getByRole("region", { name: "This take" });
    expect(original.textContent).toContain("Whisk the flour and milk.");
    expect(mine.querySelector('[data-change="changed"]')?.textContent).toBe("1 cup1½ cupsflourChanged");
    // On a phone one side shows at a time; this take first.
    expect(original.className).toContain("hidden");
    fireEvent.click(screen.getByRole("radio", { name: "Original" }));
    expect(original.className).not.toContain("hidden");
    expect(mine.className).toContain("hidden");

    fireEvent.click(screen.getByRole("button", { name: "All takes" }));
    expect(screen.getByText("Pick your take")).toBeDefined();
  });

  it("can be closed while it works, and shows the takes when opened again", async () => {
    const answer = deferred();
    const onClose = vi.fn();
    const { rerender } = wrap(sheet({ onClose }));
    fireEvent.click(screen.getByRole("button", { name: /^Vegan/ }));
    const leave = screen.getAllByRole("button", { name: "Close" }).find((button) => button.textContent === "Close");
    fireEvent.click(leave!);
    expect(onClose).toHaveBeenCalled();
    const reopen = (open: boolean) =>
      rerender(
        <I18nextProvider i18n={i18n}>
          <TooltipProvider>{sheet({ open, onClose })}</TooltipProvider>
        </I18nextProvider>,
      );
    reopen(false);
    reopen(true);
    // Still working: the wait, not a second request.
    expect(screen.getByRole("progressbar")).toBeDefined();
    expect(remixLib.transformRecipe).toHaveBeenCalledTimes(1);
    reopen(false);
    await answer(takes);
    reopen(true);
    expect(screen.getByText("Pick your take")).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("says when it took too long, and tries the same remix again", async () => {
    remixLib.transformRecipe.mockResolvedValueOnce({ status: "failed", code: "client_timeout", message: "late" }).mockResolvedValueOnce(takes);
    wrap(sheet({ allergies: "I am allergic to peanuts" }));
    fireEvent.click(screen.getByRole("button", { name: /^Keto/ }));
    expect((await screen.findByRole("alert")).textContent).toContain(i18n.t("recipe.remixTimedOut"));
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(remixLib.transformRecipe).toHaveBeenCalledTimes(2);
    expect(remixLib.transformRecipe).toHaveBeenLastCalledWith("keto", expect.anything(), "I am allergic to peanuts", { takes: 3, onTakes: expect.any(Function) });
    expect(await screen.findByText("Pick your take")).toBeDefined();
  });

  it("says when the free remixes are used up", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "failed", code: "recipe_limit" });
    wrap(sheet());
    fireEvent.click(screen.getByRole("button", { name: /^Keto/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("You’ve used all 5 free remixes for this recipe.");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("sends the cook to the credits when a remix needs them", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "failed", code: "insufficient_credits", tokens_required: 2 });
    const onOutOfCredits = vi.fn();
    wrap(sheet({ onOutOfCredits }));
    fireEvent.click(screen.getByRole("button", { name: /^Keto/ }));
    await waitFor(() => expect(onOutOfCredits).toHaveBeenCalledWith(2));
    expect(getRemixJob("r1")).toBeUndefined();
  });

  it("stays on the take and says why when saving fails", async () => {
    remixLib.transformRecipe.mockResolvedValue({ status: "ok", recipe: result });
    const onClose = vi.fn();
    wrap(sheet({ preset: "No peanuts", onClose, onApply: vi.fn().mockRejectedValue(new Error("offline")) }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this one" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t save the change");
    expect(onClose).not.toHaveBeenCalled();
    expect(getRemixJob("r1")?.status).toBe("done");
  });

  it("shows each take as it is ready, says more are coming, and one can be used before the rest (PIN-206)", async () => {
    let resolve: (value: TransformRecipeResult) => void = () => undefined;
    let push: (list: RemixTake[]) => void = () => undefined;
    remixLib.transformRecipe.mockImplementation((_v, _r, _i, options: { onTakes: (list: RemixTake[]) => void }) => {
      push = options.onTakes;
      return new Promise<TransformRecipeResult>((done) => (resolve = done));
    });
    const onApply = vi.fn().mockResolvedValue(undefined);
    wrap(sheet({ onApply }));
    fireEvent.click(screen.getByRole("button", { name: /^Vegan/ }));
    expect(screen.getByRole("progressbar")).toBeDefined();

    await act(async () => push([oat]));
    expect(await screen.findByText("Pick your take")).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText(i18n.t("recipe.remixMoreComing"))).toBeDefined();
    // One take of a remix stays a tile while more are coming: it doesn't open by itself.
    expect(screen.getByRole("button", { name: /Oat milk pancakes/ })).toBeDefined();

    await act(async () => push([oat, banana]));
    expect(screen.getByRole("button", { name: /Banana pancakes/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Banana pancakes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use this one" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ summary: "Banana instead of milk." }), "vegan", "remix"));
    expect(getRemixJob("r1")).toBeUndefined();
    await act(async () => resolve(takes));
    expect(getRemixJob("r1")).toBeUndefined();
  });
});

describe("NoteUpdateDialog", () => {
  const before = { name: "milk", quantity: 1, unit: "cup" };
  const amounts = { kind: "amounts" as const, changes: [{ before, after: { ...before, quantity: 0.75 } }], ingredients: [], instructions: [] };
  const asked = (patch: Partial<React.ComponentProps<typeof NoteUpdateDialog>> = {}) => {
    const props = {
      update: amounts,
      open: true,
      reading: { system: "original" as const, units: "metric" as const, language: "en" as const, ownServings: 2, servings: 2 },
      onSave: vi.fn().mockResolvedValue(undefined),
      onSeeVersion: vi.fn(),
      onDecline: vi.fn(),
      onClose: vi.fn(),
      ...patch,
    };
    wrap(<NoteUpdateDialog {...props} />);
    return props;
  };

  it("shows the exact new amount, and saves it only after a yes", async () => {
    const props = asked();
    expect(screen.getByTestId("note-changes").textContent).toBe("Milk: ¾ cup instead of 1 cup");
    expect(props.onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Update my recipe" }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
    expect(props.onSave).toHaveBeenCalledOnce();
    expect(props.onDecline).not.toHaveBeenCalled();
  });

  it("a no, or closing it, is a no to this note", () => {
    const props = asked();
    fireEvent.click(screen.getByRole("button", { name: "Leave it as it is" }));
    expect(props.onDecline).toHaveBeenCalledOnce();
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("stays open and says why when saving fails", async () => {
    const props = asked({ onSave: vi.fn().mockRejectedValue(new Error("offline")) });
    fireEvent.click(screen.getByRole("button", { name: "Update my recipe" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t save the change");
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("leaving something out opens the version first", () => {
    const update = { kind: "remix" as const, instruction: "Make it without milk" };
    const props = asked({ update });
    expect(screen.queryByTestId("note-changes")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See the new version" }));
    expect(props.onSeeVersion).toHaveBeenCalledWith(update);
    expect(props.onDecline).not.toHaveBeenCalled();
    expect(props.onSave).not.toHaveBeenCalled();
  });
});

describe("TranslateDialog", () => {
  it("translates into the language chosen and closes", async () => {
    const onTranslate = vi.fn().mockResolvedValue({ status: "ok", content: { title: "x", ingredients: [], instructions: [] } });
    const onClose = vi.fn();
    wrap(<TranslateDialog open display={display} onClose={onClose} onTranslate={onTranslate} onShowOriginal={vi.fn()} />);
    const english = screen.getByRole("button", { name: /^English/ });
    expect(english.getAttribute("aria-current")).toBe("true");
    expect(english.textContent).toContain("Original");
    fireEvent.click(screen.getByRole("button", { name: /^עברית/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onTranslate).toHaveBeenCalledWith("he");
  });

  it("says why when it can't, and stays open", async () => {
    const onClose = vi.fn();
    wrap(
      <TranslateDialog
        open
        display={display}
        onClose={onClose}
        onTranslate={vi.fn().mockResolvedValue({ status: "failed", code: "daily_limit" })}
        onShowOriginal={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Español/ }));
    expect((await screen.findByRole("alert")).textContent).toBe(i18n.t("recipe.translateDailyLimit"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("puts the server's code in the app's words, and keeps its internal ones to itself (PIN-158)", async () => {
    const onTranslate = vi
      .fn()
      .mockResolvedValueOnce({ status: "failed", code: "translation_timeout", message: "Translation timed out." })
      .mockResolvedValueOnce({ status: "failed", code: "metering_error", message: "metering_error" });
    wrap(<TranslateDialog open display={display} onClose={vi.fn()} onTranslate={onTranslate} onShowOriginal={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Español/ }));
    expect((await screen.findByRole("alert")).textContent).toBe(i18n.t("serverErrors.translateTimedOut"));
    fireEvent.click(screen.getByRole("button", { name: /^Español/ }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(i18n.t("web.recipeActions.translateFailed")));
  });

  it("goes back to the original language from a translation", () => {
    const onShowOriginal = vi.fn();
    wrap(
      <TranslateDialog
        open
        display={{ ...display, translated: true, contentLanguage: "he" }}
        onClose={vi.fn()}
        onTranslate={vi.fn()}
        onShowOriginal={onShowOriginal}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Original language/ }));
    expect(onShowOriginal).toHaveBeenCalled();
  });
});

describe("EditTagsDialog", () => {
  it("adds with Enter, removes with ×, and closes as it saves", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    wrap(<EditTagsDialog open tags={["dinner", "quick"]} onClose={onClose} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: /^Remove tag dinner$/i }));
    const input = screen.getByLabelText("Add a tag");
    fireEvent.change(input, { target: { value: "Brunch" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(["quick", "brunch"]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MakeItYours", () => {
  it("has Remix and Translate, each opening its dialog", () => {
    const actions = fakeActions(display);
    wrap(<MakeItYours actions={actions} servings={2} />);
    const bar = screen.getByRole("group", { name: "Actions for Pancakes" });
    fireEvent.click(within(bar).getByRole("button", { name: /Remix it/ }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "remix" });
    fireEvent.click(within(bar).getByRole("button", { name: /Translate/ }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "translate" });
  });

  it("Swap asks which ingredient, then opens the swap for it at the servings on screen", async () => {
    const actions = fakeActions(display);
    wrap(<MakeItYours actions={actions} servings={display.recipe.servings * 2} />);
    fireEvent.click(screen.getByRole("button", { name: /Swap an ingredient/ }));
    const picker = await screen.findByRole("dialog", { name: "Swap an ingredient" });
    const first = display.ingredients[0];
    fireEvent.click(within(picker).getByRole("button", { name: first.name }));
    expect(actions.open).toHaveBeenCalledWith({
      kind: "swap",
      target: { index: 0, servingsShown: display.recipe.servings * 2, ingredient: expect.objectContaining({ name: first.name }) },
    });
  });

  it("the kitchen fix starts the fix when there is something to fix, and otherwise leads to the kitchen settings", () => {
    const fixable = fakeActions(display, { canFix: true });
    const { unmount } = wrap(<MakeItYours actions={fixable} servings={2} />);
    fireEvent.click(screen.getByRole("button", { name: /Fix for my kitchen/ }));
    expect(fixable.open).toHaveBeenCalledWith({ kind: "fix" });
    unmount();

    wrap(<MakeItYours actions={fakeActions(display)} servings={2} />);
    expect(screen.getByRole("link", { name: /Fix for my kitchen/ }).getAttribute("href")).toBe("/settings/recipe");
  });

  it.each([
    [{ avoid: false, appliances: false }, "web.recipe.fixNothing"],
    [{ avoid: true, appliances: true }, "web.recipe.fixClearKitchen"],
    [{ avoid: true, appliances: false }, "web.recipe.fixClear"],
    [{ avoid: false, appliances: true }, "web.recipe.fixClearTools"],
  ])("with nothing to fix, the tile says what Pinch checked (%o)", (kitchenSetUp, key) => {
    wrap(<MakeItYours actions={fakeActions(display, { kitchenSetUp })} servings={2} />);
    const tile = screen.getByRole("link", { name: /Fix for my kitchen/ });
    expect(tile.textContent).toContain(i18n.t(key));
    expect(tile.getAttribute("href")).toBe("/settings/recipe");
  });
});
