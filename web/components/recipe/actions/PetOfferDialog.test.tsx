import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";

import { PetOfferDialog } from "@/components/recipe/actions/PetOfferDialog";
import i18n from "@/lib/i18n";
import { answeredPetOffers } from "@/lib/recipe/petOffer";

const kitchen = vi.hoisted(() => ({ changeKitchen: vi.fn() }));
vi.mock("@/lib/settings/kitchenMemory", () => kitchen);
const showToast = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/toast", () => ({ showToast }));

/** A cook of their own for each test: an answer is also kept in memory. */
let userId = "";

function show() {
  const onClose = vi.fn();
  render(
    <I18nextProvider i18n={i18n}>
      <PetOfferDialog pet="dog" open userId={userId} onClose={onClose} />
    </I18nextProvider>,
  );
  expect(screen.getByRole("heading", { name: i18n.t("pets.offerTitle.dog") })).toBeDefined();
  return onClose;
}

let cooks = 0;
beforeEach(() => {
  userId = `cook-${++cooks}`;
  window.localStorage.clear();
  showToast.mockReset();
  kitchen.changeKitchen.mockReset().mockResolvedValue(undefined);
});

describe("PetOfferDialog (PIN-241)", () => {
  it("Yes adds the pet to the profile, says where to change it, and isn't asked again", async () => {
    const onClose = show();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("pets.offerYes") }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const change = kitchen.changeKitchen.mock.calls[0][1] as (profile: KitchenProfile) => KitchenProfile;
    expect(change({ ...EMPTY_KITCHEN_PROFILE, pets: ["cat"] }).pets).toEqual(["dog", "cat"]);
    expect(showToast).toHaveBeenCalledWith(i18n.t("pets.offerDone", { settings: i18n.t("settings.recipePreferences") }));
    expect(answeredPetOffers(userId)).toEqual(["dog"]);
  });

  it("No saves nothing, and isn't asked again", async () => {
    const onClose = show();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("pets.offerNo") }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(kitchen.changeKitchen).not.toHaveBeenCalled();
    expect(answeredPetOffers(userId)).toEqual(["dog"]);
  });

  it("a yes that couldn't be saved says so, and may be asked another time", async () => {
    kitchen.changeKitchen.mockRejectedValue(new Error("offline"));
    const onClose = show();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("pets.offerYes") }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(i18n.t("pets.saveFailed"), "error"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(answeredPetOffers(userId)).toEqual([]);
  });
});
