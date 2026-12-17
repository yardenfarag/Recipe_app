import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, it, vi } from "vitest";

import type { Recipe } from "@shared/types/recipe";

import { AddDishDialog } from "@/components/events/AddDishDialog";
import i18n from "@/lib/i18n";

const recipe = (id: string, title: string, extra: Partial<Recipe> = {}) =>
  ({ id, title, servings: 2, ingredients: [], instructions: [], ...extra }) as unknown as Recipe;

it("never offers a treat for a pet as a dish (PIN-243)", () => {
  render(
    <I18nextProvider i18n={i18n}>
      <AddDishDialog
        open
        onOpenChange={vi.fn()}
        recipes={[recipe("r1", "Beef Ragu"), recipe("r2", "Dog biscuits", { treat_for: ["dog"] })]}
        language="en"
        onAdd={vi.fn()}
      />
    </I18nextProvider>,
  );
  expect(screen.getByText("Beef Ragu")).toBeDefined();
  expect(screen.queryByText("Dog biscuits")).toBeNull();
});
