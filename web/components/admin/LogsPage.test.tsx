import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import type { ActionLogPage, ActionLogRow } from "@shared/lib/adminActionLog";

import i18n from "@/lib/i18n";

import { LogsPage } from "./LogsPage";

function row(key: string, over: Partial<ActionLogRow> = {}): ActionLogRow {
  return {
    key,
    at: "2026-12-15T10:00:00Z",
    action: "extract",
    status: "full",
    background: false,
    user_id: "u1",
    email: "cook@example.com",
    is_admin: false,
    guest_install_id: null,
    title: null,
    detail: null,
    platform: "tiktok",
    source: null,
    language: null,
    variant: null,
    message: null,
    credits: 1,
    cost_usd: 0.03,
    duration_ms: 4200,
    ...over,
  };
}

const page = (rows: ActionLogRow[], hasMore = false): ActionLogPage => ({
  rows,
  has_more: hasMore,
  next_before: rows.at(-1)?.at ?? null,
  next_before_key: rows.at(-1)?.key ?? null,
});

function show(load: ComponentProps<typeof LogsPage>["load"]) {
  return render(
    <I18nextProvider i18n={i18n}>
      <LogsPage load={load} personSheet={(id) => (id ? <p>Opened {id}</p> : null)} />
    </I18nextProvider>,
  );
}

describe("LogsPage", () => {
  it("lists actions, adds older ones, and starts over on Refresh", async () => {
    const first = page([row("ai:2", { status: "failed", message: "timed out" })], true);
    const load = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(page([row("ai:1", { action: "remix" })]))
      .mockResolvedValueOnce(page([row("ai:3", { action: "translate" })]));
    show(load);
    expect(await screen.findByText("timed out")).toBeDefined();
    expect(load).toHaveBeenCalledWith({ filter: "all", background: false, includeAdmins: false, search: "" });

    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Remix")).toBeDefined();
    expect(load).toHaveBeenLastCalledWith(expect.anything(), first);
    expect(screen.getByText("timed out")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Translation")).toBeDefined();
    expect(screen.queryByText("Remix")).toBeNull();
  });

  it("shows what was blocked, and why", async () => {
    const blocked = {
      reasons: [{ field: "instructions", index: 0, code: "unsafe" }],
      text: [{ field: "instructions", index: 0, text: "Add to crockpot" }],
    } as ActionLogRow["blocked"];
    show(vi.fn().mockResolvedValue(page([row("ai:1", { action: "recipe_edit_check", status: "blocked", blocked })])));
    expect(await screen.findByText("Step 1, unsafe: “Add to crockpot”")).toBeDefined();
  });

  it("asks for background steps only with Everything, and opens a person", async () => {
    const load = vi.fn().mockResolvedValue(page([row("ai:1")]));
    show(load);
    fireEvent.click(await screen.findByRole("button", { name: "cook@example.com" }));
    expect(screen.getByText("Opened u1")).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: "Show background steps" }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ filter: "all", background: true })));
    fireEvent.click(screen.getByRole("button", { name: "Translations" }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ filter: "translate", background: false })));
    expect(screen.queryByRole("checkbox", { name: "Show background steps" })).toBeNull();
  });
});
