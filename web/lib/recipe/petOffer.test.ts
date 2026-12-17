import { beforeEach, describe, expect, it } from "vitest";

import { EMPTY_KITCHEN_PROFILE } from "@shared/lib/kitchenProfile";

import { answeredPetOffers, petToOffer, rememberPetOffer } from "@/lib/recipe/petOffer";

beforeEach(() => window.localStorage.clear());

describe("the offer to warn about a pet's food (PIN-241)", () => {
  it("follows a remix for a pet the profile doesn't have, once per pet", () => {
    expect(petToOffer("dog_friendly", EMPTY_KITCHEN_PROFILE, [])).toBe("dog");
    expect(petToOffer("cat_friendly", { ...EMPTY_KITCHEN_PROFILE, pets: ["dog"] }, ["dog"])).toBe("cat");
    expect(petToOffer("dog_friendly", { ...EMPTY_KITCHEN_PROFILE, pets: ["dog"] }, [])).toBeNull();
    expect(petToOffer("dog_friendly", EMPTY_KITCHEN_PROFILE, ["dog"])).toBeNull();
    expect(petToOffer("vegan", EMPTY_KITCHEN_PROFILE, [])).toBeNull();
    expect(petToOffer("custom", EMPTY_KITCHEN_PROFILE, [])).toBeNull();
  });

  it("keeps the answers of each account apart, and shrugs off broken storage", () => {
    rememberPetOffer("cook-a", "cat");
    rememberPetOffer("cook-a", "cat");
    expect(answeredPetOffers("cook-a")).toEqual(["cat"]);
    expect(answeredPetOffers("cook-b")).toEqual([]);
    window.localStorage.setItem("pinch:petOfferAnswered:cook-b", "{oops");
    expect(answeredPetOffers("cook-b")).toEqual([]);
  });
});
