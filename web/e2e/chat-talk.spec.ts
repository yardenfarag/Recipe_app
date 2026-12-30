import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { answer, DONE, fixed, liveAnswers, pass, stubChat, TICKET, type ChatStub } from "./chatSeed";
import { signInWithPassword } from "./helpers";
import { clips, clipStops, ears, finishClip, finishSpeaking, hear, hearingError, speechCancels, spoken, stubSpeech } from "./speechStub";
import { TEST_USER } from "./testUser";

/**
 * Pinchat's conversation mode (PIN-245): the cook asks out loud and the answer is read out. The browser's voice and
 * ears are replaced by ones the test drives (speechStub.ts), and the function is answered here (chatSeed.ts).
 *
 * Unless a test says `voice: "clip"`, Pinchat's own voice can't be had here, so the device's voice reads: the same
 * path a cook is on when the voice service is down.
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

test("About says what talking and reading aloud send", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("button", { name: "About Pinchat" }).click();
  await expect(page.getByTestId("chat-about")).toContainText("your browser turns your voice into text");
  await expect(page.getByTestId("chat-about")).toContainText("its text is sent to a voice service");
});

const ask = async (page: Page, question: string) => {
  await box(page).fill(question);
  await box(page).press("Enter");
};
const readButton = (page: Page) => panel(page).getByRole("button", { name: "Read this answer aloud" });
const stopButton = (page: Page) => panel(page).getByRole("button", { name: "Stop reading" });

test("an answer is read in Pinchat's own voice, fetched once; a text of ours is read by the device", async ({ page }) => {
  const chat = await openPanel(page, {
    voice: "clip",
    replies: (body) => (String(body.question).includes("fire") ? fixed("emergency_fire") : answer(["Sí, puedes usar leche de avena.", "Usa la misma cantidad."])),
  });

  await ask(page, "¿Puedo usar leche de avena?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Sí, puedes usar leche de avena. Usa la misma cantidad.");
  await readButton(page).click();
  await expect.poll(() => clips(page)).toBe(1);
  // The server is asked with the ticket that proves it wrote the answer, and the voice follows the answer's language.
  expect(chat.speaks()).toEqual([{ action: "speak", ticket: TICKET, answer: "Sí, puedes usar leche de avena. Usa la misma cantidad.", language: "es", app: "web" }]);
  // The device's own voice stays quiet.
  expect(await spoken(page)).toEqual([]);
  await expect(stopButton(page)).toBeVisible();

  // Read to its end: the button is back.
  await finishClip(page);
  await expect(readButton(page)).toBeVisible();
  await expect(stopButton(page)).toHaveCount(0);

  // Again: the clip is still here, so the server is not asked twice. Stop cuts it.
  await readButton(page).click();
  await expect.poll(() => clips(page)).toBe(2);
  expect(chat.speaks()).toHaveLength(1);
  await stopButton(page).click();
  await expect(readButton(page)).toBeVisible();
  expect(await clipStops(page)).toBe(1);

  // A safety text we wrote has no ticket: the device reads it, at once.
  await ask(page, "The pan is on fire");
  // Its button is there once the text is whole.
  await expect(readButton(page)).toHaveCount(2);
  await readButton(page).last().click();
  await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(0);
  expect(chat.speaks()).toHaveLength(1);
  expect(await clips(page)).toBe(2);
});

test("when today's readings are used up the device's voice reads, and the server is not asked again", async ({ page }) => {
  const chat = await openPanel(page, { voice: "limit", replies: [answer(["Yes, oat milk works here."]), answer(["Up to two days."])] });

  await ask(page, "Can I use oat milk?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, oat milk works here.");
  await readButton(page).click();
  await expect.poll(() => spoken(page)).toEqual(["Yes, oat milk works here."]);
  expect(chat.speaks()).toHaveLength(1);
  expect(await clips(page)).toBe(0);
  await finishSpeaking(page);
  await expect(readButton(page)).toBeVisible();

  await ask(page, "How long does it keep?");
  await expect(readButton(page)).toHaveCount(2);
  await readButton(page).last().click();
  await expect.poll(() => spoken(page)).toEqual(["Yes, oat milk works here.", "Up to two days."]);
  expect(chat.speaks()).toHaveLength(1);
});

test("in conversation mode the answer is read in Pinchat's own voice, and it listens again when the clip ends", async ({ page }) => {
  const chat = await openPanel(page, { voice: "clip", replies: [answer(["Yes, oat milk works here."])] });

  await mic(page).click();
  await hear(page, "Can I use oat milk");
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await expect.poll(() => clips(page)).toBe(1);
  expect(chat.speaks()[0]).toMatchObject({ answer: "Yes, oat milk works here.", language: "en" });
  // Nothing listens while it reads.
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);

  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  expect(await spoken(page)).toEqual([]);

  // Cutting in while a clip plays stops the clip.
  await hear(page, "And again");
  await expect.poll(() => clips(page)).toBe(2);
  await bar(page).getByRole("button", { name: "Stop reading and listen" }).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  expect(await clipStops(page)).toBe(1);
});

test("in conversation mode each sentence is fetched with its own pass and read in turn, then it listens again", async ({ page }) => {
  const sentences = ["Yes, oat milk works here.", "Use the same amount.", "Unsweetened is best."];
  const chat = await openPanel(page, { voice: "clip", replies: [answer(sentences, { passes: true })] });

  await mic(page).click();
  await hear(page, "Can I use oat milk");
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await expect.poll(() => clips(page)).toBe(1);
  // One request per sentence, each with the pass that came with it. Never the whole answer on its ticket.
  await expect.poll(() => chat.speaks().length).toBe(3);
  expect(chat.speaks()).toEqual(sentences.map((text, index) => ({ action: "speak", ticket: pass(index), answer: text, language: "en", app: "web" })));
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);

  // They are read one after another; it listens again only after the last.
  await finishClip(page);
  await expect.poll(() => clips(page)).toBe(2);
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await finishClip(page);
  await expect.poll(() => clips(page)).toBe(3);
  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  expect(await spoken(page)).toEqual([]);

  // The next question is read the same way: its own sentences, its own requests.
  await hear(page, "And with almond milk");
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await expect.poll(() => clips(page)).toBe(4);
  await expect.poll(() => chat.speaks().length).toBe(6);
  await finishClip(page);
  await finishClip(page);
  await expect.poll(() => clips(page)).toBe(6);
  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");

  // Heard again from its speaker button: the clips are still here, so the server is not asked again.
  await bar(page).getByRole("button", { name: "Stop talking to Pinchat" }).click();
  await readButton(page).first().click();
  await expect.poll(() => clips(page)).toBe(7);
  expect(chat.speaks()).toHaveLength(6);
  expect(await spoken(page)).toEqual([]);
});

test("the first sentence is read while the rest of the answer is still being written", async ({ page }) => {
  const live = await liveAnswers(page);
  const chat = await openPanel(page, { voice: "clip" });
  const sentence = (text: string, index: number) => ({ type: "text", text: `${text} `, say: pass(index) });

  await mic(page).click();
  await hear(page, "Can I use oat milk");
  await expect(bar(page)).toHaveAttribute("data-phase", "thinking");

  // One sentence has arrived, and nothing after it: it is already being read.
  await live.send([sentence("Yes, oat milk works here.", 0)]);
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  await expect.poll(() => clips(page)).toBe(1);
  expect(chat.speaks()).toEqual([{ action: "speak", ticket: pass(0), answer: "Yes, oat milk works here.", language: "en", app: "web" }]);

  // The next sentence's sound is fetched while the first is read, and waits its turn.
  await live.send([sentence("Use the same amount.", 1)]);
  await expect.poll(() => chat.speaks().length).toBe(2);
  expect(await clips(page)).toBe(1);
  // So do its words: the screen keeps step with the voice.
  const words = panel(page).getByTestId("chat-answer-text");
  await expect(words).toHaveText("Yes, oat milk works here.");
  await page.waitForTimeout(500);
  await expect(words).toHaveText("Yes, oat milk works here.");
  await finishClip(page);
  await expect.poll(() => clips(page)).toBe(2);
  await expect(words).toHaveText("Yes, oat milk works here. Use the same amount.");

  // Read to the end of what has arrived, but the answer is not whole: it waits, and does not listen yet.
  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(0);
  await live.send([sentence("Unsweetened is best.", 2)]);
  await expect.poll(() => clips(page)).toBe(3);
  await live.send([DONE]);
  await live.end();
  await expect(bar(page)).toHaveAttribute("data-phase", "speaking");
  // The votes come when the answer has been read, not under a half of it.
  await expect(panel(page).getByRole("button", { name: "Good answer" })).toHaveCount(0);
  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await expect(words).toHaveText("Yes, oat milk works here. Use the same amount. Unsweetened is best.");
  await expect(panel(page).getByRole("button", { name: "Good answer" })).toHaveCount(1);

  // The second question is read early too. The cook cuts in on its first sentence, while the rest is still written.
  await hear(page, "And almond milk");
  await live.send([sentence("Almond milk works too.", 0)]);
  await expect.poll(() => clips(page)).toBe(4);
  await bar(page).getByRole("button", { name: "Stop reading and listen" }).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  expect(await clipStops(page)).toBe(1);
  // A question asked while that answer is still being written waits for its text to finish, then goes out.
  await hear(page, "And soy milk");
  await expect(bar(page)).toHaveAttribute("data-phase", "thinking");
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(2);
  // The rest of the cut answer arrives as text and is not read.
  await live.send([sentence("It is a little thinner.", 1), DONE]);
  await live.end();
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(3);
  await expect(panel(page).getByTestId("chat-answer-text").nth(1)).toHaveText("Almond milk works too. It is a little thinner.");
  expect(await clips(page)).toBe(4);
  await live.send([sentence("Soy milk is the closest.", 0), DONE]);
  await live.end();
  await expect.poll(() => clips(page)).toBe(5);
  await finishClip(page);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  // The device's own voice never spoke.
  expect(await spoken(page)).toEqual([]);
});

test("a typed question's answer is read sentence by sentence from its speaker button", async ({ page }) => {
  const chat = await openPanel(page, { voice: "clip", replies: [answer(["Yes, oat milk works here.", "Use the same amount."], { passes: true })] });

  await ask(page, "Can I use oat milk?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("Yes, oat milk works here. Use the same amount.");
  // Nothing is read, and nothing is asked of the voice, until the cook taps.
  expect(chat.speaks()).toHaveLength(0);
  await readButton(page).click();
  await expect.poll(() => clips(page)).toBe(1);
  await expect.poll(() => chat.speaks().map((call) => call.ticket)).toEqual([pass(0), pass(1)]);
  await finishClip(page);
  await expect.poll(() => clips(page)).toBe(2);
  await expect(stopButton(page)).toBeVisible();
  await finishClip(page);
  await expect(readButton(page)).toBeVisible();
  await expect(stopButton(page)).toHaveCount(0);
});

test("the cook chooses the language it listens in, and the choice is kept on the device", async ({ page }) => {
  await openPanel(page, { voice: "clip", replies: [answer(["כן, אפשר."], { passes: true })] });

  await mic(page).click();
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  const choice = page.getByTestId("chat-talk-language");
  const menu = page.getByRole("menu");
  // It starts in the app's language.
  await expect(choice).toHaveAccessibleName("Language to listen in: English");
  expect((await ears(page)).at(-1)).toEqual({ lang: "en-US", state: "listening" });

  // Hebrew: it listens afresh, in Hebrew, at once.
  await choice.click();
  await expect(menu.getByRole("menuitemradio")).toHaveText(["English", "Español", "עברית", "Русский", "العربية"]);
  await expect(menu.getByRole("menuitemradio", { name: "English" })).toBeChecked();
  // Escape puts away the menu, not the conversation.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(bar(page)).toHaveAttribute("data-phase", "listening");
  await choice.click();
  await menu.getByRole("menuitemradio", { name: "עברית" }).click();
  await expect(menu).toHaveCount(0);
  await expect(choice).toHaveText("עברית");
  await expect.poll(async () => (await ears(page)).at(-1)).toEqual({ lang: "he-IL", state: "listening" });
  expect((await ears(page)).filter((ear) => ear.state === "listening")).toHaveLength(1);
  await hear(page, "אפשר להשתמש בחלב שיבולת שועל");
  await expect(panel(page).getByTestId("chat-turn")).toHaveCount(1);
  await expect.poll(() => clips(page)).toBe(1);
  await finishClip(page);
  await expect.poll(async () => (await ears(page)).at(-1)).toEqual({ lang: "he-IL", state: "listening" });

  // The next visit remembers it.
  await page.reload();
  await page.getByRole("button", { name: "Ask Pinchat about this recipe" }).filter({ visible: true }).first().click();
  await mic(page).click();
  await expect(page.getByTestId("chat-talk-language")).toHaveText("עברית");
  await expect.poll(async () => (await ears(page)).at(-1)).toEqual({ lang: "he-IL", state: "listening" });
});

test("cutting in shows the whole answer at once, and so does End", async ({ page }) => {
  const three = ["Yes, oat milk works here.", "Use the same amount.", "Unsweetened is best."];
  await openPanel(page, { voice: "clip", replies: [answer(three, { passes: true }), answer(three, { passes: true })] });
  const words = panel(page).getByTestId("chat-answer-text");

  await mic(page).click();
  await hear(page, "Can I use oat milk");
  await expect.poll(() => clips(page)).toBe(1);
  await expect(words).toHaveText(three[0]!);
  await bar(page).getByRole("button", { name: "Stop reading and listen" }).click();
  await expect(words).toHaveText(three.join(" "));

  await hear(page, "And soy milk");
  await expect.poll(() => clips(page)).toBe(2);
  await expect(words.last()).toHaveText(three[0]!);
  await bar(page).getByRole("button", { name: "Stop talking to Pinchat" }).click();
  await expect(words.last()).toHaveText(three.join(" "));
});

test("the box and the language choice draw no ring for a mouse; a keyboard still gets one", async ({ page }) => {
  await openPanel(page, { voice: "clip" });
  // What is drawn around an element and around the box it sits in.
  const look = (target: Locator) =>
    target.evaluate((element) => {
      const ring = getComputedStyle(element.closest("form > div")!).boxShadow.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px(, )?/g, "");
      return { outline: getComputedStyle(element).outlineStyle, ring: ring || "none" };
    });
  const none = { outline: "none", ring: "none" };
  const box = panel(page).getByRole("textbox");
  await box.click();
  await expect(box).toBeFocused();
  expect(await look(box)).toEqual(none);

  await mic(page).click();
  const choice = page.getByTestId("chat-talk-language");
  await choice.click();
  await page.getByRole("menuitemradio", { name: "עברית" }).click();
  // The menu hands focus back to the button it came from.
  await expect(choice).toBeFocused();
  expect(await look(choice)).toEqual(none);

  // Reached with the keyboard, it has its ring.
  await bar(page).getByRole("button", { name: "Stop talking to Pinchat" }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(choice).toBeFocused();
  expect(await look(choice)).toEqual({ outline: "solid", ring: "none" });
});

test("until the cook chooses, it listens in the language of their last question", async ({ page }) => {
  await openPanel(page, { replies: [answer(["כן, אפשר."])] });
  await ask(page, "אפשר להשתמש בחלב שיבולת שועל?");
  await expect(panel(page).getByTestId("chat-answer-text")).toHaveText("כן, אפשר.");
  await mic(page).click();
  await expect(page.getByTestId("chat-talk-language")).toHaveText("עברית");
  expect((await ears(page)).at(-1)).toEqual({ lang: "he-IL", state: "listening" });
});

test("a browser that can't listen has no microphone button and no word about talking", async ({ page }) => {
  await openPanel(page, {}, { ears: false });
  await expect(mic(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "About Pinchat" }).click();
  await expect(page.getByTestId("chat-about")).toContainText("are sent to the AI services");
  await expect(page.getByTestId("chat-about")).not.toContainText("your voice");
});
