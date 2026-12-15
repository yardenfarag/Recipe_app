import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubFitStatus } from "@shared/lib/hubFit";

import { useHoldHubFit, useHubFitted } from "@/lib/hub/useHubFit";

const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    listeners,
    now: null as string | null,
    release: vi.fn(),
    fits: {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      status: () => store.now,
      take: vi.fn(() => {
        store.now = null;
        for (const listener of [...listeners]) listener();
      }),
      hold: vi.fn(() => store.release),
    },
  };
});
vi.mock("@shared/lib/hubFit", () => ({ hubFitsFor: () => store.fits }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const become = (status: HubFitStatus | null) =>
  act(() => {
    store.now = status;
    for (const listener of [...store.listeners]) listener();
  });

beforeEach(() => {
  store.now = null;
  store.fits.take.mockClear();
  store.fits.hold.mockClear();
  store.release.mockClear();
});

describe("a recipe page while its recipe is made theirs (PIN-233)", () => {
  it("says what is going on, and takes the result once, as news", () => {
    const onFitted = vi.fn();
    const { result } = renderHook(() => useHubFitted("r1", true, onFitted));
    become("checking");
    expect(result.current.fitting).toBe("checking");
    become("working");
    expect(result.current.fitting).toBe("working");
    become("saving");
    expect(result.current.fitting).toBe("working");
    become("done");
    expect(onFitted).toHaveBeenCalledExactlyOnceWith(true);
    expect(store.fits.take).toHaveBeenCalledWith("r1");
    expect(result.current).toMatchObject({ fitting: null, fitted: true });
  });

  it("knows when it was done before the page opened, and waits until the page is ready", () => {
    store.now = "done";
    const onFitted = vi.fn();
    const { rerender, result } = renderHook(({ ready }) => useHubFitted("r1", ready, onFitted), { initialProps: { ready: false } });
    expect(onFitted).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(onFitted).toHaveBeenCalledExactlyOnceWith(false);
    expect(result.current.fitted).toBe(true);
  });

  it("holds the recipe while something is open over it", () => {
    const { rerender, unmount } = renderHook(({ on }) => useHoldHubFit("r1", on), { initialProps: { on: false } });
    expect(store.fits.hold).not.toHaveBeenCalled();
    rerender({ on: true });
    expect(store.fits.hold).toHaveBeenCalledWith("r1");
    rerender({ on: false });
    expect(store.release).toHaveBeenCalledTimes(1);
    rerender({ on: true });
    unmount();
    expect(store.release).toHaveBeenCalledTimes(2);
  });
});
