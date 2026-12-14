import { expect, test, type Page } from "@playwright/test";

import { resetLibrary } from "./admin";
import { signInWithPassword } from "./helpers";
import { resetHub } from "./hubSeed";
import { writeAccountPrefs } from "./prefsSeed";
import { resetTestUserSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/** "Made with AI" on a recipe whose post the platform labels so (PIN-227): in the Hub, and on the copy saved from it. */

const OUT = process.env.SCREENSHOTS;

test.beforeEach(() => resetTestUserSettings());
test.afterAll(async () => {
  await resetHub([]);
  await writeAccountPrefs({ locale: "en", prefs: {} });
  await resetTestUserSettings();
});

async function signIn(page: Page) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

const tag = (page: Page) => page.getByTestId("ai-label");

test("a labelled Hub recipe says so, and so does the copy saved from it", async ({ page }) => {
  await resetLibrary([]);
  const [labelled, plain] = await resetHub([
    { name: "Glass Cake", platform: "tiktok", tiktokId: "7700000000000000227", ai_label: "tiktok" },
    { name: "Leek Soup", platform: "tiktok" },
  ]);
  await signIn(page);

  await page.goto(`/app/hub/${plain.public_slug}`);
  await expect(page.getByRole("heading", { level: 1, name: plain.title })).toBeVisible();
  await expect(tag(page)).toHaveCount(0);

  await page.goto(`/app/hub/${labelled.public_slug}`);
  await tag(page).click();
  await expect(page.getByRole("dialog", { name: "TikTok labels this post as made with AI" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tag(page)).toBeFocused();

  await page.getByRole("button", { name: "Add to Library" }).first().click();
  await page.waitForURL(/\/app\/recipe\//);
  await expect(tag(page)).toBeVisible();
});

test("screenshots of the tag", async ({ browser }) => {
  test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");
  test.setTimeout(180_000);
  const [card] = await resetHub([{ name: "Glass Cake", platform: "tiktok", tiktokId: "7700000000000000227", ai_label: "tiktok" }]);
  const signedIn = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await signIn(await signedIn.newPage());
  const storageState = await signedIn.storageState();
  await signedIn.close();
  for (const locale of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await writeAccountPrefs({ locale, prefs: { scheme, pack: "mist", measurement: "original" } });
      for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, tablet: { width: 820, height: 1100 }, desktop: { width: 1280, height: 900 } })) {
        const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport, storageState, colorScheme: scheme, reducedMotion: "reduce" });
        await context.addInitScript(
          ([lang, theme]) => {
            localStorage.setItem("pinch:appLanguage", lang);
            localStorage.setItem("pinch.themePreference", theme);
          },
          [locale, scheme],
        );
        const page = await context.newPage();
        await page.goto(`/app/hub/${card.public_slug}`);
        await expect(tag(page)).toBeVisible();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/ai-label-${name}-${locale}-${scheme}.png` });
        await tag(page).click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${OUT}/ai-label-${name}-${locale}-${scheme}-open.png` });
        await context.close();
      }
    }
  }
});
