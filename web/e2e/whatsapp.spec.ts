import { expect, test, type Page, type Route } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

import { resetLibrary, resetTestUserLanguage } from "./admin";
import { localSupabase } from "./env.mjs";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { importedRecipe, PHOTO_PNG } from "./snapSeed";
import { TEST_USER } from "./testUser";

// PIN-218: recipes from a chat show in the app language as soon as the import is over. Imports are answered by a
// stub; the translations arrive a few seconds later, as in production, through the database function the server uses.

test.use({ viewport: { width: 1280, height: 900 } });

const LINK = "https://www.tiktok.com/@cook/video/7301234567890123456";
const WRITTEN = "Tomato soup\nIngredients:\n4 tomatoes\n1 onion\n2 cups water\nInstructions:\nChop the tomatoes and the onion.\nCook for 20 minutes and blend.";
const TITLES = {
  link: ["Lemon pasta", "פסטה לימון"],
  photo: ["Honey cake", "עוגת דבש"],
  text: ["Tomato soup", "מרק עגבניות"],
} as const;

type Text = { title: string; ingredients: unknown[]; instructions: unknown[] };

const service = () => {
  const { url, serviceRoleKey } = localSupabase();
  return { url, headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json" } };
};

async function setKitchen(kitchen: Record<string, unknown> | null) {
  const { url, headers } = service();
  const found = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers }).then((r) => r.json());
  const id = (found.users as { id: string; email: string }[]).find((user) => user.email === TEST_USER.email)!.id;
  const saved = await fetch(`${url}/rest/v1/profiles?id=eq.${id}`, { method: "PATCH", headers, body: JSON.stringify({ kitchen: kitchen ?? {} }) });
  if (!saved.ok) throw new Error(`Couldn't set the kitchen: ${await saved.text()}`);
  return id;
}

/** Translations wait a day for their recipe to be saved, so an earlier run's would be there before this one's. */
async function forgetWaitingTranslations(userId: string) {
  const { url, headers } = service();
  const cleared = await fetch(`${url}/rest/v1/recipe_translations_pending?user_id=eq.${userId}`, { method: "DELETE", headers });
  if (!cleared.ok) throw new Error(`Couldn't clear the waiting translations: ${await cleared.text()}`);
}

/** What extract-recipe and transform-recipe do after they have answered: hand the cook's copy its translation. */
async function translateLater(userId: string, text: Text, hebrewTitle: string) {
  await new Promise((resolve) => setTimeout(resolve, 4_000));
  const { url, headers } = service();
  const he = {
    title: hebrewTitle,
    ingredients: [{ name: "מצרך", quantity: 1, unit: "" }],
    instructions: [{ step: 1, text: "לבשל ולהגיש." }],
    translation_version: 2,
  };
  const done = await fetch(`${url}/rest/v1/rpc/remember_recipe_translations`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_user_id: userId, p_title: text.title, p_ingredients: text.ingredients, p_instructions: text.instructions, p_translations: { he } }),
  });
  if (!done.ok) throw new Error(`remember_recipe_translations failed: ${await done.text()}`);
}

async function stubServer(page: Page, userId: string) {
  const called: string[] = [];
  const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
  await page.route("**/functions/v1/**", async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const fn = new URL(request.url()).pathname.split("/functions/v1/")[1] ?? "";
    called.push(fn);
    const body = request.postDataJSON();
    const answer = (reply: unknown) => route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(reply) });
    if (fn === "extract-recipe") {
      const kind = body.url ? "link" : body.image_base64 ? "photo" : "text";
      const recipe = importedRecipe(TITLES[kind][0], kind === "link" ? { platform: "tiktok", original_url: LINK } : { platform: "unknown" });
      void translateLater(userId, recipe as Text, TITLES[kind][1]);
      return answer({ status: "full", platform: kind, recipe });
    }
    if (fn === "transform-recipe") {
      const adapted = { ingredients: [{ name: "gluten-free pasta", quantity: 200, unit: "g" }], instructions: [{ step: 1, text: "Cook the pasta." }], servings: 2, summary: "Gluten-free." };
      const hebrew = Object.values(TITLES).find(([title]) => title === body.recipe.title)![1];
      if (body.translate_to === "he") void translateLater(userId, { title: body.recipe.title, ...adapted }, hebrew);
      return answer({ status: "ok", recipe: adapted });
    }
    return route.fulfill({ status: 500, headers, contentType: "application/json", body: JSON.stringify({ error: `${fn} is not stubbed` }) });
  });
  return called;
}

test.afterEach(async () => {
  await setKitchen(null);
  await resetTestUserLanguage();
});

for (const autoApply of [false, true]) {
  test(`a chat's link, photo and written recipe are in Hebrew when the import is over${autoApply ? ", adapted to the kitchen" : ""}`, async ({ page }) => {
    await resetLibrary([]);
    const userId = await setKitchen(autoApply ? { diets: ["gluten_free"], autoApplyOnExtract: true } : null);
    await forgetWaitingTranslations(userId);
    await writeAccountPrefs({ locale: "he" });
    const called = await stubServer(page, userId);

    await page.goto("/app/auth?mode=signin&next=%2Fadd%2Fwhatsapp");
    await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    const chat = [
      `01/05/2024, 18:20 - Dana: ${LINK}`,
      "01/05/2024, 18:21 - Dana: IMG-20240501-WA0001.png (file attached)\nHoney cake recipe",
      `01/05/2024, 18:22 - Dana: ${WRITTEN}`,
    ].join("\n");
    const zip = zipSync({ "WhatsApp Chat with Family.txt": strToU8(chat), "IMG-20240501-WA0001.png": new Uint8Array(PHOTO_PNG) });
    await page.getByTestId("whatsapp-file-input").setInputFiles({ name: "WhatsApp Chat with Family.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
    for (const box of await page.getByRole("checkbox").all()) if ((await box.getAttribute("aria-checked")) !== "true") await box.click();
    await page.locator('[data-track-id="whatsapp_import.import"]:visible, button:visible:has-text("ייבוא 3")').first().click();
    await expect(page.getByRole("heading", { name: "מתרגמים את המתכונים האחרונים…" })).toBeVisible();
    await expect(page.locator("#whatsapp-done-heading")).toBeVisible({ timeout: 20_000 });

    await page.locator('#main a[href$="/app"]:visible').first().click();
    for (const [english, hebrew] of Object.values(TITLES)) {
      await expect(page.getByRole("link", { name: hebrew })).toBeVisible({ timeout: 3_000 });
      await expect(page.getByRole("link", { name: english })).toHaveCount(0);
    }
    for (const [, hebrew] of Object.values(TITLES)) {
      await page.getByRole("link", { name: hebrew }).first().click();
      await expect(page.locator("#main h1:visible")).toHaveText(hebrew);
      await expect(page.locator("#main")).toContainText("לבשל ולהגיש.");
      await page.goBack();
    }
    // Nothing was translated a second time.
    expect(called).not.toContain("translate-recipe");
    expect(called.filter((fn) => fn === "transform-recipe")).toHaveLength(autoApply ? 3 : 0);
  });
}
