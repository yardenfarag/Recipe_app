import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";

import i18n from "@/lib/i18n";
import { addOnboardingStrings } from "@/lib/onboarding/testStrings";
import { addSettingsStrings } from "@/components/settings/testStrings";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push, back: nav.back }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const NEW_USER = { id: "u1", created_at: new Date().toISOString(), user_metadata: {} };
const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: auth.user, loading: false, session: null }) }));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en", setLanguage: vi.fn() }) }));
vi.mock("@/lib/supabase", () => ({ getSupabase: () => ({}) }));

const account = vi.hoisted(() => ({ fetch: vi.fn(), mark: vi.fn() }));
vi.mock("@shared/lib/supabase/onboarding", () => ({
  fetchOnboardingAccount: account.fetch,
  markAccountOnboarded: account.mark,
}));

const events = vi.hoisted(() => ({ heard: vi.fn(), completed: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ captureHeardAbout: events.heard, captureOnboardingCompleted: events.completed }));

const kitchen = vi.hoisted(() => ({
  state: { profile: null as KitchenProfile | null, loadFailed: false, status: "idle", save: vi.fn(), retry: vi.fn() },
}));
vi.mock("@/lib/settings/useKitchenSettings", () => ({ useKitchenSettings: () => kitchen.state }));

import { OnboardingFlow } from "./OnboardingFlow";

function renderFlow(search = "") {
  nav.search = search;
  return render(
    <I18nextProvider i18n={i18n}>
      <OnboardingFlow />
    </I18nextProvider>,
  );
}

describe("OnboardingFlow", () => {
  beforeAll(() => {
    addOnboardingStrings();
    addSettingsStrings();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    auth.user = NEW_USER;
    account.fetch.mockResolvedValue(NEW_USER);
    account.mark.mockResolvedValue(undefined);
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE }, loadFailed: false, status: "idle" };
  });

  it("goes straight on for an account that finished on another device", async () => {
    account.fetch.mockResolvedValue({ ...NEW_USER, user_metadata: { onboarded_at: new Date().toISOString() } });
    renderFlow("next=%2Fadd");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/add"));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(window.localStorage.getItem("pinch:onboardingComplete")).toBe("true");
  });

  it("goes straight on for an account from before onboarding was kept on the account", async () => {
    account.fetch.mockResolvedValue({ ...NEW_USER, created_at: "2025-01-01T00:00:00.000Z" });
    renderFlow();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
  });

  it("uses the stored session's copy when the server can't be reached", async () => {
    account.fetch.mockRejectedValue(new Error("offline"));
    renderFlow();
    expect(await screen.findByRole("heading", { level: 1, name: "How do you usually cook?" })).toBeDefined();
    expect(window.localStorage.getItem("pinch:onboardingPending")).toBe("u1");
  });

  it("asks about diets, saving each one on the account, then moves on", async () => {
    renderFlow();
    await screen.findByRole("heading", { level: 1, name: "How do you usually cook?" });
    // Nothing picked: the way on says so.
    expect(screen.getByRole("button", { name: /I cook everything/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Vegetarian/ }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ diets: ["vegetarian"] }));
  });

  it("with a diet picked, the way on is Continue", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, diets: ["vegetarian"] } };
    renderFlow();
    fireEvent.click(await screen.findByRole("button", { name: /^Continue/ }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=avoid");
  });

  it("caps diets at four, like the phone and Settings", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, diets: ["vegan", "keto", "paleo", "low_carb"] } };
    renderFlow();
    await screen.findByText("You can pick up to 4.");
    expect(screen.getByRole("button", { name: /^Vegetarian/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: /^Vegan/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("asks how many they cook for, where 'It varies' keeps each recipe's own count", async () => {
    renderFlow();
    const group = await screen.findByRole("radiogroup", { name: "How many do you usually cook for?" });
    expect(within(group).getByRole("radio", { name: "It varies" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "2" }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ defaultServings: 2 }));
  });

  it("asks about allergies and dislikes with the Settings editor, then shows the sample when there are none", async () => {
    renderFlow("step=avoid");
    await screen.findByRole("heading", { level: 1, name: "Any allergies, or foods you don’t like?" });
    expect(screen.getByRole("heading", { level: 2, name: "Allergies" })).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Step 2 of 4")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("avoid.nothing") }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=fit");
  });

  it("offers a few things they always change, on the same step", async () => {
    const { unmount } = renderFlow("step=avoid");
    const group = await screen.findByRole("group", { name: "Anything you always change?" });
    fireEvent.click(within(group).getByRole("button", { name: "more garlic" }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ tweaks: [{ kind: "more", food: "garlic" }] }));
    unmount();

    // "No allergies or dislikes" would be the wrong thing to press now.
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, tweaks: [{ kind: "more", food: "garlic" }] } };
    renderFlow("step=avoid");
    expect(await screen.findByRole("button", { name: /^Continue/ })).toBeDefined();
    expect(screen.getByRole("button", { name: "more garlic" }).getAttribute("aria-pressed")).toBe("true");
    // Changing an amount isn't a diet: the sample still asks nothing.
    expect(screen.queryByRole("button", { name: "No allergies or dislikes" })).toBeNull();
  });

  it("asks about pets in one row with nothing picked, which costs no extra press (PIN-241)", async () => {
    renderFlow("step=avoid");
    const pets = within(await screen.findByRole("group", { name: "Any pets?" }));
    expect(pets.getAllByRole("button").map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
    expect(screen.getByText("Step 2 of 4")).toBeDefined();
    expect(screen.getByRole("button", { name: i18n.t("avoid.nothing") })).toBeDefined();
    fireEvent.click(pets.getByRole("button", { name: i18n.t("pets.cat") }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ pets: ["cat"] }));
  });

  it("a pet changes no recipe: the way on is Continue, and the sample asks nothing (PIN-241)", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, pets: ["dog"] } };
    const { unmount } = renderFlow("step=avoid");
    fireEvent.click(await screen.findByRole("button", { name: /^Continue/ }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=fit");
    unmount();

    renderFlow("step=fit");
    await screen.findByRole("heading", { level: 1, name: "See a recipe become yours" });
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("putting garlic on the avoid list takes \"more garlic\" away", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, tweaks: [{ kind: "more", food: "garlic" }] } };
    renderFlow("step=avoid");
    fireEvent.click(await screen.findByRole("button", { name: "Garlic" }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ dislikes: ["Garlic"], tweaks: [] }));
  });

  it("with no diet and nothing to avoid, shows the sample for their table and asks nothing", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, defaultServings: 2 } };
    renderFlow("step=fit");
    await screen.findByRole("heading", { level: 1, name: "See a recipe become yours" });
    expect(screen.getByText("Step 3 of 4")).toBeDefined();
    const sample = within(screen.getByTestId("sample-recipe"));
    expect(sample.getByText(/^As posted: for 4\s· in grams$/)).toBeDefined();
    expect(sample.getByText(/^For 2\s· in cups and spoons$/)).toBeDefined();
    expect(sample.getByText("Penne: 2 cups (was 400 g)")).toBeDefined();
    expect(sample.queryByText(/No ingredient to swap/)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Continue/ }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=heard");
    expect(kitchen.state.save).not.toHaveBeenCalled();
  });

  it("with every default kept, claims only the change of measures", async () => {
    renderFlow("step=fit");
    const sample = within(await screen.findByTestId("sample-recipe"));
    expect(sample.getByText("In cups and spoons")).toBeDefined();
    expect(sample.getByText("Heavy cream: 1 cup (was 240 ml)")).toBeDefined();
    // The same in both: shown once, with nothing crossed out.
    expect(sample.getAllByText("4 cloves")).toHaveLength(1);
  });

  it("says so when their answers change no ingredient of the sample", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, allergies: ["sesame"] } };
    renderFlow("step=fit");
    expect(await screen.findByText(/^No ingredient to swap in this one/)).toBeDefined();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("with something to fit, shows it on a sample recipe and asks whether to always do it", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, diets: ["dairy_free"] } };
    const { unmount } = renderFlow("step=avoid");
    expect(await screen.findByText("Step 2 of 4")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("avoid.nothing") }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=fit");
    unmount();

    renderFlow("step=fit");
    await screen.findByRole("heading", { level: 1, name: "Make every recipe yours?" });
    expect(screen.getByText("Step 3 of 4")).toBeDefined();
    expect(screen.getByText("Heavy cream becomes coconut milk. Because you chose dairy-free")).toBeDefined();
    expect(screen.getByText("2 swaps\u00A0· in cups and spoons", { normalizer: (text) => text })).toBeDefined();
    // Nothing is picked for them.
    const choices = screen.getAllByRole("radio");
    expect(choices.map((choice) => choice.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    fireEvent.click(screen.getByRole("radio", { name: /^Make every recipe mine\. Recommended/ }));
    expect(kitchen.state.save).toHaveBeenCalledWith(expect.objectContaining({ autoApplyOnExtract: true }));
    fireEvent.click(screen.getByRole("radio", { name: /^Ask me each time/ }));
    expect(kitchen.state.save).toHaveBeenLastCalledWith(expect.objectContaining({ autoApplyOnExtract: false }));
  });

  it("going on without choosing leaves recipes as posted", async () => {
    kitchen.state = { ...kitchen.state, profile: { ...EMPTY_KITCHEN_PROFILE, dislikes: ["Olives"] } };
    renderFlow("step=fit");
    fireEvent.click(await screen.findByRole("button", { name: /^Continue/ }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=heard");
    expect(kitchen.state.save).not.toHaveBeenCalled();
  });

  it("Back on a step opened directly goes to the one before", async () => {
    renderFlow("step=avoid&next=%2Flist");
    await screen.findByRole("heading", { level: 1, name: "Any allergies, or foods you don’t like?" });
    fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]);
    expect(nav.replace).toHaveBeenCalledWith("/onboarding?next=%2Flist");
  });

  it("one press on how they heard about Pinch answers and finishes", async () => {
    renderFlow("step=heard&next=%2Fadd");
    await screen.findByRole("heading", { level: 1, name: "How did you hear about Pinch?" });
    // The last step's own Skip replaces the top bar's.
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "A friend or family member" }));
    });
    expect(events.heard).toHaveBeenCalledWith({ source: "friend" });
    expect(events.completed).toHaveBeenCalledWith({ locale: "en" });
    expect(account.mark).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith("/add");
    expect(window.localStorage.getItem("pinch:onboardingComplete")).toBe("true");
    expect(window.localStorage.getItem("pinch:onboardingPending")).toBeNull();
  });

  it("Skip for now keeps what was answered and finishes, without a heard-about answer", async () => {
    renderFlow();
    await screen.findByRole("heading", { level: 1, name: "How do you usually cook?" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    });
    expect(events.heard).not.toHaveBeenCalled();
    expect(events.completed).toHaveBeenCalledWith({ locale: "en" });
    expect(account.mark).toHaveBeenCalledTimes(1);
    // Headed for the Library: first the offer to fill the pantry (PIN-181), then the first-recipes picker.
    expect(nav.replace).not.toHaveBeenCalled();
    const ask = await screen.findByRole("dialog", { name: "Fill your pantry in two minutes?" });
    expect(ask).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(nav.replace).toHaveBeenCalledWith("/first-recipes");
  });

  it("Scan my kitchen goes to the scan, and from there to the first recipes", async () => {
    renderFlow();
    await screen.findByRole("heading", { level: 1, name: "How do you usually cook?" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: "Scan my kitchen" }));
    expect(nav.replace).toHaveBeenCalledWith("/pantry/scan?next=%2Ffirst-recipes");
  });

  it("still lets them on when the kitchen profile can't load", async () => {
    kitchen.state = { ...kitchen.state, profile: null, loadFailed: true };
    renderFlow();
    expect(await screen.findByText(/We couldn’t load your kitchen settings/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(kitchen.state.retry).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /I cook everything/ }));
    expect(nav.push).toHaveBeenCalledWith("/onboarding?step=avoid");
  });
});
