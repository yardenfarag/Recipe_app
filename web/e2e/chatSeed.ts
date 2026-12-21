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
  /**
   * What `speak` (an answer read in Pinchat's own voice) gets. `clip`: a few bytes of "sound". `limit`: today's
   * readings are used up. `fail` (the default): the voice can't be had, so the device's own voice reads, as before.
   */
  voice?: "clip" | "limit" | "fail";
};

export const TICKET = `${"t".repeat(20)}.${"s".repeat(60)}`;

/** The pass that lets sentence `index` of an answer be read aloud before the answer is whole. */
export const pass = (index: number) => `${"p".repeat(19)}${index}.${"q".repeat(60)}`;

/**
 * A plain answer: sentences, then `done`. `passes`: each sentence comes with its pass, as the server sends them now;
 * without, the answer can only be read whole, on its ticket (an older server, or a conversation kept from before).
 */
export function answer(sentences: string[], extra: { left?: Left; before?: Record<string, unknown>[]; after?: Record<string, unknown>[]; passes?: boolean } = {}): ChatReply {
  return {
    events: [
      ...(extra.before ?? []),
      ...sentences.map((text, index) => ({ type: "text", text: `${text} `, ...(extra.passes ? { say: pass(index) } : {}) })),
      ...(extra.after ?? []),
      { type: "done", outcome: "answered", counted: true, left: extra.left === undefined ? { questions: 19, photos: 10 } : extra.left, ticket: TICKET, cut: false },
    ],
  };
}

/** How an answered question ends. */
export const DONE = { type: "done", outcome: "answered", counted: true, left: { questions: 19, photos: 10 }, ticket: TICKET, cut: false };

/**
 * Answers `ask` from inside the page with a stream the test feeds by hand, so a test can stand in the middle of an
 * answer: `send` some events, look, send more, then `end`. Everything else still goes to `stubChat`. Call it before
 * the page is opened.
 */
export async function liveAnswers(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const encoder = new TextEncoder();
    let feed: ReadableStreamDefaultController<Uint8Array> | null = null;
    Object.assign(window, {
      __answer: {
        send: (events: unknown[]) => feed?.enqueue(encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""))),
        end: () => {
          feed?.close();
          feed = null;
        },
      },
    });
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const body = typeof init?.body === "string" ? init.body : "";
      if (!url.includes("/functions/v1/recipe-chat") || !body.includes('"action":"ask"')) return real(input, init);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          feed = controller;
          controller.enqueue(encoder.encode(": ok\n\n"));
        },
      });
      return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
    };
  });
  type Live = { send: (events: unknown[]) => void; end: () => void };
  return {
    send: (events: Record<string, unknown>[]) => page.evaluate((sent) => (window as unknown as { __answer: Live }).__answer.send(sent), events),
    end: () => page.evaluate(() => (window as unknown as { __answer: Live }).__answer.end()),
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
    if (body.action === "speak") {
      if (stub.voice === "clip") return route.fulfill({ status: 200, headers: CORS, contentType: "audio/mpeg", body: Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3]) });
      if (stub.voice === "limit") return json({ status: "failed", code: "daily_limit", message: "daily_limit" }, 429);
      return json({ status: "failed", code: "try_again", message: "Couldn't read that aloud. Try again." }, 503);
    }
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
    /** The answers asked for as sound so far. */
    speaks: () => calls.filter((call) => call.action === "speak"),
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
