import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { createUser, uniqueEmail } from "./admin";
import { createCreditsUser } from "./creditsSeed";
import { addListItemsAs } from "./householdSeed";
import { resetHub } from "./hubSeed";

/**
 * Things keep their size (PIN-255): a field you type in, a row that gets an error, a page while it loads, a page on the
 * way to the next. And nobody who reads another language sees the English page first.
 *
 * Nothing here depends on how fast the machine is: what has to arrive late is held back until the test has seen what
 * shows meanwhile.
 */

// Playwright hides scrollbars; with them hidden a page can't slide sideways when one comes or goes.
test.use({ locale: "en-US", viewport: { width: 1280, height: 800 }, launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const PHONE = { width: 390, height: 844 };
const password = "steady-pass-123";

async function signIn(page: Page, account: { email: string; password: string }, next: string) {
  await page.goto(`/app/auth?mode=signin&next=${encodeURIComponent(next)}`);
  await page.locator("input[type=email]").fill(account.email);
  await page.locator("input[name=password]").fill(account.password);
  await page.locator("form button[type=submit]").click();
  await expect(page.locator("#main h1:visible").first()).toBeVisible();
}

async function newCook(locale = "en") {
  const email = uniqueEmail("steady");
  await createUser(email, password, locale);
  return { email, password };
}

const widthOf = async (page: Page, selector: string) => (await page.locator(selector).filter({ visible: true }).first().boundingBox())!.width;

test.describe("a search field keeps its width when you type", () => {
  const INPUT = "input[type=search]";

  test("in the Library, the Hub and the Snap bar", async ({ page }) => {
    await signIn(page, await newCook(), "/");
    for (const path of ["/app", "/app/hub"]) {
      for (const size of [PHONE, { width: 1280, height: 800 }]) {
        await page.setViewportSize(size);
        await page.goto(path);
        const input = page.locator(INPUT).filter({ visible: true }).first();
        await expect(input).toBeVisible();
        // The one in the field: with no results, the page offers its own "Clear search" too.
        const clear = input.locator("..").getByRole("button", { name: "Clear search" });
        await expect(clear).toHaveCount(0);
        const empty = await widthOf(page, INPUT);
        await input.fill("a");
        await expect(clear).toBeVisible();
        expect(await widthOf(page, INPUT), `${path} at ${size.width}`).toBe(empty);
        await clear.click();
        await expect(input).toHaveValue("");
      }
    }

    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    const input = dialog.locator(INPUT);
    await expect(dialog.locator("kbd")).toBeVisible();
    // Its layout width: the dialog itself may still be growing into place.
    const width = () => input.evaluate((element) => (element as HTMLElement).offsetWidth);
    const empty = await width();
    await input.fill("a");
    await expect(dialog.getByRole("button", { name: "Clear search" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Add a photo/ })).toHaveCount(0);
    expect(await width()).toBe(empty);
  });
});

test("an error in an ingredient's row moves nothing under it, and is read out", async ({ page }) => {
  await signIn(page, await newCook(), "/recipe/edit");
  for (const size of [PHONE, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    const amount = page.getByRole("textbox", { name: "Amount, Ingredient 1" });
    const add = page.getByRole("button", { name: "Add ingredient" });
    const row = page.getByRole("list", { name: "Ingredients" });
    const gap = async () => (await add.boundingBox())!.y - (await row.boundingBox())!.y;
    await amount.fill("2");
    const before = await gap();

    await amount.fill("abc");
    const message = row.getByRole("alert");
    await expect(message).toHaveText(/Enter a number from/);
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(amount).toHaveAccessibleDescription(/Enter a number from/);
    expect(await gap()).toBe(before);
    // All of it can be read: on one line, over the next button and not behind it.
    const box = (await message.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(17);
    expect(box.y + box.height).toBeLessThanOrEqual((await add.boundingBox())!.y);

    await amount.fill("2");
    await expect(message).toHaveCount(0);
    expect(await gap()).toBe(before);
  }
});

/** Adds up the browser's own layout shift score (CLS), and what moved. */
async function countShifts(context: BrowserContext) {
  await context.addInitScript(() => {
    const shifts: { value: number; what: string }[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; sources: { node: Node | null }[] }[]) {
        shifts.push({ value: entry.value, what: entry.sources.map(({ node }) => (node instanceof Element ? node.outerHTML.slice(0, 120) : node?.textContent)).join("\n  ") });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** Holds back what the database answers until `release`, so the page's outline is on screen first. */
async function holdData(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rest/v1/**", async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
}

const PAGES: { path: string; outline: string | null; loaded: string }[] = [
  { path: "/app/list", outline: "#main [data-skeleton]", loaded: "#main [role=checkbox]" },
  { path: "/app/settings/credits", outline: "#credits-balance + .animate-pulse, #credits-balance ~ p[aria-hidden]", loaded: "#credits-balance ~ p[aria-live]" },
  { path: "/app/hub", outline: "#main [data-skeleton]", loaded: "#main article" },
  { path: "/app/settings/appearance", outline: null, loaded: "#main [role=radiogroup]" },
];

test.describe("a page doesn't jump when its content arrives", () => {
  test.beforeAll(async () => {
    await resetHub(Array.from({ length: 6 }, (_, index) => ({ name: `Steady dish ${index + 1}` })));
  });
  test.afterAll(async () => {
    await resetHub([]);
  });

  for (const language of ["en", "he"]) {
    test(`List, Credits, Hub and Appearance in ${language}`, async ({ page, context }) => {
      test.slow();
      const cook = await createCreditsUser({ purchased: 12, freeUsed: 3, locale: language });
      await addListItemsAs(cook, ["tomatoes", "onions", "chicken", "milk", "rice", "bread"]);
      await signIn(page, cook, "/list");
      await countShifts(context);

      for (const viewport of [PHONE, { width: 1280, height: 800 }]) {
        for (const { path, outline, loaded } of PAGES) {
          const fresh = await context.newPage();
          await fresh.setViewportSize(viewport);
          const release = await holdData(fresh);
          await fresh.goto(path);
          await expect(fresh.locator("html")).toHaveAttribute("lang", language);
          if (outline) await expect(fresh.locator(outline).filter({ visible: true }).first()).toBeVisible();
          else await expect(fresh.locator("#main h1:visible").first()).toBeVisible();
          release();
          await expect(fresh.locator(loaded).filter({ visible: true }).first()).toBeVisible();
          await fresh.waitForLoadState("networkidle");
          const shifts = await fresh.evaluate(async () => {
            // Two frames, so the last change has been drawn and scored.
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return (window as unknown as { shifts: { value: number; what: string }[] }).shifts;
          });
          const score = shifts.reduce((sum, { value }) => sum + value, 0);
          expect(score, `${path} at ${viewport.width}:\n${shifts.map(({ value, what }) => `${value.toFixed(3)} ${what}`).join("\n")}`).toBeLessThanOrEqual(0.1);
          await fresh.close();
        }
      }
    });
  }
});

test("a page stays in place on the way to one that scrolls, and under a dialog", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  for (const language of ["en", "he"]) {
    await signIn(page, await newCook(language), "/settings/legal");
    await expect(page.locator("html")).toHaveAttribute("dir", language === "he" ? "rtl" : "ltr");
    const look = () =>
      page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        return {
          scrolls: document.documentElement.scrollHeight > window.innerHeight,
          place: [box("#main").left, box("#main").right, box("aside").left],
        };
      });
    const still = await look();
    expect(still.scrolls).toBe(false);

    await page.goto("/app/recipe/edit");
    await expect(page.locator("#main h1:visible")).toBeVisible();
    const long = await look();
    expect(long.scrolls).toBe(true);
    expect(long.place).toEqual(still.place);
    // The check means nothing without a scrollbar that takes up room.
    expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(5);

    for (const path of ["/app/recipe/edit", "/app/settings/legal"]) {
      await page.goto(path);
      await expect(page.locator("#main h1:visible")).toBeVisible();
      await page.keyboard.press("Control+k");
      await expect(page.getByRole("dialog")).toBeVisible();
      expect((await look()).place, `${path} under a dialog`).toEqual(still.place);
      // The shade covers the whole window, the scrollbar's place too.
      expect(await page.evaluate(() => document.documentElement.clientWidth === window.innerWidth)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect((await look()).place, `${path} after the dialog`).toEqual(still.place);
    }
    await page.evaluate(() => localStorage.clear());
  }
});

test.describe("the page speaks your language from the start", () => {
  /** What could be read on the page, in every painted frame. */
  async function watchWords(page: Page) {
    await page.addInitScript(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const frame = () => {
        // innerText leaves out what is hidden.
        if (document.body) seen.add(document.body.innerText.replace(/\s+/g, " ").trim());
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }
  const words = (page: Page) => page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen].filter(Boolean));

  /** Calls `onHebrew` for the script with the Hebrew strings, whatever the build named it. */
  async function onHebrewStrings(page: Page, onHebrew: () => Promise<"send" | "fail">) {
    await page.route("**/_next/static/chunks/**", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (!body.includes("כיף שחזרתם")) return route.fulfill({ response });
      return (await onHebrew()) === "send" ? route.fulfill({ response }) : route.abort();
    });
  }

  const ENGLISH = /Welcome back|Sign in|Save any recipe|Skip to content|Send photos|Loading|Groceries/;

  test.describe("in Hebrew", () => {
    test.use({ locale: "he-IL" });

    for (const [path, hebrew] of [
      ["/app/auth?mode=signin", "כיף שחזרתם"],
      ["/app/welcome", "שומרים כל מתכון בשניות"],
      ["/app/phone", "שליחת תמונות"],
    ]) {
      test(`${path} never shows English first`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await watchWords(page);
        let send = () => {};
        const held = new Promise<void>((resolve) => (send = resolve));
        let asked = () => {};
        const requested = new Promise<void>((resolve) => (asked = resolve));
        await onHebrewStrings(page, async () => {
          asked();
          await held;
          return "send";
        });
        await page.goto(path, { waitUntil: "commit" });
        await requested;
        // Everything else is in, and still there is nothing to read.
        await expect(page.locator("html")).toHaveAttribute("data-language-wait", "he");
        await expect(page.locator("body")).toHaveCSS("visibility", "hidden");
        expect(await words(page)).toEqual([]);
        send();
        await expect(page.getByText(hebrew).filter({ visible: true }).first()).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        expect((await words(page)).filter((text) => ENGLISH.test(text))).toEqual([]);
        // React's complaint when the browser draws something else than the server did.
        expect(errors).toEqual([]);
      });
    }

    test("a failed download shows the page in English, and it works", async ({ page }) => {
      await onHebrewStrings(page, async () => "fail");
      await page.goto("/app/auth?mode=signin");
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.getByLabel("Email").fill("someone@example.com");
      await expect(page.getByLabel("Email")).toHaveValue("someone@example.com");
    });

    test("signed in, the first words are Hebrew too", async ({ page }) => {
      await signIn(page, await newCook("he"), "/list");
      await watchWords(page);
      await page.goto("/app/list");
      await expect(page.getByRole("heading", { level: 1, name: "רשימה" })).toBeVisible();
      expect((await words(page)).filter((text) => ENGLISH.test(text))).toEqual([]);
    });
  });

  test("an English reader's page is never held back", async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.documentElement.hasAttribute("data-language-wait")) Object.assign(window, { wasHeld: true });
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-language-wait"] });
    });
    // Without any script of the app, the server's page is there to read.
    await page.route("**/_next/static/chunks/**", (route) => (route.request().resourceType() === "script" ? route.abort() : route.fallback()));
    await page.goto("/app/welcome");
    await expect(page.getByRole("heading", { level: 1, name: /Save any recipe/ })).toBeVisible();
    expect(await page.evaluate(() => "wasHeld" in window)).toBe(false);
  });
});
