import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import type { FailedImport } from "@shared/lib/failedImports";
import type { OwnRecipeDetail } from "@shared/lib/supabase/adminFailedImports";

import i18n from "@/lib/i18n";

import { FailedImportsPage } from "./FailedImportsPage";
import { SendRecipeSheet } from "./SendRecipeSheet";

const row: FailedImport = {
  id: "case-1",
  user_id: "u1",
  email: "cook@example.com",
  is_admin: false,
  url: "https://www.instagram.com/reel/DhM/",
  platform: "instagram",
  failure_code: "instagram_age_restricted",
  error_message: null,
  language: "he",
  tries: 7,
  first_failed_at: "2026-12-27T18:00:00Z",
  last_failed_at: "2026-12-27T18:20:00Z",
  status: "open",
  closed_at: null,
  recipe_id: null,
  recipe_title: null,
  message_id: null,
  seen_at: null,
  clicked_at: null,
};
const recipe: OwnRecipeDetail = {
  id: "r1",
  title: "Honey cake",
  image_url: null,
  created_at: "2026-12-28T08:00:00Z",
  servings: 8,
  ingredients: [{ name: "honey", quantity: 1, unit: "cup" }],
  instructions: [{ step: 1, text: "Mix it all." }],
  titles: { he: "עוגת דבש" },
};

const wrap = (node: ReactElement) => render(<I18nextProvider i18n={i18n}>{node}</I18nextProvider>);

describe("FailedImportsPage", () => {
  it("lists who is waiting, sets one aside, and shows the closed ones", async () => {
    const load = vi.fn(async ({ open }: { open: boolean }) => (open ? [row] : [{ ...row, status: "sent" as const, recipe_title: "Honey cake" }]));
    const dismiss = vi.fn(async () => {});
    wrap(<FailedImportsPage load={load} dismiss={dismiss} />);
    expect(await screen.findByText("cook@example.com")).toBeDefined();
    expect(screen.getByText("Instagram limits this post by age")).toBeDefined();
    expect(screen.getByRole("link").getAttribute("href")).toBe(row.url);

    fireEvent.click(screen.getByRole("button", { name: "Set aside, cook@example.com" }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith("case-1", true));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(await screen.findByText("Sent, not seen yet")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Send a recipe/ })).toBeNull();
  });
});

describe("SendRecipeSheet", () => {
  function open(send: (...args: unknown[]) => Promise<string>) {
    const onSent = vi.fn();
    const api = { list: vi.fn(async () => [recipe]), read: vi.fn(async () => recipe), send: send as never };
    wrap(<SendRecipeSheet row={row} onClose={() => {}} onSent={onSent} api={api} />);
    return onSent;
  }
  async function pickAndEdit() {
    expect((screen.getByRole("button", { name: "Add recipe and send message" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: /Honey cake/ }));
    const text = (await screen.findByLabelText("Text (Hebrew)")) as HTMLTextAreaElement;
    expect(text.value).toContain("עוגת דבש");
    fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: "We found it" } });
    fireEvent.click(screen.getByRole("button", { name: "Add recipe and send message" }));
    return within(await screen.findByRole("dialog", { name: "Add the recipe and send the message?" }));
  }

  it("sends nothing until it is confirmed, then exactly the words on screen", async () => {
    const send = vi.fn(async () => "copy");
    const onSent = open(send);
    const confirm = await pickAndEdit();
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(confirm.getByRole("button", { name: "Add and send" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("case-1", "r1", expect.objectContaining({ en: expect.objectContaining({ title: "We found it" }) }));
  });

  it("says why it was refused and stays open", async () => {
    const onSent = open(async () => {
      throw { message: "case_closed" };
    });
    fireEvent.click((await pickAndEdit()).getByRole("button", { name: "Add and send" }));
    expect(await screen.findByText(/already closed/)).toBeDefined();
    expect(onSent).not.toHaveBeenCalled();
  });
});
