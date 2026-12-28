import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/lib/i18n";
import { clearSnapDraft, getSnapDraft } from "@/lib/snap/draft";
import { useSnap } from "@/lib/snap/useSnap";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  extractRecipe: vi.fn(),
  extractRecipeFromImage: vi.fn(),
  extractRecipeFromPdf: vi.fn(),
  inventRecipe: vi.fn(),
  inventRecipeFromImage: vi.fn(),
  applyKitchen: vi.fn(),
  toast: vi.fn(),
  saveDraft: vi.fn(),
  needsCredits: vi.fn(),
  refused: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "user-1" }, session: null, loading: false }) }));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "he", setLanguage: vi.fn() }) }));
vi.mock("@shared/lib/supabase/extractRecipe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/lib/supabase/extractRecipe")>()),
  extractRecipe: mocks.extractRecipe,
  extractRecipeFromImage: mocks.extractRecipeFromImage,
  extractRecipeFromPdf: mocks.extractRecipeFromPdf,
}));
vi.mock("@shared/lib/supabase/inventRecipe", () => ({ inventRecipe: mocks.inventRecipe, inventRecipeFromImage: mocks.inventRecipeFromImage }));
vi.mock("@shared/lib/supabase/kitchenAutoApply", () => ({ applyKitchenOnExtract: mocks.applyKitchen }));
vi.mock("@shared/lib/toast", () => ({ showToast: mocks.toast }));
vi.mock("@shared/lib/supabase/saveRecipeDraft", () => ({ saveRecipeDraft: mocks.saveDraft }));
vi.mock("@shared/lib/supabase/importCredits", () => ({ importNeedsCredits: mocks.needsCredits }));
vi.mock("@/lib/credits/balance", () => ({ useCreditBalance: () => ({ quota: { totalCredits: 0 } }) }));
vi.mock("@/lib/analytics", () => ({ captureImportOutOfCredits: mocks.refused, captureRecipeExtracted: vi.fn(), captureRecipeSaved: vi.fn() }));

const recipe = {
  title: "Shakshuka",
  servings: 2,
  ingredients: [{ name: "eggs", quantity: 4, unit: "" }],
  instructions: [{ step: 1, text: "Cook." }],
  extraction_status: "full" as const,
};

const wrapper = ({ children }: { children: ReactNode }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
const url = { type: "url" as const, url: "https://www.youtube.com/watch?v=abc123def45" };

describe("useSnap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    clearSnapDraft();
    mocks.needsCredits.mockResolvedValue(false);
    mocks.applyKitchen.mockImplementation(async (_user: string, input: typeof recipe) => ({ recipe: input, failed: false }));
    // Unless a test says otherwise the save for the cook fails, so the preview takes over (as before auto-save).
    mocks.saveDraft.mockRejectedValue(new Error("offline"));
  });

  it("saves a whole recipe for the cook and opens it, with nothing left waiting in the preview", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "full", platform: "youtube", recipe, request_id: "req-1" });
    mocks.saveDraft.mockResolvedValue({ recipe: { ...recipe, id: "r-9" }, recoveredDuplicate: false });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(mocks.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ title: "Shakshuka" }));
    expect(mocks.push).toHaveBeenCalledWith("/recipe/r-9?justSaved=1");
    expect(getSnapDraft()).toBeNull();
  });

  it("offers to scan a photo of a fridge, with the photo as it was picked", async () => {
    mocks.extractRecipeFromImage.mockResolvedValue({ status: "failed", platform: "photo", code: "not_food", kitchen_place: "fridge" });
    const { result } = renderHook(() => useSnap(), { wrapper });
    const original = new File(["x"], "fridge.jpg", { type: "image/jpeg" });

    await act(() => result.current.run({ intent: "extract", source: { type: "photo", base64: "QUJD", mimeType: "image/jpeg", original } }));

    expect(result.current.banner).toMatchObject({ tone: "info", kitchenPhoto: { place: "fridge" } });
    expect(result.current.banner?.kitchenPhoto?.photo).toBe(original);

    // From the phone's camera there is only the base64: it becomes a file.
    await act(() => result.current.run({ intent: "extract", source: { type: "photo", base64: "QUJD", mimeType: "image/jpeg" } }));
    expect(result.current.banner?.kitchenPhoto?.photo.size).toBe(3);
  });

  it("still saves when the kitchen preferences couldn't be applied, and says so", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "full", platform: "youtube", recipe, request_id: "req-1" });
    mocks.applyKitchen.mockImplementation(async (_user: string, input: typeof recipe) => ({ recipe: input, failed: true }));
    mocks.saveDraft.mockResolvedValue({ recipe: { ...recipe, id: "r-9" }, recoveredDuplicate: false });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(mocks.push).toHaveBeenCalledWith("/recipe/r-9?justSaved=1");
    expect(mocks.toast).toHaveBeenCalledWith(expect.any(String), "error");
  });

  it("offers ways on when a link can't be read", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "failed", platform: "tiktok", code: "extraction_timeout" });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(result.current.banner?.failedUrl).toBe(url.url);
  });

  it("stores a whole recipe as the draft, then opens the preview", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "full", platform: "youtube", recipe, request_id: "req-1" });
    const onSettled = vi.fn();
    const { result } = renderHook(() => useSnap({ onSettled }), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(mocks.extractRecipe).toHaveBeenCalledWith(expect.anything(), url.url, { forceExtract: undefined, onProgress: expect.any(Function) });
    expect(getSnapDraft()?.recipe.title).toBe("Shakshuka");
    expect(mocks.push).toHaveBeenCalledWith("/recipe/preview");
    expect(onSettled).toHaveBeenCalled();
    // The progress stays up until the preview opens.
    expect(result.current.job).not.toBeNull();
  });

  it("never starts an import there are no credits for, and can be used again", async () => {
    mocks.needsCredits.mockResolvedValueOnce(true);
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(mocks.needsCredits).toHaveBeenCalledWith({ userId: "user-1", knownCredits: 0, mode: "extract", url: url.url });
    expect(mocks.extractRecipe).not.toHaveBeenCalled();
    expect(result.current.banner?.tone).toBe("credits");
    expect(result.current.job).toBeNull();
    expect(mocks.refused).toHaveBeenCalledWith({ mode: "extract", recipe_platform: "youtube" });

    mocks.extractRecipe.mockResolvedValue({ status: "failed", platform: "web", code: "ai_chat_link" });
    await act(() => result.current.run({ intent: "extract", source: url }));
    expect(mocks.extractRecipe).toHaveBeenCalledTimes(1);
    expect(result.current.banner).toMatchObject({ tone: "error", failedUrl: undefined });
  });

  it("says when the credits have run out, and opens nothing", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "failed", platform: "unknown", code: "insufficient_credits" });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(result.current.banner?.tone).toBe("credits");
    expect(result.current.job).toBeNull();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("opens a recipe that is already saved", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "full", platform: "youtube", cached: true, recipe: { ...recipe, id: "r9" } });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));

    expect(mocks.push).toHaveBeenCalledWith("/recipe/r9");
  });

  it("offers Guess the recipe for a dish, and guesses in the app language without a second food check", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: "failed", platform: "youtube", code: "looks_like_dish", dish_guess: "Ramen" });
    mocks.inventRecipe.mockResolvedValue({ status: "full", platform: "youtube", recipe: { ...recipe, extraction_source: "invented" } });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: url }));
    expect(result.current.offer).toEqual({ source: url, dishGuess: "Ramen", allowExtract: true });

    await act(async () => result.current.acceptOffer());
    await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/recipe/preview"));
    expect(mocks.inventRecipe).toHaveBeenCalledWith(expect.anything(), url.url, "he", { alreadyGated: true });
  });

  it("guesses a photo of a dish straight away, without asking and without a second food check", async () => {
    const photo = { type: "photo" as const, base64: "abc", mimeType: "image/jpeg" };
    mocks.extractRecipeFromImage.mockResolvedValue({ status: "failed", platform: "photo", code: "looks_like_dish", dish_guess: "Poppy seed roll" });
    mocks.inventRecipeFromImage.mockResolvedValue({ status: "full", platform: "photo", recipe: { ...recipe, extraction_source: "invented" } });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: photo }));

    expect(mocks.inventRecipeFromImage).toHaveBeenCalledWith(expect.anything(), "abc", "image/jpeg", "he", { alreadyGated: true });
    expect(result.current.offer).toBeNull();
    expect(mocks.push).toHaveBeenCalledWith("/recipe/preview");
  });

  it("a photo with no recipe after Extract anyway is guessed too", async () => {
    const photo = { type: "photo" as const, base64: "abc", mimeType: "image/jpeg" };
    mocks.extractRecipeFromImage.mockResolvedValue({ status: "failed", platform: "photo", code: "no_recipe" });
    mocks.inventRecipeFromImage.mockResolvedValue({ status: "full", platform: "photo", recipe: { ...recipe, extraction_source: "invented" } });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: photo }));

    expect(mocks.inventRecipeFromImage).toHaveBeenCalledTimes(1);
    expect(result.current.offer).toBeNull();
  });

  it("a partial import is free and isn't previewed", async () => {
    mocks.extractRecipe.mockResolvedValue({
      status: "partial",
      platform: "web",
      recipe: { ...recipe, instructions: [], extraction_status: "partial" },
      request_id: "req-2",
    });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: { type: "url", url: "https://example.com/soup" } }));

    expect(result.current.banner).toMatchObject({ tone: "partial", title: "We couldn’t find the whole recipe" });
    expect(getSnapDraft()).toBeNull();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("sends a PDF as a PDF, and opens its recipe", async () => {
    mocks.extractRecipeFromPdf.mockResolvedValue({ status: "full", platform: "photo", recipe, request_id: "req-3" });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: { type: "pdf", base64: "JVBERi0x", name: "cake.pdf" } }));

    expect(mocks.extractRecipeFromPdf).toHaveBeenCalledWith(expect.anything(), "JVBERi0x", { onProgress: expect.any(Function) });
    expect(mocks.extractRecipeFromImage).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith("/recipe/preview");
  });

  it("a PDF with no recipe says so in the app's words, and offers no guess", async () => {
    mocks.extractRecipeFromPdf.mockResolvedValue({
      status: "failed",
      platform: "photo",
      code: "pdf_no_recipe",
      message: "Couldn't find a recipe in this PDF.",
    });
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "extract", source: { type: "pdf", base64: "JVBERi0x", name: "cake.pdf" } }));

    expect(result.current.offer).toBeNull();
    expect(result.current.banner).toEqual({ tone: "error", message: i18n.t("snap.pdfNotFound") });
  });

  it("a guess that throws says so", async () => {
    mocks.inventRecipeFromImage.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useSnap(), { wrapper });

    await act(() => result.current.run({ intent: "invent", source: { type: "photo", base64: "abc", mimeType: "image/jpeg" } }));

    expect(result.current.banner).toEqual({ tone: "error", message: "Couldn’t invent a recipe from that. Try a clearer photo of the dish." });
  });
});
