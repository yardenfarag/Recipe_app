import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FlowEvent, FlowSessionRow, UserFlowPage } from "@shared/lib/userFlow";

import { PersonFlow, useFirstFlowPage, type LoadUserFlow } from "./PersonFlow";

/** The sheet reads the newest page and hands it over; this does the same. */
function Flow({ load }: { load: LoadUserFlow }) {
  const first = useFirstFlowPage("u1", load);
  return <PersonFlow userId="u1" detail={null} first={first} load={load} />;
}

function ev(kind: FlowEvent["kind"], name: string, at: string, properties: Record<string, unknown> = {}): FlowEvent {
  return { kind, name, screen: null, properties, at, signed_in: true };
}

function row(id: string, events: FlowEvent[]): FlowSessionRow {
  return { session_id: id, platform: "ios", app_version: "1.0.12", started_at: events[0].at, last_at: events[events.length - 1].at, event_count: events.length, events };
}

const newest = row("s2", [
  ev("screen", "/(tabs)/settings", "2026-11-28T18:00:00Z"),
  ev("tap", "settings.avatar.change", "2026-11-28T18:00:05Z"),
  ev("setting", "avatar", "2026-11-28T18:00:09Z", { value: "pizza" }),
  ev("screen", "/recipe/[id]", "2026-11-28T18:03:00Z"),
  ev("tap", "cook_mode.next_step", "2026-11-28T18:04:00Z"),
  ev("tap", "cook_mode.next_step", "2026-11-28T18:05:00Z"),
]);
const older = row("s1", [ev("screen", "/(tabs)/hub", "2026-11-20T08:00:00Z"), ev("tap", "hub.recipe.open", "2026-11-20T08:01:00Z")]);

describe("PersonFlow", () => {
  it("tells each session as screens and what they did there, with saved settings", async () => {
    const load = vi.fn<(userId: string, before?: string | null) => Promise<UserFlowPage>>().mockResolvedValue({ sessions: [newest], has_more: false });
    render(<Flow load={load} />);

    expect(await screen.findByText("Settings → Recipe")).toBeDefined();
    // Each shows twice: in the session, and in the habits ("Settings they changed", "Does most").
    expect(screen.getAllByText("Chose the 🍕 pizza avatar").length).toBe(2);
    expect(screen.getAllByText("Next step").length).toBe(2);
    expect(screen.getAllByText("×2").length).toBe(2);
    expect(screen.getByText(/iPhone 1\.0\.12 · 5 min · 1 setting changed/)).toBeDefined();
    expect(load).toHaveBeenCalledWith("u1");
  });

  it("loads older sessions from before the oldest one shown", async () => {
    const load = vi
      .fn<(userId: string, before?: string | null) => Promise<UserFlowPage>>()
      .mockResolvedValueOnce({ sessions: [newest], has_more: true })
      .mockResolvedValueOnce({ sessions: [older], has_more: false });
    render(<Flow load={load} />);

    fireEvent.click(await screen.findByRole("button", { name: "Show older sessions" }));
    expect((await screen.findAllByText("Opened a Hub recipe")).length).toBeGreaterThan(0);
    expect(load).toHaveBeenLastCalledWith("u1", newest.last_at);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show older sessions" })).toBeNull());
  });

  it("says when nothing was logged", async () => {
    render(<Flow load={vi.fn().mockResolvedValue({ sessions: [], has_more: false })} />);
    expect(await screen.findByText(/No app sessions recorded/)).toBeDefined();
  });
});
