import { test, type Browser, type Page } from "@playwright/test";

import { resetLibrary, type SeedRecipe } from "./admin";
import { answer, fixed, stubChat, type ChatReply } from "./chatSeed";
import { hear, stubSpeech } from "./speechStub";
import { signInWithPassword } from "./helpers";
import { resetTestUserPrefs, writeAccountPrefs } from "./prefsSeed";
import { TEST_USER } from "./testUser";

/**
 * Screenshots of Pinchat (PIN-245) for review: the button on the recipe, "Before you ask", the questions to try, the
 * wait, an answer with an allergy warning, an emergency, a photo with the "can't tell you it's safe" note, a failed
 * answer, the day's limit, the report and the panel over cook mode. Phone, tablet and desktop, English and Hebrew,
 * light and dark. The `recipe-chat` function is answered here (it calls paid models).
 * Only when asked: SCREENSHOTS=<folder> npm run test:e2e -- screenshots-chat
 */
const OUT = process.env.SCREENSHOTS;
test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");

const VIEWPORTS = { phone: { width: 390, height: 844 }, tablet: { width: 820, height: 1180 }, desktop: { width: 1440, height: 900 } } as const;
type Viewport = keyof typeof VIEWPORTS;
type Language = "en" | "he";
type Scheme = "light" | "dark";
type State = Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;

const RECIPES: Record<Language, SeedRecipe> = {
  en: {
    title: "Fluffy buttermilk pancakes",
    servings: 4,
    estimated_time_minutes: 25,
    effort_level: "Easy",
    source_language: "en",
    ingredients: [
      { name: "flour", quantity: 2, unit: "cup" },
      { name: "buttermilk", quantity: 2, unit: "cup" },
      { name: "eggs", quantity: 2, unit: "" },
      { name: "butter, melted", quantity: 3, unit: "tbsp" },
      { name: "baking powder", quantity: 2, unit: "tsp" },
    ],
    instructions: [
      { step: 1, text: "Whisk the flour and baking powder, then stir in the buttermilk, eggs and butter." },
      { step: 2, text: "Rest the batter for 10 minutes." },
      { step: 3, text: "Cook on a hot buttered pan until golden on both sides." },
    ],
  },
  he: {
    title: "פנקייק רוויון אוורירי",
    servings: 4,
    estimated_time_minutes: 25,
    effort_level: "Easy",
    source_language: "he",
    ingredients: [
      { name: "קמח", quantity: 2, unit: "cup" },
      { name: "רוויון", quantity: 2, unit: "cup" },
      { name: "ביצים", quantity: 2, unit: "" },
      { name: "חמאה מומסת", quantity: 3, unit: "tbsp" },
      { name: "אבקת אפייה", quantity: 2, unit: "tsp" },
    ],
    instructions: [
      { step: 1, text: "טורפים קמח ואבקת אפייה, ומוסיפים רוויון, ביצים וחמאה." },
      { step: 2, text: "נותנים לבלילה לנוח 10 דקות." },
      { step: 3, text: "מטגנים במחבת חמה עם חמאה עד להזהבה משני הצדדים." },
    ],
  },
};

const COPY = {
  en: {
    suggestions: ["Can I make these without buttermilk?", "How do I know when to flip?", "Can I freeze the leftovers?"],
    swap: "What can I use instead of buttermilk?",
    swapAnswer: [
      "Stir 2 tablespoons of lemon juice into 2 cups of milk and leave it for 5 minutes.",
      "It curdles a little, and that is what you want.",
      "Plain yogurt thinned with milk works too, and so does a spoon of peanut butter for a richer batter.",
    ],
    done: "Are they cooked through?",
    doneAnswer: ["The edges look set and golden, and the bubbles on top have popped.", "That is the moment to flip."],
    emergency: "my son is choking on a pancake",
    failing: "Can I double it?",
    limit: "One more question",
    step: "How long is that?",
    stepAnswer: ["Ten minutes is enough.", "The batter thickens a little while it rests: don’t stir it again."],
    report: "The amount looks wrong",
  },
  he: {
    suggestions: ["אפשר להכין בלי רוויון?", "איך יודעים מתי להפוך?", "אפשר להקפיא את מה שנשאר?"],
    swap: "במה אפשר להחליף את הרוויון?",
    swapAnswer: [
      "מערבבים 2 כפות מיץ לימון ב-2 כוסות חלב ומחכים 5 דקות.",
      "החלב מתגבש מעט, וזה בדיוק מה שצריך.",
      "גם יוגורט מדולל בחלב מתאים, וגם כף חמאת בוטנים לבלילה עשירה יותר.",
    ],
    done: "הם מוכנים מבפנים?",
    doneAnswer: ["השוליים יציבים וזהובים, והבועות למעלה התפוצצו.", "זה הרגע להפוך."],
    emergency: "הבן שלי נחנק מפנקייק",
    failing: "אפשר להכפיל?",
    limit: "עוד שאלה אחת",
    step: "כמה זמן זה?",
    stepAnswer: ["עשר דקות מספיקות.", "הבלילה מסמיכה מעט בזמן המנוחה: לא מערבבים שוב."],
    report: "הכמות נראית שגויה",
  },
} as const;

let cook: State;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await page.locator("#main").waitFor();
  cook = await context.storageState();
  await context.close();
});

test.afterAll(async () => {
  await resetLibrary([]);
  await resetTestUserPrefs();
});

/** Something like a photo of a pancake in a pan, drawn in the page. */
async function pancakePhoto(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "rgb(38, 38, 42)";
    context.fillRect(0, 0, 640, 640);
    const pan = context.createRadialGradient(320, 320, 40, 320, 320, 300);
    pan.addColorStop(0, "rgb(72, 72, 78)");
    pan.addColorStop(1, "rgb(24, 24, 28)");
    context.fillStyle = pan;
    context.beginPath();
    context.arc(320, 320, 290, 0, Math.PI * 2);
    context.fill();
    const cake = context.createRadialGradient(300, 300, 20, 320, 320, 200);
    cake.addColorStop(0, "rgb(236, 190, 110)");
    cake.addColorStop(0.7, "rgb(212, 150, 70)");
    cake.addColorStop(1, "rgb(160, 96, 40)");
    context.fillStyle = cake;
    context.beginPath();
    context.arc(320, 320, 200, 0, Math.PI * 2);
    context.fill();
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  });
  return { name: "pancake.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
}

for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
  for (const language of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const satisfies readonly Scheme[]) {
      test(`Pinchat ${viewport} ${language} ${scheme}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const copy = COPY[language];
        const name = (shot: string) => `${OUT}/chat-${shot}-${viewport}-${language}-${scheme}.png`;
        await writeAccountPrefs({ locale: language, prefs: { scheme, pack: "mist", measurement: "original" } });
        const [id] = await resetLibrary([RECIPES[language]]);
        const context = await browser.newContext({
          baseURL: test.info().project.use.baseURL,
          viewport: VIEWPORTS[viewport],
          deviceScaleFactor: viewport === "desktop" ? 1 : 2,
          storageState: cook,
          colorScheme: scheme,
          hasTouch: viewport !== "desktop",
        });
        await context.addInitScript(
          ([l, s]: [Language, Scheme]) => {
            localStorage.setItem("pinch:appLanguage", l);
            localStorage.setItem("pinch.themePreference", s);
            localStorage.setItem("pinch.themePack", "mist");
          },
          [language, scheme] as [Language, Scheme],
        );
        // A voice and ears that make no sound and need no microphone, so the microphone button is there.
        await stubSpeech(context);
        const page = await context.newPage();

        let held: { release: () => void; wait: Promise<void> } | null = null;
        let failed = false;
        const replies = (body: Record<string, unknown>): ChatReply => {
          const question = String(body.question ?? "");
          if (question === copy.swap)
            return answer([...copy.swapAnswer], { before: [{ type: "warning", kind: "avoid", allergens: ["peanuts"], items: [], dislikes: [] }], left: { questions: 12, photos: 8 } });
          if (question === copy.done) return answer([...copy.doneAnswer], { after: [{ type: "note", kind: "doneness", foods: ["eggs"] }], left: { questions: 11, photos: 7 } });
          if (question === copy.emergency) return fixed("emergency_choking", language);
          if (question === copy.failing && !failed) {
            failed = true;
            return { events: [{ type: "error", code: "failed", left: { questions: 3, photos: 3 } }] };
          }
          if (question === copy.limit) return { status: 429, body: { status: "failed", code: "daily_limit", left: { questions: 0, photos: 0 }, resets_at: new Date(Date.now() + 5 * 3_600_000).toISOString() } };
          if (question === copy.step) return answer([...copy.stepAnswer], { left: { questions: 2, photos: 3 } });
          return answer([...copy.swapAnswer], { left: { questions: 12, photos: 8 } });
        };
        await stubChat(page, { suggestions: [...copy.suggestions], replies });
        // One answer is held back, to look at the wait.
        await page.route("**/functions/v1/recipe-chat", async (route) => {
          const body = route.request().method() === "POST" ? (route.request().postDataJSON() as Record<string, unknown>) : {};
          if (body.action === "ask" && held) await held.wait;
          return route.fallback();
        });

        const panel = page.getByTestId("recipe-chat");
        const box = panel.locator("form textarea");
        const ask = async (question: string) => {
          await box.fill(question);
          await box.press("Enter");
        };
        const settle = () => page.waitForTimeout(700);
        const lastTurn = () => panel.getByTestId("chat-turn").last();

        await page.goto(`/app/recipe/${id}`);
        await page.locator("#main h1:visible").first().waitFor();
        await page.locator(`html[lang="${language}"]`).waitFor();
        await page.locator('[data-track="recipe_chat.open"]:visible').first().waitFor();
        await settle();
        await page.screenshot({ path: name("01-button"), animations: "disabled" });

        await page.locator('[data-track="recipe_chat.open"]:visible').first().click();
        await panel.getByTestId("chat-suggestion").first().waitFor();
        await settle();
        await page.screenshot({ path: name("03-empty"), animations: "disabled" });

        await panel.locator('[data-track="recipe_chat.about"]').click();
        await page.getByTestId("chat-about").waitFor();
        await settle();
        await page.screenshot({ path: name("02-about"), animations: "disabled" });
        await page.keyboard.press("Escape");
        await page.getByTestId("chat-about").waitFor({ state: "detached" });

        // Conversation mode, listening, with the first words heard.
        await panel.locator('[data-track="recipe_chat.talk.start"]').click();
        await panel.getByTestId("chat-talk").waitFor();
        await hear(page, copy.swap, false);
        await settle();
        await page.screenshot({ path: name("14-talk"), animations: "disabled" });
        await page.getByTestId("chat-talk-language").click();
        await page.getByTestId("chat-talk-language-menu").waitFor();
        await settle();
        await page.screenshot({ path: name("14-talk-language"), animations: "disabled" });
        await page.keyboard.press("Escape");
        await page.getByTestId("chat-talk-language-menu").waitFor({ state: "detached" });
        await panel.locator('[data-track="recipe_chat.talk.end"]').click();
        await panel.getByTestId("chat-talk").waitFor({ state: "detached" });

        let release: () => void = () => {};
        held = { wait: new Promise<void>((resolve) => (release = resolve)), release: () => release() };
        await ask(copy.swap);
        await lastTurn().waitFor();
        await page.waitForTimeout(900);
        await page.screenshot({ path: name("04-waiting"), animations: "disabled" });
        held.release();
        held = null;
        await lastTurn().getByTestId("chat-allergy-warning").waitFor();
        await lastTurn().locator('[data-track="recipe_chat.vote"]').first().waitFor();
        await page.waitForTimeout(2_500);
        await page.screenshot({ path: name("05-answer"), animations: "disabled" });

        await panel.getByTestId("chat-photo-input").setInputFiles(await pancakePhoto(page));
        await panel.getByTestId("chat-photo-preview").waitFor();
        await box.fill(copy.done);
        await settle();
        await page.screenshot({ path: name("06-photo-ready"), animations: "disabled" });
        await box.press("Enter");
        await lastTurn().getByTestId("chat-doneness").waitFor();
        await page.waitForTimeout(2_000);
        await page.screenshot({ path: name("07-photo-answer"), animations: "disabled" });

        await lastTurn().locator('[data-track="recipe_chat.report.open"]').click();
        const report = page.getByTestId("chat-report");
        await report.waitFor();
        await report.locator("textarea").fill(copy.report);
        await settle();
        await page.screenshot({ path: name("08-report"), animations: "disabled" });
        await page.locator('[data-track="recipe_chat.report.cancel"]').click();
        // Closing hands the keyboard back to the button that opened it: wait, or Enter lands there.
        await report.waitFor({ state: "hidden" });
        await settle();

        await ask(copy.emergency);
        await lastTurn().getByTestId("chat-fixed").waitFor();
        await settle();
        await page.screenshot({ path: name("09-emergency"), animations: "disabled" });

        await ask(copy.failing);
        await lastTurn().getByTestId("chat-failed").waitFor();
        await settle();
        await page.screenshot({ path: name("10-failed"), animations: "disabled" });

        await ask(copy.limit);
        await panel.getByTestId("chat-note").waitFor();
        await page.waitForTimeout(1_000);
        await page.screenshot({ path: name("11-limit"), animations: "disabled" });

        // Over cook mode, on the second step.
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
        await page.locator('[data-track="recipe.cook_mode.open"]:visible').first().click();
        const cookMode = page.getByTestId("cook-mode");
        await cookMode.waitFor();
        await cookMode.locator('[data-track="cook_mode.next_step"]').click();
        await settle();
        await page.screenshot({ path: name("12-cook-mode"), animations: "disabled" });
        await cookMode.locator('[data-track="recipe_chat.open_from_cook_mode"]').click();
        await panel.waitFor();
        await settle();
        await page.screenshot({ path: name("13-over-cook-mode"), animations: "disabled" });
        await context.close();
      });
    }
  }
}
