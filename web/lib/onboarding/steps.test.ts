import { describe, expect, it } from "vitest";

import { nextStep, parseOnboardingStep, previousStep, stepPath } from "./steps";

describe("onboarding steps", () => {
  it("reads the step from the address, starting at the first", () => {
    expect(parseOnboardingStep("avoid")).toBe("avoid");
    expect(parseOnboardingStep("fit")).toBe("fit");
    expect(parseOnboardingStep("heard")).toBe("heard");
    expect(parseOnboardingStep(null)).toBe("diet");
    expect(parseOnboardingStep("look")).toBe("diet");
  });

  it("goes diet, avoid, fit, heard for everyone, and back the same way", () => {
    expect(nextStep("diet")).toBe("avoid");
    expect(nextStep("avoid")).toBe("fit");
    expect(nextStep("fit")).toBe("heard");
    expect(nextStep("heard")).toBeNull();
    expect(previousStep("heard")).toBe("fit");
    expect(previousStep("fit")).toBe("avoid");
    expect(previousStep("diet")).toBeNull();
  });

  it("keeps next in each step's address", () => {
    expect(stepPath("diet", "/")).toBe("/onboarding");
    expect(stepPath("avoid", "/")).toBe("/onboarding?step=avoid");
    expect(stepPath("heard", "/add")).toBe("/onboarding?step=heard&next=%2Fadd");
  });
});
