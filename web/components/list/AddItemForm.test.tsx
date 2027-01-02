import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { linesForName, shoppingLines } from "@shared/lib/shopping/lines";
import type { ShoppingListItem } from "@shared/types/shoppingList";

import { AddItemForm } from "@/components/list/AddItemForm";
import i18n from "@/lib/i18n";

const milk: ShoppingListItem = {
  id: "m1",
  name: "Milk",
  quantity: null,
  unit: null,
  checked: false,
  created_at: "2026-11-01T00:00:00.000Z",
  updated_at: "2026-11-01T00:00:00.000Z",
};

function renderForm(onAdd = vi.fn().mockResolvedValue(undefined), items: ShoppingListItem[] = []) {
  const options = { language: "en" };
  const linesFor = (name: string) => linesForName(name, items, shoppingLines(items, options), options);
  render(
    <I18nextProvider i18n={i18n}>
      <AddItemForm linesFor={linesFor} onAdd={onAdd} />
    </I18nextProvider>,
  );
  return onAdd;
}

const nameField = () => screen.getByRole("textbox", { name: "Item name" });

describe("AddItemForm", () => {
  it("Enter adds the item with its amount and empties the fields", async () => {
    const onAdd = renderForm();
    fireEvent.change(nameField(), { target: { value: "  lemons " } });
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity" }), { target: { value: "3" } });
    fireEvent.submit(nameField().closest("form")!);
    expect(onAdd).toHaveBeenCalledWith("lemons", 3, null);
    expect((nameField() as HTMLInputElement).value).toBe("");
  });

  it("asks for a name, and for a positive amount", () => {
    const onAdd = renderForm();
    fireEvent.submit(nameField().closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Enter what you need to buy.");
    fireEvent.change(nameField(), { target: { value: "eggs" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity" }), { target: { value: "zero" } });
    fireEvent.submit(nameField().closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Quantity must be a positive number.");
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("says so while typing something already on the list, by the name it has there", () => {
    renderForm(undefined, [milk, { ...milk, id: "s1", name: "Fine sea salt" }]);
    fireEvent.change(nameField(), { target: { value: "milk " } });
    expect(screen.getByText("Already on your list: Milk")).toBeDefined();
    fireEvent.change(nameField(), { target: { value: "salt" } });
    expect(screen.getByText("Already on your list: Fine sea salt")).toBeDefined();
  });

  it("gives back what was typed if adding fails", async () => {
    renderForm(vi.fn().mockRejectedValue(new Error("offline")));
    fireEvent.change(nameField(), { target: { value: "bread" } });
    fireEvent.submit(nameField().closest("form")!);
    await vi.waitFor(() => expect((nameField() as HTMLInputElement).value).toBe("bread"));
  });
});
