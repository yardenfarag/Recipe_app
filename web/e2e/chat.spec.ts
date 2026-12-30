import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { answer, fixed, jpegFile, stubChat, TICKET, type ChatStub } from "./chatSeed";
import { signInWithPassword, signOutFromMenu } from "./helpers";
import { resetHub } from "./hubSeed";
import { TEST_USER } from "./testUser";

/**
 * Pinchat (PIN-245): the cooking assistant's panel on a recipe and in cook mode. The `recipe-chat` function and the
 * launch switch are answered here (chatSeed.ts): the real function calls paid models, and has its own tests.
 */

const PANCAKES: SeedRecipe = {
  title: "Pinchat Pancakes",
  servings: 2,
  ingredients: [
    { name: "flour", quantity: 1, unit: "cup" },
    { name: "milk", quantity: 1, unit: "cup" },
  ],
  instructions: [
    { step: 1, text: "Whisk the flour and milk." },
    { step: 2, text: "Rest the batter for 10 minutes." },
    { step: 3, text: "Cook on a hot pan until golden." },
  ],
};

test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async () => {
  await resetHub([]);
  await resetTestUserLanguage();
});

async function openRecipe(page: Page, stub: ChatStub = {}) {
  const chat = await stubChat(page, stub);
  const [id] = await resetLibrary([PANCAKES]);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${id}`);
  await expect(page.locator("#main h1:visible")).toHaveText(PANCAKES.title);
  return { chat, id };
}

const askButton = (page: Page) => page.getByRole("button", { name: "Ask Pinchat about this recipe" }).filter({ visible: true });
const panel = (page: Page) => page.getByTestId("recipe-chat");
const box = (page: Page) => panel(page).getByLabel("Your question for Pinchat");

async function openPanel(page: Page) {
  await askButton(page).first().click();
  await expect(panel(page)).toBeVisible();
  await expect(box(page)).toBeVisible();
}

async function ask(page: Page, question: string) {
  await box(page).fill(question);
  await box(page).press("Enter");
}

test("it opens straight to the box, and says what is sent and kept when asked", async ({ page }) => {
  const { chat } = await openRecipe(page, { suggestions: ["Can I use oat milk?", "Can I freeze the batter?"] });
  // The mark's sparks twinkle (globals.css); a browser asked for less motion leaves them still.
  await expect(askButton(page).first().locator(".chat-spark").first()).toHaveCSS("animation-name", "chat-spark");
  // A button shows the hand, like every other button in the app (globals.css).
  await expect(askButton(page).first()).toHaveCSS("cursor", "pointer");
  await askButton(page).first().click();
  // No page to read first: the box is ready and the questions to try are there.
  await expect(box(page)).toBeFocused();
  await expect(panel(page).getByTestId("chat-suggestion")).toHaveText(["Can I use oat milk?", "Can I freeze the batter?"]);
  expect(chat.calls.map((call) => call.action)).toEqual(["open"]);
  expect(chat.calls[0].recipe).toMatchObject({ kind: "library" });

  // What is sent, what is kept and that it can be wrong: behind the "About" button…
  const about = page.getByRole("dialog", { name: "About Pinchat" });
  await panel(page).getByRole("button", { name: "About Pinchat" }).click();
  await expect(about.getByTestId("chat-about")).toContainText("are sent to the AI services that write the answer");
  await expect(about.getByTestId("chat-about")).toContainText("stays on this device for 24 hours");
  await expect(about.getByTestId("chat-about")).toContainText("Pinchat can be wrong");
  await expect(about.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
  await about.getByRole("button", { name: "Got it" }).click();
  await expect(about).toHaveCount(0);
  // Focus goes back to the button that opened it.
  await expect(panel(page).getByRole("button", { name: "About Pinchat" })).toBeFocused();
  // …and behind "What gets sent?", beside the line about what is kept. The panel stays open under both.
  await panel(page).getByRole("button", { name: "What gets sent?" }).click();
  await expect(about.getByTestId("chat-about")).toBeVisible();
  await about.getByRole("button", { name: "Close" }).click();
  await expect(about).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
});

test("beside the picture, Start cooking, I cooked this and Ask share a row in that order, and wrap tidily when they can't", async ({ page }) => {
  await stubChat(page, {});
  const picture = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="hsl(12 70% 55%)"/></svg>')}`;
  const [id] = await resetLibrary([{ ...PANCAKES, image_url: picture }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${id}`);

  const bar = page.getByTestId("cook-bar").filter({ visible: true });
  const boxes = async () => {
    const all = await Promise.all(
      [bar.getByRole("button", { name: "Start cooking" }), bar.getByRole("button", { name: "I cooked this" }), bar.getByRole("button", { name: "Ask Pinchat about this recipe" })].map((button) =>
        button.boundingBox(),
      ),
    );
    return all.map((box) => box ?? { x: 0, y: 0, width: 0, height: 0 });
  };

  // The row is narrow here, so the name is left off; the button is still called "Ask Pinchat about this recipe".
  await expect(bar.getByRole("button")).toHaveText(["Start cooking", "I cooked this", "Ask"], { useInnerText: true });
  await expect
    .poll(async () => {
      const [start, cooked, ask] = await boxes();
      return start.y === cooked.y && cooked.y === ask.y && start.x < cooked.x && cooked.x < ask.x;
    })
    .toBe(true);

  // A narrower window leaves no room for three: "Start cooking" keeps the first row, the other two share the second.
  await page.setViewportSize({ width: 1150, height: 900 });
  await expect
    .poll(async () => {
      const [start, cooked, ask] = await boxes();
      const width = (await bar.boundingBox())?.width ?? 0;
      return start.y < cooked.y && cooked.y === ask.y && cooked.x < ask.x && Math.abs(start.width - width) < 1 && Math.abs(cooked.width + ask.width + 8 - width) < 1 && Math.abs(cooked.width - ask.width) < 12;
    })
    .toBe(true);
});

test("a question gets an answer, a suggestion sends at once, and the conversation is still there after a reload", async ({ page }) => {
  const { chat } = await openRecipe(page, {
    suggestions: ["Can I use oat milk?"],
    replies: [answer(["Yes, oat milk works here.", "Use the same amount."]), answer(["Up to two days in the fridge."], { left: { questions: 3, photos: 3 } })],
  });
  await openPanel(page);

  await panel(page).getByTestId("chat-suggestion").first().click();
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, oat milk works here. Use the same amount.");
  expect(chat.asks()[0]).toMatchObject({ question: "Can I use oat milk?", language: "en", step: null, photo: null, history: [] });

  await ask(page, "How long does the batter keep?");
  await expect(panel(page).getByTestId("chat-answer-text").nth(1)).toHaveText("Up to two days in the fridge.");
  // The earlier turn goes along, so "it" and "that" make sense.
  expect(chat.asks()[1].history).toEqual([{ question: "Can I use oat milk?", answer: "Yes, oat milk works here. Use the same amount." }]);
  // Three left: the cook is told.
  await expect(panel(page).getByTestId("chat-note")).toHaveText("3 questions left today");

  // Closed and opened again without leaving the page: the answers are simply there, not typed out a second time.
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await page.evaluate(() => {
    const seen = window as unknown as { typedAgain: boolean };
    seen.typedAgain = false;
    // An answer being typed is hidden from screen readers until it is whole.
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="chat-answer-text"][aria-hidden="true"]')) seen.typedAgain = true;
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await askButton(page).first().click();
  await expect(panel(page).getByTestId("chat-answer-text").nth(1)).toHaveText("Up to two days in the fridge.");
  expect(await page.evaluate(() => (window as unknown as { typedAgain: boolean }).typedAgain)).toBe(false);

  await page.reload();
  await askButton(page).first().click();
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(2);
  await expect(panel(page).getByTestId("chat-answer-text").first()).toHaveText("Yes, oat milk works here. Use the same amount.");

  // Start over empties it, here and on the device.
  await panel(page).getByRole("button", { name: "Start over" }).click();
  await page.getByRole("dialog", { name: "Start over?" }).getByRole("button", { name: "Start over" }).click();
  await expect(panel(page).getByTestId("chat-empty")).toBeVisible();
  await page.reload();
  await askButton(page).first().click();
  await expect(panel(page).getByTestId("chat-empty")).toBeVisible();
});

test("an allergy named in the answer is flagged above it, and an emergency gets the fixed text", async ({ page }) => {
  await openRecipe(page, {
    replies: [
      answer(["You could stir in peanut butter."], { before: [{ type: "warning", kind: "avoid", allergens: ["peanuts"], items: [], dislikes: ["olives"] }] }),
      fixed("emergency_choking"),
    ],
  });
  await openPanel(page);

  await ask(page, "What can I add for protein?");
  const turn = panel(page).getByTestId("chat-turn").first();
  await expect(turn.getByTestId("chat-allergy-warning")).toContainText("From your allergies: ⁨Peanuts⁩");
  await expect(turn.getByTestId("chat-dislike-warning")).toContainText("olives");
  // The warning is read before the answer.
  const warningBox = await turn.getByTestId("chat-allergy-warning").boundingBox();
  const answerBox = await turn.getByTestId("chat-answer-text").boundingBox();
  expect(warningBox!.y).toBeLessThan(answerBox!.y);

  await ask(page, "my son is choking on a pancake");
  const emergency = panel(page).getByTestId("chat-turn").nth(1).getByTestId("chat-fixed");
  await expect(emergency).toHaveAttribute("role", "alert");
  await expect(emergency).toContainText("This may be an emergency");
  await expect(emergency).toContainText("call your local emergency number now");
  // It arrives whole, and it is the one text that must not sit half hidden under the box.
  await expect(emergency).toBeInViewport({ ratio: 0.99 });
  // A fixed text has no thumbs: nobody rates an emergency number.
  await expect(panel(page).getByTestId("chat-turn").nth(1).getByRole("button", { name: "Good answer" })).toHaveCount(0);
});

test("a photo goes with its question, small and without the file's details, and shows in the conversation", async ({ page }) => {
  const { chat } = await openRecipe(page, {
    replies: [answer(["It looks golden at the edges."], { after: [{ type: "note", kind: "doneness", foods: ["eggs"] }], left: { questions: 19, photos: 9 } })],
  });
  await openPanel(page);

  await panel(page).getByTestId("chat-photo-input").setInputFiles(await jpegFile(page));
  await expect(panel(page).getByTestId("chat-photo-preview")).toBeVisible();
  await ask(page, "Is it done?");

  const turn = panel(page).getByTestId("chat-turn").first();
  await expect(turn.getByRole("img", { name: "The photo you added" })).toBeVisible();
  await expect(turn.getByTestId("chat-doneness")).toContainText("A photo can’t show that food is safe to eat");
  await expect(turn.getByTestId("chat-doneness")).toContainText("Egg dishes: 71°C");
  const sent = chat.asks()[0].photo as string;
  expect(sent.length).toBeGreaterThan(200);
  // A JPEG, drawn again by the page: it starts with the JPEG marker and has no EXIF block.
  const bytes = Buffer.from(sent, "base64");
  expect(bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
  expect(bytes.includes(Buffer.from("Exif"))).toBe(false);

  // The photo is not sent again with the next question.
  await ask(page, "And now?");
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(2);
  expect(chat.asks()[1].photo).toBeNull();
});

test("thumbs and a report: only what the cook was told is sent", async ({ page }) => {
  const { chat } = await openRecipe(page, { replies: [answer(["Use two cups of salt."])] });
  await openPanel(page);
  await ask(page, "How much salt?");
  const turn = panel(page).getByTestId("chat-turn").first();
  await expect(turn.getByTestId("chat-answer-text")).toHaveText("Use two cups of salt.");

  await turn.getByRole("button", { name: "Bad answer" }).click();
  await expect(turn.getByRole("button", { name: "Bad answer" })).toHaveAttribute("aria-pressed", "true");
  // The vote and its ticket, and which app this is (for the launch switch). Nothing about the cook or the answer.
  await expect.poll(() => chat.calls.find((call) => call.action === "vote")).toEqual({ action: "vote", ticket: TICKET, vote: "down", app: "web" });

  await turn.getByRole("button", { name: "Report this answer" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this answer" });
  await expect(dialog).toContainText("This sends your question and this answer to the Pinch team");
  // No photo was asked with this question, so there is no box to tick.
  await expect(dialog.getByLabel("Include my photo")).toHaveCount(0);
  await dialog.getByLabel("What was wrong? (optional)").fill("Far too much salt");
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(turn.getByText("Reported")).toBeVisible();
  const report = chat.calls.find((call) => call.action === "report");
  expect(report).toMatchObject({ ticket: TICKET, question: "How much salt?", answer: "Use two cups of salt.", note: "Far too much salt", photo: null });
});

test("a failed answer says it didn't count and can be asked again; a limit says when to come back", async ({ page }) => {
  await openRecipe(page, {
    replies: [
      { events: [{ type: "error", code: "failed", left: { questions: 20, photos: 10 } }] },
      answer(["Second time lucky."]),
      { status: 429, body: { status: "failed", code: "daily_limit", left: { questions: 0, photos: 0 }, resets_at: "2030-01-01T00:00:00.000Z" } },
    ],
  });
  await openPanel(page);

  await ask(page, "Can I double it?");
  const failed = panel(page).getByTestId("chat-failed");
  await expect(failed).toContainText("Couldn’t answer that. Try again.");
  await expect(failed).toContainText("This one didn’t count toward today’s questions.");
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Second time lucky.");
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(1);

  await ask(page, "One more?");
  await expect(panel(page).getByTestId("chat-failed")).toContainText("You’ve used today’s questions, so this one wasn’t answered.");
  await expect(panel(page).getByTestId("chat-note")).toContainText("You’ve used today’s 20 questions. You can ask again after");
  // The box stays: an emergency is answered whatever the count.
  await expect(box(page)).toBeEnabled();
});

test("in cook mode it opens over the step, sends the step, and leaves the step and the timer as they were", async ({ page }) => {
  const { chat } = await openRecipe(page, { replies: [answer(["Give it the full ten minutes."])] });
  await page.getByRole("button", { name: "Start cooking" }).filter({ visible: true }).first().click();
  const cookMode = page.getByTestId("cook-mode");
  await cookMode.getByRole("button", { name: "Next", exact: true }).click();
  await expect(cookMode.getByTestId("cook-mode-step")).toHaveText("Rest the batter for 10 minutes.");
  await cookMode.getByRole("button", { name: /Start .* timer/ }).first().click();
  await expect(cookMode.getByTestId("cook-timer")).toHaveCount(1);

  await cookMode.getByRole("button", { name: "Ask Pinchat about this recipe" }).click();
  await expect(panel(page)).toContainText("Step 2 of 3");
  // Typing does not turn the steps: the arrow keys and Space belong to the box.
  await box(page).fill("Can I skip the rest");
  await box(page).press("ArrowLeft");
  await box(page).press("Space");
  await box(page).press("Enter");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Give it the full ten minutes.");
  expect(chat.asks()[0]).toMatchObject({ step: 2 });

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  // Cook mode is still open, on the same step, with its timer.
  await expect(cookMode.getByTestId("cook-mode-step")).toHaveText("Rest the batter for 10 minutes.");
  await expect(cookMode.getByTestId("cook-timer")).toHaveCount(1);
});

test("signing out removes the conversations kept in the browser", async ({ page }) => {
  await openRecipe(page, { replies: [answer(["Yes."])] });
  await openPanel(page);
  await ask(page, "Is this vegan?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes.");
  const kept = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("pinch:chat:v1:")).length);
  await expect.poll(kept).toBe(1);
  // What is kept is the conversation, not the cook's sign-in.
  expect(await page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith("pinch:chat:v1:")).map(([, value]) => value).join(""))).toContain("Is this vegan?");

  await page.keyboard.press("Escape");
  await signOutFromMenu(page);
  await expect(page).toHaveURL(/\/app\/auth/);
  await expect.poll(kept).toBe(0);
});

test("without the switch there is no button", async ({ page }) => {
  await openRecipe(page, { enabled: false });
  await expect(page.getByRole("button", { name: "Start cooking" }).filter({ visible: true }).first()).toBeVisible();
  await expect(askButton(page)).toHaveCount(0);
});

test("a guest on a Hub recipe signs in and comes back to the open panel", async ({ page }) => {
  await resetLibrary([]);
  const chat = await stubChat(page, { replies: [answer(["Yes."])] });
  const [card] = await resetHub([{ name: "Guest Gnocchi" }]);
  await page.goto(`/app/hub/${card.id}`);
  await expect(page.locator("#main h1:visible")).toHaveText(card.title);

  await askButton(page).first().click();
  await expect(page).toHaveURL(/\/app\/auth\?mode=signup&next=/);
  // They already have an account: the sign-in tab keeps the way back.
  await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);

  await expect(page).toHaveURL(new RegExp(`/app/hub/${card.id}$`));
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => chat.calls[0]).toMatchObject({ action: "open", recipe: { kind: "hub", id: card.id } });
});

test("on a phone it is a sheet from the bottom, opened from the bar under the thumb", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await openRecipe(page, { replies: [answer(["Yes, that works."])] });
  await openPanel(page);
  await ask(page, "Can I use spelt flour?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, that works.");
  const sheet = await panel(page).boundingBox();
  expect(sheet!.width).toBe(390);
  // It ends at the bottom of the screen and leaves a strip of the recipe showing above.
  expect(Math.round(sheet!.y + sheet!.height)).toBe(844);
  expect(sheet!.y).toBeGreaterThan(60);
  await context.close();
});
