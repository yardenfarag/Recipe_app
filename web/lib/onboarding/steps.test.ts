import { describe, expect, it } from "vitest";

import { EMPTY_KITCHEN_PROFILE } from "@shared/lib/kitchenProfile";

import { hasSomethingToApply, nextStep, parseOnboardingStep, previousStep, stepPath, stepsFor } from "./steps";

describe("onboarding steps", () => {
  it("reads the step from the address, starting at the first", () => {
    expect(parseOnboardingStep("avoid")).toBe("avoid");
    expect(parseOnboardingStep("heard")).toBe("heard");
    expect(parseOnboardingStep(null)).toBe("diet");
    expect(parseOnboardingStep("look")).toBe("diet");
  });

  it("goes diet, avoid, heard for someone who eats everything", () => {
    const steps = stepsFor(EMPTY_KITCHEN_PROFILE, "diet");
    expect(steps).toEqual(["diet", "avoid", "heard"]);
    expect(stepsFor(null, "avoid")).toEqual(steps);
    expect(nextStep("diet", steps)).toBe("avoid");
    expect(nextStep("avoid", steps)).toBe("heard");
    expect(nextStep("heard", steps)).toBeNull();
    expect(previousStep("heard", steps)).toBe("avoid");
    expect(previousStep("diet", steps)).toBeNull();
  });

  it("asks whether to fit every recipe once there is something to fit, and counts it", () => {
    const steps = stepsFor({ ...EMPTY_KITCHEN_PROFILE, diets: ["vegan"] }, "avoid");
    expect(steps).toEqual(["diet", "avoid", "fit", "heard"]);
    expect(nextStep("avoid", steps)).toBe("fit");
    expect(previousStep("heard", steps)).toBe("fit");
    // Cooking for two is not something to change an ingredient for.
    expect(stepsFor({ ...EMPTY_KITCHEN_PROFILE, defaultServings: 2 }, "avoid")).not.toContain("fit");
    // Opened by its address while the profile loads: the step on screen is always counted.
    expect(stepsFor(null, "fit")).toHaveLength(4);
  });

  it("keeps next in each step's address", () => {
    expect(stepPath("diet", "/")).toBe("/onboarding");
    expect(stepPath("avoid", "/")).toBe("/onboarding?step=avoid");
    expect(stepPath("heard", "/add")).toBe("/onboarding?step=heard&next=%2Fadd");
  });

  it("offers auto-adapt only once there is something to adapt for", () => {
    expect(hasSomethingToApply(EMPTY_KITCHEN_PROFILE)).toBe(false);
    expect(hasSomethingToApply({ ...EMPTY_KITCHEN_PROFILE, diets: ["vegan"] })).toBe(true);
    expect(hasSomethingToApply({ ...EMPTY_KITCHEN_PROFILE, dislikes: ["olives"] })).toBe(true);
    expect(hasSomethingToApply({ ...EMPTY_KITCHEN_PROFILE, allergies: ["peanuts"] })).toBe(true);
  });
});
