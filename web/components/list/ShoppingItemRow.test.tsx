import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { shoppingLines, type ShoppingLine } from "@shared/lib/shopping/lines";
import type { ShoppingListItem } from "@shared/types/shoppingList";

import { ShoppingItemRow, type ShoppingItemRowProps } from "@/components/list/ShoppingItemRow";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const row: ShoppingListItem = {
  id: "m1",
  name: "milk",
  quantity: 2,
  unit: "cup",
  checked: false,
  created_at: "2026-11-01T00:00:00.000Z",
  updated_at: "2026-11-01T00:00:00.000Z",
};
const lineOf = (...items: ShoppingListItem[]): ShoppingLine => shoppingLines(items, { language: "en" })[0];
const milk = lineOf(row);

function renderRow(overrides: Partial<ShoppingItemRowProps> = {}) {
  const props: ShoppingItemRowProps = {
    line: milk,
    language: "en",
    onToggle: vi.fn(),
    onSave: vi.fn(),
    onRemove: vi.fn(),
    onKeepAtHome: vi.fn(),
    onCombine: vi.fn(),
    onOriginals: vi.fn(),
    onMove: vi.fn(),
    checkboxRef: vi.fn(),
    ...overrides,
  };
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <ul>
          <ShoppingItemRow {...props} />
        </ul>
      </TooltipProvider>
    </I18nextProvider>,
  );
  return props;
}

describe("ShoppingItemRow", () => {
  it("shows who else in the household added it, and reads it out with the item", () => {
    renderRow({ addedBy: { displayName: "Avi", avatarUrl: null } });
    expect(screen.getByRole("checkbox", { name: "milk, 2 cups, Added by Avi" })).toBeDefined();
    expect(screen.getByTestId("added-by").textContent).toBe("A");
  });

  it("shows no one when I added it", () => {
    renderRow({ addedBy: null });
    expect(screen.queryByTestId("added-by")).toBeNull();
  });

  it("is a checkbox named with the item and its amount, and clicking checks it off", () => {
    const props = renderRow();
    const box = screen.getByRole("checkbox", { name: "milk, 2 cups" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box);
    expect(props.onToggle).toHaveBeenCalledWith(milk);
  });

  it("moves with the arrows and removes with Delete", () => {
    const props = renderRow();
    const box = screen.getByRole("checkbox");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "End" });
    expect(props.onMove).toHaveBeenNthCalledWith(1, milk, "next");
    expect(props.onMove).toHaveBeenNthCalledWith(2, milk, "previous");
    expect(props.onMove).toHaveBeenNthCalledWith(3, milk, "last");
    fireEvent.keyDown(box, { key: "Delete" });
    expect(props.onRemove).toHaveBeenCalledWith(milk);
  });

  it("E edits in place: Enter saves the new name and amount", async () => {
    const props = renderRow();
    fireEvent.keyDown(screen.getByRole("checkbox"), { key: "e" });
    const name = screen.getByRole("textbox", { name: "Item name" });
    fireEvent.change(name, { target: { value: "oat milk" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity" }), { target: { value: "1,5" } });
    fireEvent.submit(name.closest("form")!);
    await vi.waitFor(() => expect(props.onSave).toHaveBeenCalledWith(milk, { name: "oat milk", quantity: 1.5, unit: "cup" }));
    await vi.waitFor(() => expect(screen.getByRole("checkbox")).toBeDefined());
  });

  it("Escape leaves the edit without saving", () => {
    const props = renderRow();
    fireEvent.click(screen.getByRole("button", { name: "Edit milk" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Item name" }), { key: "Escape" });
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox")).toBeDefined();
  });

  it("refuses an amount that is not a positive number", () => {
    const props = renderRow();
    fireEvent.click(screen.getByRole("button", { name: "Edit milk" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity" }), { target: { value: "-2" } });
    fireEvent.submit(screen.getByRole("textbox", { name: "Item name" }).closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Quantity must be a positive number.");
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("offers to combine with a line that may be the same thing, and to keep it at home", () => {
    const line = { ...milk, alike: ["m2"] };
    const props = renderRow({ line });
    fireEvent.click(screen.getByRole("button", { name: "Also listed · 2" }));
    expect(props.onCombine).toHaveBeenCalledWith(line);
    fireEvent.click(screen.getByRole("button", { name: /Keep milk in the pantry/ }));
    expect(props.onKeepAtHome).toHaveBeenCalledWith(line);
  });

  it("has the same actions in the menu a phone shows instead of the buttons", async () => {
    const props = renderRow();
    const open = async () => {
      fireEvent.keyDown(screen.getByRole("button", { name: "More for milk" }), { key: "Enter" });
      await screen.findByRole("menu");
    };
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: /^I keep this/ }));
    expect(props.onKeepAtHome).toHaveBeenCalledWith(milk);
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(props.onRemove).toHaveBeenCalledWith(milk);
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(screen.getByRole("textbox", { name: "Item name" })).toBeDefined();
  });

  it("a checked item is shown as checked and has no 'have at home' button", () => {
    renderRow({ line: lineOf({ ...row, checked: true }) });
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("button", { name: /Keep milk in the pantry/ })).toBeNull();
  });

  it("says how many recipes a line came from, and opens them", () => {
    const line = lineOf({ ...row, name: "milk, cold", sourceRecipeIds: ["r1"] }, { ...row, id: "m2", sourceRecipeIds: ["r2"] });
    const props = renderRow({ line });
    expect(screen.getByRole("checkbox").getAttribute("aria-label")).toBe("milk, 4 cups, From 2 recipes");
    fireEvent.click(screen.getByRole("button", { name: "milk: From 2 recipes" }));
    expect(props.onOriginals).toHaveBeenCalledWith(line);
  });

  it("shows the original name of a shortened one on request, and doesn't save the short one over it", async () => {
    const line = lineOf({ ...row, name: "milk, cold", sourceRecipeIds: ["r1"] });
    const props = renderRow({ line });
    fireEvent.click(screen.getByRole("button", { name: "Original name" }));
    expect(props.onOriginals).toHaveBeenCalledWith(line);
    fireEvent.click(screen.getByRole("button", { name: "Edit milk" }));
    fireEvent.submit(screen.getByRole("textbox", { name: "Item name" }).closest("form")!);
    await vi.waitFor(() => expect(props.onSave).toHaveBeenCalledWith(line, {}));
  });
});
