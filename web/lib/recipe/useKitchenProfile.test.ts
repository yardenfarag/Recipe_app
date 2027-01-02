import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";
import { forgetPerUser } from "@shared/lib/perUser";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn(), log: vi.fn(), user: { id: "u1" } as { id: string } | null }));
vi.mock("@shared/lib/supabase/kitchen", () => ({ fetchCloudKitchenProfile: mocks.fetch, saveCloudKitchenProfile: mocks.save }));
vi.mock("@/lib/activity/activityLog", () => ({ logKitchenChanges: mocks.log }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: mocks.user }) }));

import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { changeKitchen, rememberKitchen } from "@/lib/settings/kitchenMemory";

const forTwo: KitchenProfile = { ...EMPTY_KITCHEN_PROFILE, defaultServings: 2 };

beforeEach(() => {
  forgetPerUser();
  mocks.fetch.mockReset().mockResolvedValue(forTwo);
  mocks.save.mockReset().mockResolvedValue(undefined);
  mocks.log.mockReset();
  mocks.user = { id: "u1" };
});

describe("useKitchenProfile", () => {
  it("loads once, then is there at once for the next page", async () => {
    const first = renderHook(() => useKitchenProfile());
    renderHook(() => useKitchenProfile());
    expect(first.result.current).toMatchObject({ profile: null, known: false, failed: false });
    await waitFor(() => expect(first.result.current).toMatchObject({ profile: forTwo, known: true, failed: false }));
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(renderHook(() => useKitchenProfile()).result.current).toMatchObject({ profile: forTwo, known: true, failed: false });
  });

  it("is empty but not known when it can't be read", async () => {
    mocks.fetch.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useKitchenProfile());
    await waitFor(() => expect(result.current).toMatchObject({ profile: EMPTY_KITCHEN_PROFILE, known: false, failed: true }));
  });

  it("tells a failed read from one still under way, and can try again", async () => {
    mocks.fetch.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useKitchenProfile());
    expect(result.current.failed).toBe(false);
    await waitFor(() => expect(result.current.failed).toBe(true));
    await act(async () => expect(await result.current.retry()).toBe(false));
    expect(result.current.failed).toBe(true);
    mocks.fetch.mockResolvedValue(forTwo);
    await act(async () => expect(await result.current.retry()).toBe(true));
    expect(result.current).toMatchObject({ profile: forTwo, known: true, failed: false });
  });

  it("says it wasn't read when there is no answer after three seconds, until one comes", async () => {
    let answer: (profile: KitchenProfile) => void = () => undefined;
    mocks.fetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useKitchenProfile());
    expect(result.current.failed).toBe(false);
    await waitFor(() => expect(result.current.failed).toBe(true), { timeout: 4000 });
    await act(async () => answer(forTwo));
    expect(result.current).toMatchObject({ profile: forTwo, known: true, failed: false });
  });

  it("never shows one account's answers to another", async () => {
    const { result, rerender } = renderHook(() => useKitchenProfile());
    await waitFor(() => expect(result.current.known).toBe(true));
    mocks.fetch.mockImplementation(() => new Promise(() => undefined));
    mocks.user = { id: "u2" };
    rerender();
    expect(result.current).toMatchObject({ profile: null, known: false, failed: false });
    mocks.user = null;
    rerender();
    expect(result.current).toMatchObject({ profile: null, known: false, failed: false });
  });

  it("a save made while it was being read wins", async () => {
    let answer: (profile: KitchenProfile) => void = () => undefined;
    mocks.fetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useKitchenProfile());
    act(() => rememberKitchen("u1", { ...forTwo, defaultServings: 6 }));
    await act(async () => answer(forTwo));
    expect(result.current.profile?.defaultServings).toBe(6);
  });

  it("changes the account's own copy, shows it, and logs what changed", async () => {
    const { result } = renderHook(() => useKitchenProfile());
    await waitFor(() => expect(result.current.known).toBe(true));
    const onAccount = { ...forTwo, dislikes: ["olives"] };
    mocks.fetch.mockResolvedValue(onAccount);
    await act(() => changeKitchen("u1", (profile) => ({ ...profile, autoApplyOnExtract: true })));
    const next = { ...onAccount, autoApplyOnExtract: true };
    expect(mocks.save).toHaveBeenCalledWith("u1", next);
    expect(result.current.profile).toEqual(next);
    expect(mocks.log).toHaveBeenCalledWith(onAccount, next);
  });
});
