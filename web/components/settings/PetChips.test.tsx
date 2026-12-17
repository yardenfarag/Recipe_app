import { fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";

import { PetChips } from "@/components/settings/PetChips";
import i18n from "@/lib/i18n";

const wrap = (profile: KitchenProfile) => {
  const onChange = vi.fn();
  render(
    <I18nextProvider i18n={i18n}>
      <PetChips profile={profile} onChange={onChange} label="Any pets?" />
    </I18nextProvider>,
  );
  return { onChange, group: within(screen.getByRole("group", { name: "Any pets?" })) };
};

describe("PetChips (PIN-241)", () => {
  it("starts with nothing picked, and adds a pet without touching the rest", () => {
    const profile: KitchenProfile = { ...EMPTY_KITCHEN_PROFILE, diets: ["vegan"] };
    const { onChange, group } = wrap(profile);
    expect(group.getAllByRole("button").map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
    fireEvent.click(group.getByRole("button", { name: i18n.t("pets.dog") }));
    expect(onChange).toHaveBeenCalledWith({ ...profile, pets: ["dog"] });
  });

  it("takes a pet off again", () => {
    const { onChange, group } = wrap({ ...EMPTY_KITCHEN_PROFILE, pets: ["dog", "cat"] });
    fireEvent.click(group.getByRole("button", { name: i18n.t("pets.dog") }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ pets: ["cat"] }));
  });
});
