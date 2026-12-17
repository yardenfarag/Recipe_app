import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PetKey } from "@shared/lib/petFoods";

import { resetPetTreats, usePetTreats, usePetTreatsAvailable } from "@/lib/hub/usePetTreats";

const hub = vi.hoisted(() => ({ fetchPetTreats: vi.fn(), petTreatsAvailable: vi.fn() }));
vi.mock("@shared/lib/supabase/cookingHub", () => hub);
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "he", setLanguage: vi.fn() }) }));

const cards = (...ids: string[]) => ids.map((id) => ({ id }));
const idsOf = (list: { id: string }[] | null) => list?.map((card) => card.id);

beforeEach(() => {
  resetPetTreats();
  hub.fetchPetTreats.mockReset().mockResolvedValue({ cards: cards("a"), hasMore: false });
  hub.petTreatsAvailable.mockReset().mockResolvedValue(true);
});

describe("usePetTreats (PIN-243)", () => {
  it("reads each pet's list in the app's language, and shows one already read at once", async () => {
    hub.fetchPetTreats.mockImplementation(async ({ pet }: { pet: PetKey | null }) => ({ cards: cards(pet ?? "all"), hasMore: false }));
    const { result, rerender } = renderHook(({ pet }) => usePetTreats(pet), { initialProps: { pet: null as PetKey | null } });
    expect(result.current.cards).toBeNull();
    await waitFor(() => expect(idsOf(result.current.cards)).toEqual(["all"]));
    expect(hub.fetchPetTreats).toHaveBeenCalledWith({ pet: null, language: "he", limit: 40 });

    rerender({ pet: "dog" });
    // The other pet's cards never show under this one.
    expect(result.current.cards).toBeNull();
    await waitFor(() => expect(idsOf(result.current.cards)).toEqual(["dog"]));
    rerender({ pet: null });
    expect(idsOf(result.current.cards)).toEqual(["all"]);
    await act(async () => undefined);
  });

  it("adds the next page without repeating a card that moved", async () => {
    hub.fetchPetTreats.mockResolvedValueOnce({ cards: cards("a", "b"), hasMore: true }).mockResolvedValueOnce({ cards: cards("b", "c"), hasMore: false });
    const { result } = renderHook(() => usePetTreats("cat"));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(() => result.current.loadMore());
    expect(hub.fetchPetTreats).toHaveBeenLastCalledWith({ pet: "cat", language: "he", offset: 2, limit: 40 });
    expect(idsOf(result.current.cards)).toEqual(["a", "b", "c"]);
    expect(result.current.hasMore).toBe(false);
  });

  it("tries again what failed: the list, or the next page, keeping the cards", async () => {
    hub.fetchPetTreats.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePetTreats(null));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.cards).toBeNull();

    hub.fetchPetTreats.mockResolvedValueOnce({ cards: cards("a"), hasMore: true });
    act(() => result.current.retry());
    await waitFor(() => expect(idsOf(result.current.cards)).toEqual(["a"]));
    expect(result.current.failed).toBe(false);

    hub.fetchPetTreats.mockRejectedValueOnce(new Error("offline"));
    await act(() => result.current.loadMore());
    expect(result.current.failed).toBe(true);
    expect(idsOf(result.current.cards)).toEqual(["a"]);

    hub.fetchPetTreats.mockResolvedValueOnce({ cards: cards("b"), hasMore: false });
    await act(async () => result.current.retry());
    expect(idsOf(result.current.cards)).toEqual(["a", "b"]);
    expect(result.current.failed).toBe(false);
  });
});

describe("usePetTreatsAvailable (PIN-243)", () => {
  it("remembers a yes, and asks again after a no", async () => {
    hub.petTreatsAvailable.mockResolvedValueOnce(false);
    const first = renderHook(() => usePetTreatsAvailable());
    await act(async () => undefined);
    expect(first.result.current).toBe(false);
    first.unmount();

    const second = renderHook(() => usePetTreatsAvailable());
    await waitFor(() => expect(second.result.current).toBe(true));
    second.unmount();

    expect(renderHook(() => usePetTreatsAvailable()).result.current).toBe(true);
    expect(hub.petTreatsAvailable).toHaveBeenCalledTimes(2);
  });
});
