import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { hubChipState, type HubChipState } from "@shared/lib/hubFilters";

import { HubChips, HubFilterFields, HubSearch, TreatsLink } from "@/components/hub/HubToolbar";
import i18n from "@/lib/i18n";

const wrap = (ui: React.ReactNode) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);

function Chips() {
  const [state, setState] = useState<HubChipState>({ sort: "popular", quick: [] });
  return <HubChips {...state} narrowed={false} onClearFilters={vi.fn()} onPick={(chip) => setState(hubChipState(chip))} />;
}

function Search() {
  const [value, setValue] = useState("");
  return <HubSearch inputRef={null} value={value} onChange={setValue} />;
}

describe("HubChips", () => {
  it("one is on at a time", () => {
    wrap(<Chips />);
    const pressed = () => screen.getAllByRole("button").filter((chip) => chip.getAttribute("aria-pressed") === "true").map((chip) => chip.textContent);
    expect(pressed()).toEqual(["Popular"]);
    fireEvent.click(screen.getByRole("button", { name: "Quick" }));
    expect(pressed()).toEqual(["Quick"]);
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(pressed()).toEqual(["New"]);
  });

  it("can end with the way to the treats, a link and not one more filter (PIN-243)", () => {
    wrap(
      <HubChips sort="popular" quick={[]} narrowed={false} onClearFilters={vi.fn()} onPick={vi.fn()}>
        <TreatsLink />
      </HubChips>,
    );
    expect(screen.getByRole("link", { name: "Treats for dogs and cats" }).getAttribute("href")).toBe("/hub/treats");
    expect(screen.getAllByRole("button")).toHaveLength(4);
  });
});

describe("HubChips, when filters no chip stands for are on (PIN-262)", () => {
  const chips = (props: Partial<React.ComponentProps<typeof HubChips>>) =>
    wrap(<HubChips sort="popular" quick={[]} narrowed={false} onClearFilters={vi.fn()} onPick={vi.fn()} {...props} />);
  const clear = () => screen.queryByRole("button", { name: "Clear filters" });

  it("offers to clear a tag, a source or a mix, and leaves the keyboard in the row", () => {
    const onClearFilters = vi.fn();
    const { unmount } = chips({ narrowed: true, onClearFilters });
    fireEvent.click(clear()!);
    expect(onClearFilters).toHaveBeenCalledOnce();
    expect(document.activeElement?.textContent).toBe("Popular");
    unmount();
    chips({ quick: ["under30", "veggie"] });
    expect(clear()).not.toBeNull();
  });

  it("offers nothing when the lit chip says it all", () => {
    chips({ quick: ["under30"] });
    expect(clear()).toBeNull();
  });
});

describe("HubFilterFields", () => {
  it("has the toggles, the sort, the source and the tags, and says how the list is sorted", () => {
    const onToggleQuick = vi.fn();
    const onToggleTag = vi.fn();
    const onPlatformChange = vi.fn();
    wrap(
      <HubFilterFields
        quick={["veggie"]}
        onToggleQuick={onToggleQuick}
        sort="newest"
        onSortChange={vi.fn()}
        platform="all"
        onPlatformChange={onPlatformChange}
        layout="grid"
        onLayoutChange={vi.fn()}
        availableTags={["vegan", "quick"]}
        selectedTags={["quick"]}
        onToggleTag={onToggleTag}
        order={["Recipes with your allergies come last."]}
      />,
    );
    expect((screen.getByRole("checkbox", { name: "Vegetarian" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Ready in 30 minutes" }));
    expect(onToggleQuick).toHaveBeenCalledWith("under30");
    expect(screen.getByRole("button", { name: "Newest" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "TikTok" }));
    expect(onPlatformChange).toHaveBeenCalledWith("tiktok");
    fireEvent.click(screen.getByRole("button", { name: "Vegan" }));
    expect(onToggleTag).toHaveBeenCalledWith("vegan");
    expect(screen.getByText("Recipes with your allergies come last.")).toBeDefined();
  });
});

describe("HubSearch", () => {
  it("Escape clears the search", () => {
    wrap(<Search />);
    const input = screen.getByRole("searchbox", { name: "Search the Hub" });
    fireEvent.change(input, { target: { value: "soup" } });
    expect((input as HTMLInputElement).value).toBe("soup");
    fireEvent.keyDown(input, { key: "Escape" });
    expect((input as HTMLInputElement).value).toBe("");
  });
});
