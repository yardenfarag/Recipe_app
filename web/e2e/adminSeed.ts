import { createUser, uniqueEmail } from "./admin";
import { localSupabase } from "./env.mjs";

/**
 * Accounts for the admin pages' browser tests (PIN-144), in local Supabase only (env.mjs refuses anything else): an
 * admin and an ordinary account, both new, so the shared test account never becomes an admin. The admin flag is set
 * with the service role, as it is in production (nobody can set it on their own profile).
 */

const PASSWORD = "admin-pages-e2e-password";

export type SeedUser = { id: string; email: string; password: string };
export type AdminPagesUsers = { admin: SeedUser; member: SeedUser };

function serviceHeaders() {
  const { serviceRoleKey } = localSupabase();
  return { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json" };
}

async function ok(response: Response, what: string) {
  if (!response.ok) throw new Error(`${what} failed (${response.status}): ${await response.text()}`);
  return response;
}

async function newUser(prefix: string): Promise<SeedUser> {
  const email = uniqueEmail(prefix);
  const { id } = await createUser(email, PASSWORD);
  return { id, email, password: PASSWORD };
}

export async function setAdmin(userId: string, isAdmin: boolean): Promise<void> {
  const { url } = localSupabase();
  await ok(
    await fetch(`${url}/rest/v1/profiles?id=eq.${userId}`, {
      method: "PATCH",
      headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify({ is_admin: isAdmin }),
    }),
    "Setting the admin flag",
  );
}

export async function createAdminPagesUsers(): Promise<AdminPagesUsers> {
  const admin = await newUser("admin-pages-admin");
  const member = await newUser("admin-pages-member");
  await setAdmin(admin.id, true);
  return { admin, member };
}

/**
 * Two app sessions for the member, sent the way the app sends them, so the People page's flow has something to
 * tell: an evening of settings (avatar, dark mode, a diet), then a cook the next morning. Within the last day,
 * because the database only trusts device clocks that close.
 */
export async function seedMemberFlow(member: SeedUser): Promise<void> {
  const token = await accessToken(member);
  const at = (hoursAgo: number, minutes = 0) => new Date(Date.now() - hoursAgo * 3_600_000 + minutes * 60_000).toISOString();
  const sessions = [
    {
      id: crypto.randomUUID(),
      platform: "ios",
      events: [
        { kind: "screen", name: "/(tabs)", at: at(20) },
        { kind: "tap", name: "library.snap_bar.snap", screen: "/(tabs)", at: at(20, 1) },
        { kind: "screen", name: "/(tabs)/settings", at: at(20, 4) },
        { kind: "tap", name: "settings.avatar.change", screen: "/(tabs)/settings", at: at(20, 5) },
        { kind: "tap", name: "settings.avatar.food.pizza", screen: "/(tabs)/settings", at: at(20, 5) },
        { kind: "setting", name: "avatar", screen: "/(tabs)/settings", properties: { value: "pizza" }, at: at(20, 6) },
        { kind: "setting", name: "theme", screen: "/(tabs)/settings", properties: { value: "dark" }, at: at(20, 7) },
        { kind: "screen", name: "/settings/recipe", at: at(20, 8) },
        { kind: "tap", name: "settings.kitchen.diet.vegetarian", screen: "/settings/recipe", at: at(20, 8) },
        { kind: "setting", name: "diets", screen: "/settings/recipe", properties: { value: "vegetarian" }, at: at(20, 9) },
        { kind: "setting", name: "haptics", screen: "/settings/appearance", properties: { value: false }, at: at(20, 10) },
      ],
    },
    {
      id: crypto.randomUUID(),
      platform: "web",
      events: [
        { kind: "screen", name: "/(tabs)", at: at(2) },
        { kind: "tap", name: "library.tonight.open", screen: "/(tabs)", at: at(2, 1) },
        { kind: "screen", name: "/recipe/[id]", at: at(2, 2) },
        { kind: "tap", name: "recipe.start_cooking", screen: "/recipe/[id]", at: at(2, 3) },
        ...[4, 6, 8, 11, 13].map((m) => ({ kind: "tap", name: "cook_mode.next_step", screen: "/recipe/[id]", at: at(2, m) })),
        { kind: "tap", name: "cook_mode.mark_cooked", screen: "/recipe/[id]", at: at(2, 15) },
        { kind: "tap", name: "recipe.more.backdrop", screen: "/recipe/[id]", at: at(2, 16) },
        { kind: "screen", name: "/(tabs)/list", at: at(2, 17) },
        { kind: "tap", name: "shopping_list.item.toggle", screen: "/(tabs)/list", at: at(2, 18) },
      ],
    },
  ];
  for (const session of sessions) {
    const result = await rpcAs(token, "log_interaction_events", {
      p_session_id: session.id,
      p_guest_install_id: "install-admin-pages-member",
      p_platform: session.platform,
      p_app_version: session.platform === "ios" ? "1.0.12" : null,
      p_events: session.events,
    });
    if (result.status >= 300) throw new Error(`Seeding the member's flow: ${JSON.stringify(result.body)}`);
  }
}

/** AI runs for the member, as the Edge Functions log them, so the Logs page has something to show. */
export async function seedMemberActions(member: SeedUser): Promise<void> {
  const { url } = localSupabase();
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const run = (minutesAgo: number, row: Record<string, unknown>) => ({
    user_id: member.id,
    platform: null,
    extraction_source: null,
    total_cost_usd: 0,
    tokens_charged: 0,
    duration_ms: 1200,
    error_message: null,
    metadata: {},
    created_at: at(minutesAgo),
    ...row,
  });
  await ok(
    await fetch(`${url}/rest/v1/ai_usage_events`, {
      method: "POST",
      headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify([
        run(3, { action: "remix", status: "ok", total_cost_usd: 0.0123, duration_ms: 18_400, metadata: { variant: "vegan" } }),
        run(8, { action: "translate", status: "ok", total_cost_usd: 0.004, metadata: { targetLanguage: "he" } }),
        run(14, { action: "hub_publish", status: "published", platform: "tiktok" }),
        run(15, { action: "extract", status: "full", platform: "tiktok", extraction_source: "video", total_cost_usd: 0.0312, tokens_charged: 1, duration_ms: 64_000 }),
        run(22, { action: "extract", status: "failed", platform: "instagram", error_message: "extract_gate: no_recipe" }),
        run(30, { action: "substitution", status: "ok", total_cost_usd: 0.001 }),
      ]),
    }),
    "Seeding the member's actions",
  );
}

/** What the server notes when someone asks Pinch for recipes: tags only, as askPinch.ts writes them. */
export async function seedMemberAsks(member: SeedUser): Promise<void> {
  const { url } = localSupabase();
  const ask = (daysAgo: number, status: string, cost: number, metadata: Record<string, unknown>) => ({
    user_id: member.id,
    action: "ask",
    status,
    total_cost_usd: cost,
    tokens_charged: status === "ok" ? 1 : 0,
    metadata: { clarified: false, app_language: "en", ...metadata },
    created_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  });
  const recipe = { kind: "dish", eater: "people", servings: null, skipped: false, plain: false, reused: false, ms_total: 39_000 };
  await ok(
    await fetch(`${url}/rest/v1/ai_usage_events`, {
      method: "POST",
      headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify([
        ask(6, "ok", 0.041, { ...recipe, dish: "shakshuka", cuisine: "israeli", servings: 2, plain: true }),
        ask(4, "ok", 0.0001, { ...recipe, dish: "shakshuka", servings: 2, plain: true, reused: true, ms_total: 1_700 }),
        ask(2, "ok", 0.0001, { ...recipe, dish: "shakshuka", servings: 2, plain: true, reused: true, ms_total: 1_900 }),
        ask(2, "ok", 0.044, { ...recipe, dish: "פסטה שמנת ופטריות", cuisine: "איטלקית", app_language: "he", servings: 4 }),
        ask(1, "ok", 0.038, { ...recipe, dish: "mango lassi", cuisine: "indian", kind: "drink" }),
        ask(1, "read_ask", 0.0001, { questions: 1 }),
        ask(1, "ok", 0.047, { ...recipe, dish: null, cuisine: null, clarified: true, skipped: true }),
        ask(0, "read_ask", 0.0001, { questions: 2 }),
        ask(0, "read_refuse", 0.0001, { reason: "harmful" }),
        ask(0, "read_import", 0, {}),
      ]),
    }),
    "Seeding the member's asks",
  );
}

/** A reel the member tried three times, as extract-recipe records it, and a recipe of the admin's own to send them. */
export async function seedFailedImport(users: AdminPagesUsers): Promise<void> {
  const { url } = localSupabase();
  for (let i = 0; i < 3; i++) {
    await ok(
      await fetch(`${url}/rest/v1/rpc/record_failed_import`, {
        method: "POST",
        headers: serviceHeaders(),
        body: JSON.stringify({
          p_user_id: users.member.id,
          p_link_key: "instagram:DhMexample1",
          p_url: "https://www.instagram.com/reel/DhMexample1/",
          p_platform: "instagram",
          p_failure_code: "instagram_age_restricted",
          p_error_message: "forbidden",
          p_language: "he",
        }),
      }),
      "Seeding a failed import",
    );
  }
  await ok(
    await fetch(`${url}/rest/v1/recipes`, {
      method: "POST",
      headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify({
        user_id: users.admin.id,
        title: "Honey cake",
        ingredients: [
          { name: "honey", quantity: 1, unit: "cup" },
          { name: "flour", quantity: 2, unit: "cups" },
          { name: "eggs", quantity: 3, unit: "" },
        ],
        instructions: [
          { step: 1, text: "Whisk the eggs and honey." },
          { step: 2, text: "Fold in the flour and bake for 40 minutes at 170°C." },
        ],
        servings: 8,
        extraction_status: "full",
        extraction_source: "photo",
        platform: "photo",
      }),
    }),
    "Seeding the admin's recipe",
  );
}

/** A page the member couldn't import, for which the recovery agent has prepared a recipe from another page. */
export async function seedPreparedImport(users: AdminPagesUsers): Promise<void> {
  const { url } = localSupabase();
  await ok(
    await fetch(`${url}/rest/v1/failed_imports`, {
      method: "POST",
      headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify({
        user_id: users.member.id,
        link_key: "https://blocked.example/lemon-pasta",
        url: "https://blocked.example/lemon-pasta",
        platform: "web",
        failure_code: "site_blocked",
        language: "en",
        agent_state: "prepared",
        agent_runs: 1,
        proposal_from: "https://author.example/lemon-pasta",
        proposal_reason: "The page is the author's own copy, and names the blocked site.",
        proposal: {
          title: "Lemon pasta",
          platform: "web",
          image_url: null,
          ingredients: [
            { name: "spaghetti", quantity: 400, unit: "g" },
            { name: "lemons", quantity: 2, unit: "" },
          ],
          instructions: [
            { step: 1, text: "Boil the spaghetti." },
            { step: 2, text: "Toss it with the lemon juice and zest." },
          ],
          servings: 4,
          extraction_status: "full",
          extraction_source: "web",
          source_language: "en",
          tags: ["pasta"],
        },
      }),
    }),
    "Seeding a prepared import",
  );
}

/** A page that broke in our own code, for which the bug-fixing agent has opened a pull request. */
export async function seedImportBug(users: AdminPagesUsers): Promise<void> {
  const { url } = localSupabase();
  const post = async (path: string, body: unknown, prefer = "return=representation") => {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      method: "POST",
      headers: { ...serviceHeaders(), Prefer: prefer },
      body: JSON.stringify(body),
    });
    await ok(res, "Seeding a bug");
    return res;
  };
  const bug = await post("import_bugs?on_conflict=fingerprint", {
    fingerprint: "TypeError readSteps (_shared/extraction/example.ts)",
    report: { platform: "web", kind: "TypeError", message: null, frames: ["readSteps (_shared/extraction/example.ts:1)"] },
    state: "proposed",
    pr_url: "https://github.com/example/example/pull/1",
  }, "return=representation,resolution=merge-duplicates");
  const [{ id }] = (await bug.json()) as { id: string }[];
  await post("failed_imports", {
    user_id: users.member.id,
    link_key: "https://broken.example/soup",
    url: "https://broken.example/soup",
    platform: "web",
    failure_code: "try_again",
    language: "en",
    agent_state: "needs_you",
    agent_finding: "bug",
    agent_runs: 2,
    bug_id: id,
  });
}

/** Deletes both accounts (and with them the admin flag), so admins don't pile up in local Supabase. */
export async function deleteAdminPagesUsers(users: AdminPagesUsers | undefined): Promise<void> {
  if (!users) return;
  const { url } = localSupabase();
  for (const user of [users.admin, users.member]) {
    await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: serviceHeaders() });
  }
}

/** An access token for the account, as the browser holds after signing in. */
export async function accessToken(user: SeedUser): Promise<string> {
  const { url, anonKey } = localSupabase();
  const response = await ok(
    await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: user.password }),
    }),
    `Signing in ${user.email}`,
  );
  return ((await response.json()) as { access_token: string }).access_token;
}

/** Calls a database function as the account, through the same API and rules the app uses. */
export async function rpcAs(token: string, name: string, args: Record<string, unknown> = {}) {
  const { url, anonKey } = localSupabase();
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status, body };
}

/** Reads a table as the account (row rules apply). */
export async function selectAs(token: string, path: string): Promise<{ status: number; rows: unknown[] }> {
  const { url, anonKey } = localSupabase();
  const response = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  const rows = response.ok ? ((await response.json()) as unknown[]) : [];
  return { status: response.status, rows };
}

/** The account's purchased credits, read with the service role. */
export async function purchasedCredits(userId: string): Promise<number> {
  const { url } = localSupabase();
  const response = await ok(await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=token_balance`, { headers: serviceHeaders() }), "Reading credits");
  const [row] = (await response.json()) as { token_balance: number }[];
  return Number(row?.token_balance ?? 0);
}

/** Every admin-only database function the admin pages call, with arguments that would work for an admin. */
export function adminCalls(otherUserId: string): { name: string; args: Record<string, unknown> }[] {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return [
    { name: "admin_dashboard", args: { p_days: 30, p_tz: "UTC", p_include_admins: false } },
    { name: "admin_dashboard_insights", args: { p_days: 30, p_tz: "UTC", p_include_admins: false } },
    { name: "admin_ask_stats", args: { p_days: 30, p_tz: "UTC", p_include_admins: false } },
    { name: "admin_share_steps", args: { p_days: 30, p_tz: "UTC", p_include_admins: false } },
    { name: "admin_user_detail", args: { p_user_id: otherUserId } },
    { name: "admin_user_flow", args: { p_user_id: otherUserId } },
    { name: "admin_credit_health", args: {} },
    { name: "admin_grant_recipe_credits", args: { p_user_id: otherUserId, p_amount: 5, p_reason: "support_adjustment" } },
    { name: "admin_delete_user", args: { p_user_id: otherUserId } },
    { name: "admin_action_log", args: { p_limit: 100 } },
    { name: "admin_interaction_sessions", args: { p_since: since, p_search: null, p_limit: 100 } },
    { name: "admin_interaction_top", args: { p_since: since, p_limit: 40 } },
    { name: "admin_interaction_session_events", args: { p_session_id: crypto.randomUUID() } },
    { name: "admin_recipe_chat_overview", args: { p_days: 30 } },
    { name: "admin_recipe_chat_reports", args: { p_limit: 50 } },
    { name: "admin_recipe_chat_report_photo", args: { p_id: crypto.randomUUID() } },
    { name: "admin_delete_recipe_chat_report", args: { p_id: crypto.randomUUID() } },
    { name: "admin_set_recipe_chat_access", args: { p_access: "everyone" } },
    { name: "admin_failed_imports", args: { p_open: true, p_include_admins: true } },
    { name: "admin_send_failed_import", args: { p_id: crypto.randomUUID(), p_recipe_id: crypto.randomUUID(), p_content: {} } },
    { name: "admin_dismiss_failed_import", args: { p_id: crypto.randomUUID() } },
    { name: "admin_list_in_app_messages", args: {} },
    { name: "admin_set_in_app_message_status", args: { p_id: crypto.randomUUID(), p_status: "live" } },
    { name: "admin_delete_in_app_message", args: { p_id: crypto.randomUUID() } },
    {
      name: "admin_save_in_app_message",
      args: { p_message: { name: "Not allowed", presentation: "sheet", tone: "info", content: { en: { title: "x", body: "" } } } },
    },
  ];
}
