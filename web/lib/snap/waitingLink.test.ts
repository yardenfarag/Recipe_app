import { beforeEach, describe, expect, it } from "vitest";

import { forgetWaitingLink, readWaitingLink, rememberWaitingLink, WAITING_LINK_MS } from "@/lib/snap/waitingLink";

const link = { url: "https://example.com/soup", intent: "invent" as const };

describe("the link waiting for credits", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("comes back with its mode, until it is forgotten", () => {
    rememberWaitingLink("user-1", link);
    expect(readWaitingLink("user-1")).toEqual(link);
    forgetWaitingLink();
    expect(readWaitingLink("user-1")).toBeNull();
  });

  it("is only for the account that left it, and only for a while", () => {
    rememberWaitingLink("user-1", link, 1_000);
    expect(readWaitingLink("user-2", 1_000)).toBeNull();
    expect(readWaitingLink("user-1", 1_000 + WAITING_LINK_MS)).toEqual(link);
    expect(readWaitingLink("user-1", 1_001 + WAITING_LINK_MS)).toBeNull();
  });

  it("ignores anything else in its place", () => {
    window.sessionStorage.setItem("pinch.snapWaitingLink", "{broken");
    expect(readWaitingLink("user-1")).toBeNull();
    window.sessionStorage.setItem("pinch.snapWaitingLink", '{"userId":"user-1"}');
    expect(readWaitingLink("user-1")).toBeNull();
  });
});
