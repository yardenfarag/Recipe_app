import { expect, test, type Page } from "@playwright/test";

import { formatCount, formatUsd, type Dashboard } from "../../shared/lib/adminDashboard";
import {
  accessToken,
  adminCalls,
  createAdminPagesUsers,
  deleteAdminPagesUsers,
  purchasedCredits,
  rpcAs,
  seedFailedImport,
  seedImportBug,
  seedPreparedImport,
  seedMemberActions,
  seedMemberAsks,
  selectAs,
  type AdminPagesUsers,
  type SeedUser,
} from "./adminSeed";
import { accountMenuButton, signInWithPassword } from "./helpers";

// The admin pages (PIN-144): only admins can open them or read their data, the dashboard shows the database's
// numbers, and every page fits a laptop screen. The admin and the ordinary account are new for this file
// (adminSeed.ts); the shared test account never becomes an admin. Nothing here calls an Edge Function.

// The dashboard buckets days in the browser's timezone; the numbers are compared with the database's for the same one.
test.use({ locale: "en-US", timezoneId: "UTC", viewport: { width: 1280, height: 800 } });

let users: AdminPagesUsers;

test.beforeAll(async () => {
  users = await createAdminPagesUsers();
});

test.afterAll(async () => {
  await deleteAdminPagesUsers(users);
});

const main = (page: Page) => page.locator("#main");

async function signIn(page: Page, user: SeedUser) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, user.email, user.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

/** The page is no wider than the window: nothing to scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const ADMIN_PATHS = ["dashboard", "insights", "ask", "pinchat", "users", "usage", "imports", "logs", "activity", "messages"];

test.describe("an admin", () => {
  test("finds the admin pages in the account menu, and the dashboard shows the database's numbers", async ({ page }) => {
    await signIn(page, users.admin);
    await accountMenuButton(page).click();
    await page.getByRole("menuitem", { name: "Admin" }).click();
    await expect(page).toHaveURL(/\/app\/admin\/dashboard$/);
    await expect(page.locator("#main h1:visible")).toHaveText("Dashboard");
    await expect(page).toHaveTitle("Admin dashboard · Pinch");
    await expect(main(page).getByText("What happened in the last 30 days")).toBeVisible();

    // The same call the page makes, for the same range and timezone. Tests run one at a time, so nothing changes between.
    const dashboard = (await rpcAs(await accessToken(users.admin), "admin_dashboard", { p_days: 30, p_tz: "UTC", p_include_admins: false }))
      .body as Dashboard;
    const now = dashboard.kpis.current;
    const tiles: [string, string][] = [
      ["New sign-ups", formatCount(now.new_users)],
      ["Active people", formatCount(now.active_users)],
      ["Recipes saved", formatCount(now.recipes_saved)],
      ["Extractions", formatCount(now.extractions)],
      ["AI cost", formatUsd(now.ai_cost_usd)],
      ["Revenue (approx.)", formatUsd(now.revenue_usd)],
    ];
    for (const [label, value] of tiles) {
      await expect(main(page).getByRole("group", { name: label, exact: true }).locator("[data-stat-value]")).toHaveText(value);
    }

    // A wider range asks again.
    await main(page).getByRole("button", { name: "7 days" }).click();
    await expect(main(page).getByText("What happened in the last 7 days")).toBeVisible();

    // Every tab fits a laptop screen.
    for (const tab of ["Overview", "People", "Recipes", "Costs & revenue", "Failures"]) {
      await main(page).getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await expect(main(page).getByRole("tabpanel")).toBeVisible();
      await expectNoSidewaysScroll(page);
    }
  });

  test("opens a person's details from the People tab", async ({ page }) => {
    await signIn(page, users.admin);
    await page.goto("/app/admin/dashboard");
    await main(page).getByRole("tab", { name: /^People/ }).click();
    await main(page).getByRole("button", { name: "Everyone" }).click();
    await main(page).getByRole("searchbox", { name: "Search people by email" }).fill(users.member.email);
    await main(page).getByRole("table").getByText(users.member.email).click();
    const sheet = page.getByRole("dialog", { name: users.member.email });
    await expect(sheet).toBeVisible();
    await sheet.getByText("Paid credits left").hover();
    await expect(page.getByRole("tooltip")).toContainText("Bought or gifted credits they can still use");
    // Escape closes an open tooltip first, so leave the box before closing the sheet.
    await page.mouse.move(5, 5, { steps: 10 });
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("opens a person's flow from the People page", async ({ page }) => {
    await signIn(page, users.admin);
    await page.goto("/app/admin/users");
    await expect(page.locator("#main h1:visible")).toHaveText("People");
    await main(page).getByRole("searchbox", { name: "Search email" }).fill(users.admin.email);
    await main(page).getByRole("button", { name: `Open ${users.admin.email}: details and flow` }).click();
    const sheet = page.getByRole("dialog", { name: users.admin.email });
    await expect(sheet.getByRole("tab", { name: "Flow" })).toHaveAttribute("aria-selected", "true");
    // With sessions or without (this one may not be sent yet), the flow card is there.
    await expect(sheet.getByRole("heading", { name: "Their flow" })).toBeVisible();
    await sheet.getByRole("tab", { name: "Everything" }).click();
    await expect(sheet.getByRole("heading", { name: "Everything they did" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("grants credits to a user", async ({ page }) => {
    await signIn(page, users.admin);
    await page.goto("/app/admin/users");
    await expect(page.locator("#main h1:visible")).toHaveText("People");
    await main(page).getByRole("searchbox", { name: "Search email" }).fill(users.member.email);
    const before = await purchasedCredits(users.member.id);
    await main(page).getByLabel(`Credit amount, ${users.member.email}`).fill("10");
    await main(page).getByRole("button", { name: `Apply adjustment, ${users.member.email}` }).click();
    await expect(page.getByText(`${users.member.email} now has ${before + 10} purchased credits.`)).toBeVisible();
    await expect.poll(() => purchasedCredits(users.member.id)).toBe(before + 10);
    // Purchased is the third column.
    await expect(main(page).getByRole("row").filter({ hasText: users.member.email }).getByRole("cell").nth(2)).toHaveText(String(before + 10));

    // The same on the cost & support page, by user id.
    await page.goto("/app/admin/usage");
    await expect(page.locator("#main h1:visible")).toHaveText("Usage & support");
    await main(page).getByLabel("User ID").fill(users.member.id);
    await main(page).getByLabel("Credit amount").fill("-3");
    await main(page).getByRole("button", { name: "Apply adjustment" }).click();
    await expect(page.getByText(`User ${users.member.id.slice(0, 8)} now has ${before + 7} purchased credits.`)).toBeVisible();
    await expect.poll(() => purchasedCredits(users.member.id)).toBe(before + 7);
  });

  test("writes, saves and deletes an in-app message", async ({ page }) => {
    await signIn(page, users.admin);
    await page.goto("/app/admin/messages");
    await expect(page.locator("#main h1:visible")).toHaveText("Messages");
    await main(page).getByRole("button", { name: "New message" }).click();
    await expect(page.locator("#main h1:visible")).toHaveText("New message");
    await expectNoSidewaysScroll(page);

    const name = `E2E message ${Date.now()}`;
    await main(page).getByLabel(/^Name/).fill(name);
    await main(page).getByLabel(/^Title in English/).fill("Hello from the tests");
    await main(page).getByLabel(/^Body in English/).fill("Nothing to see.");
    await expect(main(page).getByRole("complementary", { name: "Preview" })).toBeVisible();
    await main(page).getByRole("button", { name: "Save", exact: true }).click();

    await expect(page.locator("#main h1:visible")).toHaveText("Messages");
    await expect(main(page).getByRole("status").getByText(`Saved “${name}”.`)).toBeVisible();
    const card = main(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
    await expect(card.getByText("Draft")).toBeVisible();
    await expect(card.getByText("To: Everyone signed in")).toBeVisible();

    await card.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog", { name: "Delete this message?" }).getByRole("button", { name: "Delete" }).click();
    await expect(main(page).getByRole("heading", { name })).toHaveCount(0);
  });

  test("sends a cook the recipe their link failed to give, and the cook gets it with the message", async ({ page, browser }) => {
    await seedFailedImport(users);
    await signIn(page, users.admin);
    await page.goto("/app/admin/imports");
    const row = main(page).getByRole("row").filter({ hasText: users.member.email });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Instagram limits this post by age");
    await expect(row.getByRole("cell").nth(4)).toHaveText("3");
    await expectNoSidewaysScroll(page);
    const shot = async (name: string) => {
      if (!process.env.SCREENSHOTS) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await shot("failed-imports-waiting");

    await row.getByRole("button", { name: /^Send a recipe/ }).click();
    const sheet = page.getByRole("dialog", { name: "Send a recipe" });
    await expect(sheet.getByRole("button", { name: /Honey cake/ })).toBeVisible();
    await shot("failed-imports-pick");
    await sheet.getByRole("button", { name: /Honey cake/ }).click();
    await sheet.getByLabel("Title (Hebrew)").fill("מצאנו את המתכון");
    await shot("failed-imports-message");
    await sheet.getByRole("button", { name: "Add recipe and send message" }).click();
    const confirm = page.getByRole("dialog", { name: "Add the recipe and send the message?" });
    await expect(confirm).toBeVisible();
    await shot("failed-imports-confirm");
    await confirm.getByRole("button", { name: "Add and send" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(row).toHaveCount(0);

    // The cook, on their own device: the message, then their copy of the recipe.
    const cook = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: "en-US" });
    const cookPage = await cook.newPage();
    await cookPage.goto("/app/auth?mode=signin");
    await signInWithPassword(cookPage, users.member.email, users.member.password);
    await expect(cookPage.getByText("Your recipe is here")).toBeVisible();
    if (process.env.SCREENSHOTS) await cookPage.screenshot({ path: `${process.env.SCREENSHOTS}/failed-imports-cook.png` });
    await cookPage.getByRole("link", { name: "Open the recipe" }).click();
    await expect(cookPage.locator("#main h1:visible")).toHaveText("Honey cake");
    await cook.close();

    await main(page).getByRole("button", { name: "Closed" }).click();
    await expect(row).toContainText("Honey cake");
    await main(page).getByRole("button", { name: "Refresh" }).click();
    await expect(row).toContainText("Sent, opened by the cook");
    await shot("failed-imports-closed");
  });

  test("checks the recipe the agent prepared, and nothing is sent before the last step", async ({ page }) => {
    await seedPreparedImport(users);
    await signIn(page, users.admin);
    await page.goto("/app/admin/imports");
    const row = main(page).getByRole("row").filter({ hasText: users.member.email }).filter({ hasText: "blocked.example" });
    await expect(row).toContainText("Recipe ready");
    await expectNoSidewaysScroll(page);
    const shot = async (name: string) => {
      if (!process.env.SCREENSHOTS) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await shot("agent-list");

    await row.getByRole("button", { name: /^Check and send/ }).click();
    const sheet = page.getByRole("dialog", { name: "Send a recipe" });
    await expect(sheet.getByText("This comes from another page")).toBeVisible();
    await expect(sheet.getByText("Boil the spaghetti.")).toBeVisible();
    await shot("agent-proposal");
    await sheet.getByRole("button", { name: "Use this recipe" }).click();
    await expect(sheet.getByLabel("Text (English)")).toHaveValue(/Lemon pasta/);
    await sheet.getByRole("checkbox", { name: /Email the same words/ }).scrollIntoViewIfNeeded();
    await shot("agent-message");
    await sheet.getByRole("button", { name: "Add recipe and send message" }).click();
    const confirm = page.getByRole("dialog", { name: "Add the recipe and send the message?" });
    await expect(confirm).toContainText("by email");
    await shot("agent-confirm");
    // The test above sends for real. Here the case stays open, with nothing sent.
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(row).toContainText("Recipe ready");
  });

  test("links the fix for an import that broke in our own code", async ({ page }) => {
    await seedImportBug(users);
    await signIn(page, users.admin);
    await page.goto("/app/admin/imports");
    const row = main(page).getByRole("row").filter({ hasText: users.member.email }).filter({ hasText: "broken.example" });
    await expect(row).toContainText("Looks like a bug");
    await expect(row).toContainText("Fix ready to check");
    await expectNoSidewaysScroll(page);
    const shot = async (name: string) => {
      if (!process.env.SCREENSHOTS) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await shot("bug-list");
    await row.getByRole("button", { name: /^Send a recipe/ }).click();
    const sheet = page.getByRole("dialog", { name: "Send a recipe" });
    await expect(sheet.getByRole("link", { name: /See the fix/ })).toHaveAttribute("href", "https://github.com/example/example/pull/1");
    await shot("bug-fix");
  });

  test("the Logs page lists what people did, filters it and opens the person", async ({ page }) => {
    await seedMemberActions(users.member);
    await signIn(page, users.admin);
    await page.goto("/app/admin/logs");
    await main(page).getByRole("searchbox", { name: "Search email, user id or install id" }).fill(users.member.email);
    const rows = main(page).locator("tbody tr");
    // Newest first (the account was made a moment ago), without the Hub publishing the server did by itself.
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(0)).toContainText("Signed up");
    await expect(rows.nth(1)).toContainText("Remix");
    await expect(rows.nth(2)).toContainText("to Hebrew");
    await expect(rows.nth(3)).toContainText("TikTok · from video · 1 credit");
    await expect(rows.nth(4)).toContainText("extract_gate: no_recipe");
    await expectNoSidewaysScroll(page);
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-logs.png`, fullPage: true });

    await main(page).getByRole("checkbox", { name: "Show background steps" }).check();
    await expect(rows).toHaveCount(7);
    await main(page).getByRole("button", { name: "Extractions" }).click();
    await expect(rows).toHaveCount(2);
    await rows.nth(0).getByRole("button", { name: users.member.email }).click();
    await expect(page.getByRole("dialog")).toContainText(users.member.email);
  });

  test("the Ask Pinch page counts dishes, how asks end and the recipes given again", async ({ page }) => {
    await seedMemberAsks(users.member);
    await signIn(page, users.admin);
    await page.goto("/app/admin/ask");
    // Admins are left out unless asked for: what is counted below is the member's.
    await expect(main(page).getByRole("checkbox", { name: "Include admin accounts" })).not.toBeChecked();
    await main(page).getByRole("button", { name: "7 days" }).click();
    const card = (name: string) => main(page).locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
    await expect(card("Most asked dishes").getByRole("listitem").filter({ hasText: "shakshuka" })).toContainText(/\d given again/);
    await expect(card("Most asked dishes")).toContainText("without a name");
    await expect(card("How asks end")).toContainText("Left at the questions");
    await expect(card("Recipes given again")).toContainText("when given again");
    await expect(card("Why asks were refused")).toContainText("Harmful");
    await expectNoSidewaysScroll(page);
    if (process.env.SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-ask.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-ask-phone.png`, fullPage: true });
    }
  });

  test("the Pinchat page has the launch switch, and changing it asks first", async ({ page }) => {
    const token = await accessToken(users.admin);
    await rpcAs(token, "admin_set_recipe_chat_access", { p_access: "admins" });
    await signIn(page, users.admin);
    await page.goto("/app/admin/pinchat");
    const switchGroup = main(page).getByRole("group", { name: "Who has Pinchat" });
    await expect(switchGroup.getByRole("button", { name: "Admins only" })).toHaveAttribute("aria-pressed", "true");
    await expect(main(page).getByRole("heading", { name: "Reported answers" })).toBeVisible();

    // Cancelling changes nothing.
    await switchGroup.getByRole("button", { name: "Everyone" }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(dialog).toContainText("privacy policy");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(switchGroup.getByRole("button", { name: "Admins only" })).toHaveAttribute("aria-pressed", "true");

    await switchGroup.getByRole("button", { name: "Off" }).click();
    await dialog.getByRole("button", { name: "Set to Off" }).click();
    await expect(switchGroup.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
    // The database agrees: not even an admin has it now.
    expect((await rpcAs(token, "recipe_chat_enabled", {})).body).toBe(false);

    await switchGroup.getByRole("button", { name: "Admins only" }).click();
    await dialog.getByRole("button", { name: "Set to Admins only" }).click();
    await expect(switchGroup.getByRole("button", { name: "Admins only" })).toHaveAttribute("aria-pressed", "true");
    expect((await rpcAs(token, "recipe_chat_enabled", {})).body).toBe(true);
    expect((await rpcAs(await accessToken(users.member), "recipe_chat_enabled", {})).body).toBe(false);

    // Web only: a cook has it in the web app and not on a phone, which sends no app name. An admin has it on both.
    const memberToken = await accessToken(users.member);
    await switchGroup.getByRole("button", { name: "Web only" }).click();
    await expect(dialog).toContainText("In the phone apps, only admin accounts see it");
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-pinchat-web-only.png` });
    await dialog.getByRole("button", { name: "Set to Web only" }).click();
    await expect(switchGroup.getByRole("button", { name: "Web only" })).toHaveAttribute("aria-pressed", "true");
    expect((await rpcAs(memberToken, "recipe_chat_enabled", { p_app: "web" })).body).toBe(true);
    expect((await rpcAs(memberToken, "recipe_chat_enabled", {})).body).toBe(false);
    expect((await rpcAs(token, "recipe_chat_enabled", {})).body).toBe(true);

    await switchGroup.getByRole("button", { name: "Admins only" }).click();
    await dialog.getByRole("button", { name: "Set to Admins only" }).click();
    await expect(switchGroup.getByRole("button", { name: "Admins only" })).toHaveAttribute("aria-pressed", "true");
    expect((await rpcAs(memberToken, "recipe_chat_enabled", { p_app: "web" })).body).toBe(false);
    await expectNoSidewaysScroll(page);
    if (process.env.SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-pinchat.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/admin-pinchat-phone.png`, fullPage: true });
    }
  });

  test("every admin page opens and fits a laptop screen", async ({ page }) => {
    await signIn(page, users.admin);
    const headings: Record<string, string> = {
      dashboard: "Dashboard",
      insights: "Insights",
      ask: "Ask Pinch",
      pinchat: "Pinchat",
      users: "People",
      usage: "Usage & support",
      logs: "Logs",
      imports: "Failed imports",
      activity: "Activity",
      messages: "Messages",
    };
    for (const path of ADMIN_PATHS) {
      await page.goto(`/app/admin/${path}`);
      await expect(page.locator("#main h1:visible")).toHaveText(headings[path]);
      await expect(main(page).getByRole("navigation", { name: "Admin pages" }).locator("a[aria-current=page]")).toBeVisible();
      // Let the data arrive before measuring.
      await expect(main(page).locator("[data-skeleton], [aria-busy=true]")).toHaveCount(0);
      await expect(main(page).getByRole("alert")).toHaveCount(0);
      await expectNoSidewaysScroll(page);
    }
    // Activity shows each session's platform and app version (this sign-in is one of them).
    await page.goto("/app/admin/activity");
    await main(page).getByRole("searchbox", { name: "Search email, user id or install id" }).fill(users.admin.email);
    await expect(main(page).getByRole("heading", { name: /^Sessions \(\d+\)$/ })).toBeVisible();

    // /admin opens the dashboard.
    await page.goto("/app/admin");
    await expect(page).toHaveURL(/\/app\/admin\/dashboard$/);
  });
});

test.describe("an account that isn't an admin", () => {
  test("has no admin item in the menu, and gets “not found” on every admin page", async ({ page }) => {
    await signIn(page, users.member);
    await accountMenuButton(page).click();
    await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Admin" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    for (const path of ["", ...ADMIN_PATHS]) {
      await page.goto(`/app/admin/${path}`);
      await expect(main(page).getByRole("heading", { name: "We couldn’t find that page" })).toBeVisible();
      await expect(main(page).getByRole("navigation", { name: "Admin pages" })).toHaveCount(0);
      await expect(page).toHaveTitle("We couldn’t find that page · Pinch");
    }
  });

  test("can't read or change admin data, even by calling the database directly", async () => {
    const token = await accessToken(users.member);
    for (const call of adminCalls(users.admin.id)) {
      const result = await rpcAs(token, call.name, call.args);
      const said = JSON.stringify(result.body);
      expect(result.status, `${call.name} answered ${said}`).toBeGreaterThanOrEqual(400);
      // Refused by the function's own admin check, not by a typo in the call.
      expect(said, call.name).toMatch(/forbidden|admin_only/);
    }
    // Nothing happened to the admin's account.
    expect(await purchasedCredits(users.admin.id)).toBe(0);
    expect((await rpcAs(await accessToken(users.admin), "admin_user_detail", { p_user_id: users.admin.id })).status).toBe(200);

    // Tables the admin pages read directly: row rules show this account only its own rows.
    const profiles = await selectAs(token, "profiles?select=id");
    expect(profiles.rows).toEqual([{ id: users.member.id }]);
    const notMine = `or=(user_id.is.null,user_id.neq.${users.member.id})`;
    for (const table of [
      "ai_usage_events",
      "product_events",
      "purchase_credit_grants",
      "token_ledger",
      "feedback",
      "support_tickets",
      "extract_usage_monthly",
      "interaction_events",
    ]) {
      const result = await selectAs(token, `${table}?select=user_id&${notMine}&limit=1`);
      expect(result.rows, `${table} showed someone else's rows`).toEqual([]);
    }
  });
});
