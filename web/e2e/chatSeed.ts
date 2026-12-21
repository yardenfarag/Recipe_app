import type { Page, Route } from "@playwright/test";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };

type Left = { questions: number; photos: number } | null;

export type ChatReply =
  /** The events of one answer, as the function streams them. */
  | { events: Record<string, unknown>[] }
  /** Refused before any stream (a limit, a missing recipe). */
  | { status: number; body: Record<string, unknown> };

export type ChatStub = {
  /** What `recipe_chat_enabled()` says. Defaults to true. */
  enabled?: boolean;
  suggestions?: string[];
  left?: Left;
  /** One reply per question, in order; the last one repeats. Or a function of the request. */
  replies?: ChatReply[] | ((body: Record<string, unknown>) => ChatReply);
  /** Hold every answer until `release()` is called, to look at the wait. */
  hold?: boolean;
};

export const TICKET = `${"t".repeat(20)}.${"s".repeat(60)}`;

/** A plain answer: sentences, then `done`. */
export function answer(sentences: string[], extra: { left?: Left; before?: Record<string, unknown>[]; after?: Record<string, unknown>[] } = {}): ChatReply {
  return {
    events: [
      ...(extra.before ?? []),
      ...sentences.map((text) => ({ type: "text", text: `${text} ` })),
      ...(extra.after ?? []),
      { type: "done", outcome: "answered", counted: true, left: extra.left === undefined ? { questions: 19, photos: 10 } : extra.left, ticket: TICKET, cut: false },
    ],
  };
}

/** A text we wrote, in place of an answer. */
export function fixed(topic: string, language = "en", outcome = "fixed"): ChatReply {
  return {
    events: [
      { type: "fixed", topic, language },
      { type: "done", outcome, counted: false, left: { questions: 20, photos: 10 }, ticket: null, cut: false },
    ],
  };
}

/**
 * Answers the launch switch and the `recipe-chat` function in the browser: the real one calls paid models. The local
 * database is not asked, so no test needs an admin account or the switch turned on.
 */
export async function stubChat(page: Page, stub: ChatStub = {}) {
  const calls: Record<string, unknown>[] = [];
  let asked = 0;
  let release: () => void = () => {};
  let held: Promise<void> | null = stub.hold ? new Promise<void>((resolve) => (release = resolve)) : null;

  await page.route("**/rest/v1/rpc/recipe_chat_enabled", async (route: Route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(stub.enabled ?? true) });
  });

  await page.route("**/functions/v1/recipe-chat", async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const body = request.postDataJSON() as Record<string, unknown>;
    calls.push(body);
    const json = (payload: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(payload) });
    if (body.action === "open") return json({ status: "ok", suggestions: stub.suggestions ?? null, left: stub.left === undefined ? { questions: 20, photos: 10 } : stub.left });
    if (body.action === "vote" || body.action === "report") return json({ status: "ok" });
    if (held) await held;
    const replies = stub.replies ?? [answer(["Yes, that works."])];
    const reply = typeof replies === "function" ? replies(body) : replies[Math.min(asked, replies.length - 1)];
    asked += 1;
    if ("status" in reply) return json(reply.body, reply.status);
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: "text/event-stream",
      body: `: ok\n\n${reply.events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}`,
    });
  });

  return {
    calls,
    /** The questions asked so far. */
    asks: () => calls.filter((call) => call.action === "ask"),
    release: () => {
      release();
      held = null;
    },
  };
}

/** A small real JPEG (a 64 px orange square), drawn in the page: something for the photo box to read. */
export async function jpegFile(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#d97706";
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
  });
  return { name: "dinner.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
}
