import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { answer, stubChat, type ChatStub } from "./chatSeed";
import { signInWithPassword } from "./helpers";
import { ears, finishSpeaking, hear, hearingError, speechCancels, spoken, stubSpeech } from "./speechStub";
import { TEST_USER } from "./testUser";

/**
 * Pinchat's conversation mode (PIN-245): the cook asks out loud and the answer is read out. The browser's voice and
 * ears are replaced by ones the test drives (speechStub.ts), and the function is answered here (chatSeed.ts).
 */

const PANCAKES: SeedRecipe = {
  title: "Talking Pancakes",
  servings: 2,
  ingredients: [
    { name: "flour", quantity: 1, unit: "cup" },
    { name: "milk", quantity: 1, unit: "cup" },
  ],
  instructions: [{ step: 1, text: "Whisk the flour and milk." }],
};

test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async () => {
  await resetTestUserLanguage();
});

const panel = (page: Page) => page.getByTestId("recipe-chat");
const box = (page: Page) => panel(page).getByLabel("Your question for Pinchat");
const bar = (page: Page) => panel(page).getByTestId("chat-talk");
const mic = (page: Page) => panel(page).getByRole("button", { name: "Talk to Pinchat" });

async function openPanel(page: Page, stub: ChatStub = {}, speech: { ears?: boolean } = {}) {
  await stubSpeech(page, speech);
  const chat = await stubChat(page, stub);
  const [id] = await resetLibrary([PANCAKES]);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${id}`);
  await page.getByRole("button", { name: "Ask Pinchat about this recipe" }).filter({ visible: true }).first().click();
  await expect(box(page)).toBeVisible();
  return chat;
}

test("asked out loud, the answer is read out and it listens again; cutting in and End work", async ({ page }) => {
  const chat = await openPanel(page, {
    replies: [answer(["Yes, oat milk works here.", "Use the same amount."]), answer(["Up to two days in the fridge."])],
  });

  await mic(page).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await expect(bar(page)).toContainText("Listening…");
  await expect(bar(page).getByTestId("chat-talk-heard")).toHaveText("Ask out loud");
  // The box makes way for it, and it listens in the app's language.
  await expect(box(page)).toBeHidden();
  expect(await ears(page)).toEqual([{ lang: "en-US", state: "listening" }]);

  // Words show as they are heard; a pause sends them.
  await hear(page, "can I use", false);
  await expect(bar(page).getByTestId("chat-talk-heard")).toHaveText("can I use");
  await hear(page, "Can I use oat milk");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, oat milk works here. Use the same amount.");
  expect(chat.asks()[0]).toMatchObject({ question: "Can I use oat milk", photo: null });

  // The answer is read out, and nothing listens while it is: the microphone would hear it.
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await expect.poll(() => spoken(page)).toEqual(["Yes, oat milk works here."]);
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);
  await finishSpeaking(page);
  await expect.poll(() => spoken(page)).toEqual(["Yes, oat milk works here.", "Use the same amount."]);
  await finishSpeaking(page);

  // Read to its end: it listens again by itself.
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await expect.poll(async () => (await ears(page)).length).toBe(2);

  // A follow-up, cut short: the reading stops and it listens at once.
  await hear(page, "How long does the batter keep");
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  expect(chat.asks()[1].history).toEqual([{ question: "Can I use oat milk", answer: "Yes, oat milk works here. Use the same amount." }]);
  const cancelsBefore = await speechCancels(page);
  await bar(page).getByRole("button", { name: "Stop reading and listen" }).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  expect(await speechCancels(page)).toBeGreaterThan(cancelsBefore);

  // End: the microphone is let go and the box is back.
  await bar(page).getByRole("button", { name: "Stop talking to Pinchat" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(box(page)).toBeVisible();
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(2);
});

test("a refused microphone says so, and closing the panel lets the microphone go", async ({ page }) => {
  await openPanel(page);

  await mic(page).click();
  await hearingError(page, "not-allowed");
  await expect(bar(page)).toHaveCount(0);
  await expect(panel(page).getByTestId("chat-note")).toHaveText("Couldn’t use your microphone. Check it’s connected and allowed for this site, then try again.");
  // Typing puts the note away.
  await box(page).fill("C");
  await expect(panel(page).getByTestId("chat-note")).toHaveText("Pinchat is AI and can be wrong. Check anything important yourself.");

  // A question tapped while it listens is sent as it is, and the listening ends.
  await box(page).fill("");
  await mic(page).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await panel(page).getByTestId("chat-suggestion").first().click();
  await expect(bar(page)).toHaveCount(0);
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, that works.");
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);

  await mic(page).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);
});

test("About says what talking sends", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("button", { name: "About Pinchat" }).click();
  await expect(page.getByTestId("chat-about")).toContainText("your browser turns your voice into text");
});

test("a browser that can't listen has no microphone button and no word about talking", async ({ page }) => {
  await openPanel(page, {}, { ears: false });
  await expect(mic(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "About Pinchat" }).click();
  await expect(page.getByTestId("chat-about")).toContainText("are sent to the AI services");
  await expect(page.getByTestId("chat-about")).not.toContainText("your voice");
});
