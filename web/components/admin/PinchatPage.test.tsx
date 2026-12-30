import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import type { ChatOverview, ChatReport } from "@shared/lib/adminRecipeChat";

import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

import { PinchatPage, type PinchatApi } from "./PinchatPage";

const OVERVIEW: ChatOverview = {
  days: 30, access: "admins", access_changed_at: "2026-12-20T10:00:00Z",
  questions: 40, cooks: 6, with_photo: 10, cost_usd: 0.32, cost_per_answer_usd: 0.0081,
  first_words_ms: 1900, first_words_ms_slow: 3400,
  by_status: [{ status: "ok", count: 31 }, { status: "fixed_words", count: 2 }, { status: "declined", count: 4 }, { status: "error", count: 3 }],
  votes_up: 9, votes_down: 3, votes_by_model: [{ model: "openai/gpt-6.1-terra", up: 9, down: 3 }], reports: 1,
};

const REPORT: ChatReport = {
  id: "r1", created_at: "2026-12-20T09:00:00Z", email: "cook@example.com", recipe_kind: "hub", recipe_ref: "card-1", recipe_title: "Shakshuka",
  question: "כמה מלח?", answer: "שתי כוסות מלח.", note: "Far too much salt", has_photo: true, model: "openai/gpt-6.1-terra", outcome: "answered",
  language: "he", text_verified: true,
};

function api(over: Partial<PinchatApi> = {}): PinchatApi {
  return {
    overview: vi.fn(async () => OVERVIEW),
    reports: vi.fn(async () => [REPORT]),
    photo: vi.fn(async () => "data:image/jpeg;base64,AAAA"),
    remove: vi.fn(async () => undefined),
    setAccess: vi.fn(async () => undefined),
    ...over,
  };
}

const page = (calls: PinchatApi) =>
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <PinchatPage api={calls} />
      </TooltipProvider>
    </I18nextProvider>,
  );

const card = (name: string) => within(screen.getByRole("heading", { name }).closest("section")!);

describe("the Pinchat admin page", () => {
  it("shows who has it, how questions end and what was reported", async () => {
    page(api());
    expect(await screen.findByRole("group", { name: "Questions: 40" })).toBeDefined();
    expect(within(screen.getByRole("group", { name: "Who has Pinchat" })).getByRole("button", { name: "Admins only" }).getAttribute("aria-pressed")).toBe("true");
    expect(card("How questions end").getByText("Answered")).toBeDefined();
    expect(card("How questions end").getByText("Declined: not about cooking")).toBeDefined();
    expect(screen.getByText("$0.0081 an answer")).toBeDefined();
    expect(screen.getByText("1.9 s")).toBeDefined();
    const report = within(await screen.findByTestId("chat-report-row"));
    expect(report.getByText("כמה מלח?")).toBeDefined();
    expect(report.getByText("Far too much salt")).toBeDefined();
    expect(report.getByText("As the server sent it")).toBeDefined();
    expect(report.getByRole("link", { name: "Shakshuka" }).getAttribute("href")).toContain("/hub/card-1");
  });

  it("changes the switch only after the admin confirms", async () => {
    const calls = api();
    page(calls);
    const group = within(await screen.findByRole("group", { name: "Who has Pinchat" }));
    fireEvent.click(group.getByRole("button", { name: "Everyone" }));
    expect(calls.setAccess).not.toHaveBeenCalled();
    expect(await screen.findByText(/Do this only after the privacy policy/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Set to Everyone" }));
    await waitFor(() => expect(calls.setAccess).toHaveBeenCalledWith("everyone"));
    await waitFor(() => expect(group.getByRole("button", { name: "Everyone" }).getAttribute("aria-pressed")).toBe("true"));
  });

  it("can open the web app alone, and says the phones stay with admins", async () => {
    const calls = api();
    page(calls);
    const group = within(await screen.findByRole("group", { name: "Who has Pinchat" }));
    expect(group.getAllByRole("button").map((button) => button.textContent)).toEqual(["Off", "Admins only", "Web only", "Everyone"]);
    fireEvent.click(group.getByRole("button", { name: "Web only" }));
    expect(await screen.findByText(/In the phone apps, only admin accounts see it/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Set to Web only" }));
    await waitFor(() => expect(calls.setAccess).toHaveBeenCalledWith("web"));
    await waitFor(() => expect(group.getByRole("button", { name: "Web only" }).getAttribute("aria-pressed")).toBe("true"));
  });

  it("loads a report's photo only when asked, and deletes a report after a confirmation", async () => {
    const calls = api();
    page(calls);
    const report = within(await screen.findByTestId("chat-report-row"));
    expect(calls.photo).not.toHaveBeenCalled();
    fireEvent.click(report.getByRole("button", { name: "Show the photo" }));
    expect(await report.findByRole("img", { name: "The photo sent with this report" })).toBeDefined();
    expect(calls.photo).toHaveBeenCalledWith("r1");

    fireEvent.click(report.getByRole("button", { name: "Delete report" }));
    expect(calls.remove).not.toHaveBeenCalled();
    const confirm = await screen.findAllByRole("button", { name: "Delete report" });
    fireEvent.click(confirm[confirm.length - 1]);
    await waitFor(() => expect(calls.remove).toHaveBeenCalledWith("r1"));
    await waitFor(() => expect(screen.queryByTestId("chat-report-row")).toBeNull());
    expect(await screen.findByText("No reports. Nothing to read.")).toBeDefined();
  });

  it("says why it could not load", async () => {
    page(api({ overview: async () => Promise.reject(new Error("admin_only")), reports: async () => [] }));
    expect(await screen.findByText("admin_only")).toBeDefined();
  });
});
