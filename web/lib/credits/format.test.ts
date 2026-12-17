import { describe, expect, it } from "vitest";

import { formatCount, formatPercent, formatUsd } from "@/lib/credits/format";

describe("credit formatting", () => {
  it("writes dollar prices the way the language does", () => {
    expect(formatUsd(4.99, "en")).toBe("$4.99");
    expect(formatUsd(0.0799, "en")).toBe("$0.08");
    // Spanish puts the decimal comma first and the currency after.
    expect(formatUsd(4.99, "es")).toMatch(/^4,99\s?US\$$/);
    expect(formatPercent(0.59, "en")).toBe("59%");
    expect(formatCount(1234, "en")).toBe("1,234");
  });
});
