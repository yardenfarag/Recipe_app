import { test, type Browser, type Page } from "@playwright/test";

import { createUser, uniqueEmail } from "./admin";
import { setAdmin } from "./adminSeed";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { importedRecipe, stubImports } from "./snapSeed";

/**
 * Screenshots of Ask Pinch (PIN-65) for review: Snap's Ask mode, the wait, the questions, a refusal, the Library bar's
 * offer and its sheet and an Ask recipe with its sources. Phone and desktop, English and Hebrew, light and dark. `ask-recipe` is
 * answered here (it calls paid models and a paid search).
 * Only when asked: SCREENSHOTS=<folder> npm run test:e2e -- screenshots-ask
 */
const OUT = process.env.SCREENSHOTS;
test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");

const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
const PASSWORD = "ask-screens-e2e-password";
type Language = "en" | "he";
type Scheme = "light" | "dark";

const COPY = {
  en: {
    mode: "Ask Pinch",
    label: "Message to Pinch",
    ask: "creamy mushroom pasta for 4, not spicy",
    vague: "something tasty for Friday",
    submit: "Send",
    question: { question: "What kind of Friday meal sounds good?", options: ["A cozy roast dinner", "A festive rice dish", "A hearty pasta", "A vegetarian spread"] },
    title: "Creamy Mushroom Pasta",
  },
  he: {
    mode: "לבקש מ-Pinch",
    label: "הודעה ל-Pinch",
    ask: "פסטה שמנת ופטריות ל-4, בלי חריף",
    vague: "משהו טעים לשישי",
    submit: "שליחה",
    question: { question: "בשרי או חלבי?", options: ["בשרי", "חלבי", "צמחוני"] },
    title: "פסטה שמנת ופטריות",
  },
} as const;

let email = "";

test.beforeAll(async () => {
  email = uniqueEmail("ask-screens");
  const { id } = await createUser(email, PASSWORD);
  await setAdmin(id, true);
});

async function open(browser: Browser, viewport: keyof typeof VIEWPORTS, language: Language, scheme: Scheme, path: string) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: viewport === "desktop" ? 1 : 2,
    colorScheme: scheme,
  });
  // Sign-in reads in English (its labels are what signInWithPassword looks for); the account's language takes over
  // once signed in (PIN-154).
  await context.addInitScript(([, s]: [Language, Scheme]) => {
    if (!localStorage.getItem("pinch:appLanguage")) localStorage.setItem("pinch:appLanguage", "en");
    localStorage.setItem("pinch.themePreference", s);
    localStorage.setItem("pinch.themePack", "mist");
  }, [language, scheme] as [Language, Scheme]);
  await writeAccountPrefs({ locale: language, prefs: { scheme, pack: "mist", measurement: "original" } }, email, PASSWORD);
  const page = await context.newPage();
  await page.goto(`/app/auth?mode=signin&next=${encodeURIComponent(path)}`);
  await signInWithPassword(page, email, PASSWORD);
  await page.locator("#main h1:visible").waitFor();
  if (language !== "en") await page.locator(`html[lang="${language}"]`).waitFor();
  await page.waitForTimeout(300);
  return { page, context };
}

/** After the message has faded in. */
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/ask-${name}.png` });
};
const modeLabel = (page: Page, name: string) => page.locator("label").filter({ has: page.getByRole("radio", { name }) });

for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
  for (const language of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      const tag = `${viewport}-${language}-${scheme}`;
      const copy = COPY[language];

      test(`Snap's Ask mode, the wait and a question, ${tag}`, async ({ browser }) => {
        const { page, context } = await open(browser, viewport, language, scheme, "/add");
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route("**/functions/v1/ask-recipe", async (route) => {
          if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
          await held;
          return route.fulfill({
            status: 200,
            headers: { "access-control-allow-origin": "*" },
            json: { status: "needs_clarification", platform: "unknown", questions: [copy.question, { question: language === "en" ? "Quick or slow?" : "מהיר או איטי?", options: language === "en" ? ["Quick", "Slow"] : ["מהיר", "איטי"] }], tokens_charged: 0 },
          });
        });
        await modeLabel(page, copy.mode).click();
        await shot(page, `mode-${tag}`);
        await page.getByLabel(copy.label).fill(copy.vague);
        await page.getByRole("button", { name: copy.submit }).click();
        await page.getByTestId("ask-steps").waitFor();
        await page.waitForTimeout(2_500);
        await shot(page, `wait-${tag}`);
        release();
        await page.getByTestId("ask-questions").waitFor();
        await shot(page, `question-${tag}`);
        await page.getByRole("button", { name: copy.question.options[0] }).click();
        await shot(page, `question2-${tag}`);
        await context.close();
      });

      test(`a refusal, the bar's offer and an Ask recipe, ${tag}`, async ({ browser }) => {
        const { page, context } = await open(browser, viewport, language, scheme, "/add");
        await stubImports(page, {
          "ask-recipe": [
            { body: { status: "failed", platform: "unknown", code: "ask_refused", reason: "not_food", tokens_charged: 0 } },
            { body: { status: "needs_clarification", platform: "unknown", questions: [copy.question], tokens_charged: 0 } },
            {
              body: {
                status: "full",
                platform: "unknown",
                tokens_charged: 1,
                recipe: importedRecipe(copy.title, {
                  extraction_source: "invented",
                  platform: "unknown",
                  source_language: language,
                  inspired_by: [
                    { site: "example.co.il", url: "https://example.co.il/pasta" },
                    { site: "example.com", url: "https://example.com/pasta" },
                  ],
                }),
              },
            },
          ],
        });
        await modeLabel(page, copy.mode).click();
        await page.getByLabel(copy.label).fill(language === "en" ? "a recipe for a chair" : "מתכון לכיסא");
        await page.getByRole("button", { name: copy.submit }).click();
        await page.getByTestId("ask-refused").waitFor();
        await shot(page, `refused-${tag}`);

        await page.goto("/app");
        await page.locator("#main h1").first().waitFor();
        await page.getByRole("searchbox").first().fill(copy.ask);
        await page.getByTestId("ask-bar-entry").waitFor();
        await shot(page, `bar-${tag}`);
        await page.getByTestId("ask-bar-entry").click();
        await page.getByTestId("ask-questions").waitFor();
        await shot(page, `sheet-${tag}`);
        await page.getByRole("button", { name: copy.question.options[0] }).click();
        await page.getByTestId("asked-note").waitFor();
        await page.waitForTimeout(500);
        await shot(page, `recipe-${tag}`);
        await context.close();
      });

      test(`an ask refused for what it couldn't leave out, ${tag}`, async ({ browser }) => {
        const { page, context } = await open(browser, viewport, language, scheme, "/add");
        const ingredients = language === "en" ? ["peanuts", "peanut oil"] : ["בוטנים", "שמן בוטנים"];
        await stubImports(page, {
          "ask-recipe": { body: { status: "failed", platform: "unknown", code: "ask_cant_leave_out", problem: "asked_without", ingredients, tokens_charged: 0 } },
        });
        await modeLabel(page, copy.mode).click();
        await page.getByLabel(copy.label).fill(language === "en" ? "pad thai, I'm allergic to peanuts" : "פאד תאי, אני אלרגית לבוטנים");
        await page.getByRole("button", { name: copy.submit }).click();
        await page.getByTestId("ask-cant-leave-out").waitFor();
        await page.waitForTimeout(500);
        await shot(page, `cant-leave-out-${tag}`);
        await context.close();
      });
    }
  }
}
