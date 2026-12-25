import { describe, expect, it } from "vitest";

import {
  DEFAULT_HUB_FILTERS,
  hubAddressQuery,
  hubFilterCount,
  hubFiltersFromAddress,
  lastHubHref,
  lastTreatsHref,
  petFromAddress,
  rememberHubQuery,
  rememberTreats,
  treatsHref,
} from "@/lib/hub/hubAddress";

describe("hub address", () => {
  it("reads the filters, ignoring values it doesn't know", () => {
    const filters = hubFiltersFromAddress(new URLSearchParams("q=pasta&source=youtube&sort=newest&tag=vegan,quick&tag=quick&quick=veggie,nope"));
    expect(filters).toEqual({ search: "pasta", platform: "youtube", sort: "newest", tags: ["vegan", "quick"], quick: ["veggie"] });
    expect(hubFiltersFromAddress(new URLSearchParams("sort=protein&quick=highProtein"))).toEqual({ ...DEFAULT_HUB_FILTERS, sort: "protein", quick: ["highProtein"] });
    expect(hubFiltersFromAddress(new URLSearchParams("source=myspace&sort=oldest"))).toEqual(DEFAULT_HUB_FILTERS);
  });

  it("writes only what differs from the plain Hub, and reads back the same", () => {
    expect(hubAddressQuery(DEFAULT_HUB_FILTERS)).toBe("");
    const filters = { search: " soup ", platform: "tiktok" as const, sort: "newest" as const, tags: ["vegan", "dinner"], quick: ["under30" as const] };
    const query = hubAddressQuery(filters);
    expect(query).toBe("?q=soup&source=tiktok&sort=newest&quick=under30&tag=vegan%2Cdinner");
    expect(hubFiltersFromAddress(new URLSearchParams(query))).toEqual({ ...filters, search: "soup" });
  });

  it("counts source, sort, tags and quick filters, but not the search", () => {
    expect(hubFilterCount({ ...DEFAULT_HUB_FILTERS, ...{ search: "soup" } })).toBe(0);
    expect(hubFilterCount({ platform: "web", sort: "newest", tags: ["x", "y"], quick: ["veggie"] })).toBe(5);
  });

  it("Back to Hub returns to the last list's filters", () => {
    rememberHubQuery("?q=soup");
    expect(lastHubHref()).toBe("/hub?q=soup");
    rememberHubQuery("");
    expect(lastHubHref()).toBe("/hub");
  });
});

describe("the treats' address (PIN-243)", () => {
  it("holds one pet, or none for both, and nothing else", () => {
    expect(petFromAddress(new URLSearchParams("pet=dog"))).toBe("dog");
    expect(petFromAddress(new URLSearchParams("pet=hamster"))).toBeNull();
    expect(treatsHref("cat")).toBe("/hub/treats?pet=cat");
    expect(treatsHref(null)).toBe("/hub/treats");
  });

  it("the way back from a treat returns to the same pet", () => {
    rememberTreats("cat");
    expect(lastTreatsHref()).toBe("/hub/treats?pet=cat");
    rememberTreats(null);
    expect(lastTreatsHref()).toBe("/hub/treats");
  });
});
