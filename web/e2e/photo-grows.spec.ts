import { expect, test, type Page } from "@playwright/test";

import { resetLibrary } from "./admin";
import { signInWithPassword } from "./helpers";
import { resetHub } from "./hubSeed";
import { addPlanMeals, resetMealPlan } from "./planSeed";
import { writeAccountPrefs } from "./prefsSeed";
import { TEST_USER } from "./testUser";

/** A recipe card's photo grows into the recipe's page, and shrinks back (PIN-196). */

type Box = { x: number; y: number; width: number; height: number };
type Played = { names: string[]; photo: { from: Box; to: Box } | null; finished: boolean };

const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="860"><rect width="600" height="860" fill="#b4552d"/><circle cx="300" cy="430" r="220" fill="#f2d16b"/></svg>`;

/** Keeps every view transition the page runs: what took part, and where the photo went. */
async function watchTransitions(page: Page) {
  await page.addInitScript(() => {
    const played: unknown[] = [];
    Object.assign(window, { played });
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    const box = (frame: Keyframe) => {
      const [, , , , x, y] = (/matrix\(([^)]+)\)/.exec(String(frame.transform))?.[1] ?? "").split(",").map(Number);
      return { x, y, width: parseFloat(String(frame.width)), height: parseFloat(String(frame.height)) };
    };
    document.startViewTransition = (...args: Parameters<typeof start>) => {
      const transition = start(...args);
      const entry = { names: [] as string[], photo: null as unknown, finished: false };
      played.push(entry);
      void transition.ready.then(
        () => {
          for (const animation of document.getAnimations()) {
            const effect = animation.effect as KeyframeEffect | null;
            const name = effect?.pseudoElement;
            if (!effect || !name?.startsWith("::view-transition")) continue;
            entry.names.push(name);
            if (name === "::view-transition-group(recipe-photo)") {
              const frames = effect.getKeyframes();
              entry.photo = { from: box(frames[0]), to: box(frames[frames.length - 1]) };
            }
          }
        },
        () => undefined,
      );
      void transition.finished.then(() => (entry.finished = true));
      return transition;
    };
  });
}

const played = (page: Page) => page.evaluate(() => (window as unknown as { played: Played[] }).played);
const photoMoves = async (page: Page) => (await played(page)).filter(({ photo }) => photo).map(({ photo }) => photo!);

async function openLibrary(page: Page) {
  await page.route("**/e2e-photo-*", (route) => route.fulfill({ contentType: "image/svg+xml", body: PICTURE }));
  await watchTransitions(page);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main article:visible").first()).toBeVisible();
}

const RECIPES = Array.from({ length: 24 }, (_, index) => ({ title: `E2E Photo ${index}`, image_url: `https://pictures.example/e2e-photo-${index}.svg` }));
const loaded = (page: Page, title: string) =>
  expect(page.locator("#main article:visible").filter({ has: page.getByRole("link", { name: title, exact: true }) }).locator("img").first()).toHaveCSS("opacity", "1");

test.beforeAll(() => resetLibrary(RECIPES).then(() => undefined));
test.afterAll(async () => {
  await writeAccountPrefs({ locale: "en", prefs: {} });
  await resetLibrary([]);
});

test("from far down the Library, the photo grows from its card, and Back returns it there", async ({ page }) => {
  await openLibrary(page);
  const link = page.getByRole("link", { name: "E2E Photo 3", exact: true });
  await link.scrollIntoViewIfNeeded();
  await loaded(page, "E2E Photo 3");
  // Scrolled far enough that landing at the wrong place would show.
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(150);
  await page.waitForTimeout(300);
  const card = (await page.locator("#main article:visible").filter({ has: link }).boundingBox())!;
  const place = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Photo 3" })).toBeVisible();

  const grew = (await photoMoves(page))[0];
  expect(Math.abs(grew.from.width - card.width)).toBeLessThan(3);
  expect(Math.abs(grew.from.x - card.x)).toBeLessThan(3);
  expect(Math.abs(grew.from.y - card.y)).toBeLessThan(3);
  expect(grew.to.width).toBeGreaterThan(card.width * 1.5);
  await expect.poll(async () => (await played(page)).every(({ finished }) => finished)).toBe(true);

  const before = (await photoMoves(page)).length;
  await page.getByRole("link", { name: "Back to Library" }).first().click();
  await expect.poll(async () => (await photoMoves(page)).length).toBe(before + 1);
  const shrank = (await photoMoves(page)).at(-1)!;
  expect(shrank.from.width).toBeGreaterThan(card.width * 1.5);
  expect(Math.abs(shrank.to.width - card.width)).toBeLessThan(3);
  expect(Math.abs(shrank.to.x - card.x)).toBeLessThan(3);
  expect(Math.abs(shrank.to.y - card.y)).toBeLessThan(3);
  expect(await page.evaluate(() => window.scrollY)).toBe(place);
});

test("the photo grows from a Hub card and from a planned meal too", async ({ page }) => {
  await resetHub([{ name: "Photo", image_url: "https://pictures.example/e2e-photo-hub.svg" }]);
  const [recipe] = await resetLibrary(RECIPES);
  // A day in the week the plan opens on: on Saturday and Sunday that's next week, so next Monday.
  const day = new Date();
  day.setDate(day.getDate() + (day.getDay() === 6 ? 2 : day.getDay() === 0 ? 1 : 0));
  const planned = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  await resetMealPlan();
  await addPlanMeals([{ plan_date: planned, meal: "dinner", recipe_id: recipe }]);
  await openLibrary(page);

  await page.goto("/app/hub");
  await loaded(page, "E2E Hub Photo");
  await page.getByRole("link", { name: "E2E Hub Photo", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Hub Photo" })).toBeVisible();
  expect((await photoMoves(page)).length).toBeGreaterThan(0);

  await page.goto("/app/plan");
  const meal = page.getByRole("link", { name: "E2E Photo 0", exact: true });
  await expect(page.locator('#main img[src$="e2e-photo-0.svg"]:visible').first()).toHaveJSProperty("complete", true);
  await meal.click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Photo 0" })).toBeVisible();
  expect((await photoMoves(page)).length).toBeGreaterThan(0);
  await resetMealPlan();
  await resetHub([]);
});

test("in Hebrew the moving photo is on the screen", async ({ page }) => {
  await openLibrary(page);
  await writeAccountPrefs({ locale: "he", prefs: {} });
  await page.evaluate(() => localStorage.setItem("pinch:appLanguage", "he"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await loaded(page, "E2E Photo 23");
  // Holds the animation halfway, to look at it.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((...args: Parameters<typeof start>) => {
      const transition = start(...args);
      void transition.ready.then(() => {
        for (const animation of document.getAnimations()) {
          if (!(animation.effect as KeyframeEffect).pseudoElement?.startsWith("::view-transition")) continue;
          animation.pause();
          animation.currentTime = 150;
        }
        document.documentElement.dataset.held = "";
      });
      return transition;
    }) as typeof document.startViewTransition;
  });
  await page.getByRole("link", { name: "E2E Photo 23", exact: true }).click();
  await expect(page.locator("html[data-held]")).toBeAttached();
  // The animation's layer isn't in the page, so only a picture shows where it is: look for the photo's yellow.
  const picture = (await page.screenshot()).toString("base64");
  const yellow = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let at = 0; at < data.length; at += 4) if (Math.abs(data[at] - 242) < 12 && Math.abs(data[at + 1] - 209) < 12 && Math.abs(data[at + 2] - 107) < 12) count += 1;
    return count;
  }, picture);
  expect(yellow).toBeGreaterThan(20_000);
});

test("a photo that hasn't loaded never grows as an empty box", async ({ page }) => {
  await openLibrary(page);
  await page.route("**/e2e-photo-*", () => new Promise(() => undefined));
  await page.reload();
  await page.getByRole("link", { name: "E2E Photo 23", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Photo 23" })).toBeVisible();
  expect(await photoMoves(page)).toEqual([]);
});

test("a card loads its small copy, which grows into the page, and the full photo takes its place (PIN-258)", async ({ page }) => {
  const stored = (name: string) => `https://pictures.example/storage/v1/object/public/recipe-thumbnails/web/e2e-photo-${name}.jpg`;
  await resetLibrary([
    { title: "E2E Copied", image_url: stored("copied") },
    { title: "E2E No copy", image_url: stored("new") },
  ]);
  const asked: string[] = [];
  page.on("request", (request) => void (request.url().includes("/e2e-photo-") && asked.push(request.url())));
  await openLibrary(page);
  // Registered last, so it answers first: this photo has no copies yet.
  await page.route("**/e2e-photo-new.jpg.*", (route) => route.fulfill({ status: 400, json: { error: "not_found" } }));
  await page.reload();
  await loaded(page, "E2E Copied");
  await loaded(page, "E2E No copy");
  expect(asked).toContain(`${stored("copied")}.card.jpg`);
  expect(asked).not.toContain(stored("copied"));
  expect(asked).toContain(stored("new"));

  await page.getByRole("link", { name: "E2E Copied", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Copied" })).toBeVisible();
  expect((await photoMoves(page)).length).toBe(1);
  const photo = page.locator("[data-recipe-cover] img").last();
  await expect(photo).toHaveAttribute("src", stored("copied"));
  await expect(photo).toHaveCSS("opacity", "1");
  await resetLibrary(RECIPES);
});

test("with reduced motion nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLibrary(page);
  await loaded(page, "E2E Photo 23");
  await page.getByRole("link", { name: "E2E Photo 23", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Photo 23" })).toBeVisible();
  const names = (await played(page)).flatMap((entry) => entry.names);
  expect(names.some((name) => name.startsWith("::view-transition-new"))).toBe(true);
  expect(names).not.toContain("::view-transition-group(recipe-photo)");
});

test("a browser without view transitions just opens the recipe", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Document.prototype, "startViewTransition", { value: undefined }));
  await openLibrary(page);
  await loaded(page, "E2E Photo 23");
  await page.getByRole("link", { name: "E2E Photo 23", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Photo 23" })).toBeVisible();
});
