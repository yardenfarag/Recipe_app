import type { AmountGuess } from "@shared/types/recipe";
import { localSupabase } from "./env.mjs";
import { TEST_USER } from "./testUser";

/** Local Supabase's admin API, for setting up accounts and reading one-time codes. Local only (env.mjs). */
async function admin(path: string, body: unknown) {
  const { url, serviceRoleKey } = localSupabase();
  const response = await fetch(`${url}/auth/v1/admin/${path}`, {
    method: "POST",
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`admin/${path} failed (${response.status}): ${text}`);
  return JSON.parse(text);
}

export async function createUser(email: string, password: string, locale = "en") {
  return admin("users", { email, password, email_confirm: true, user_metadata: { locale } });
}

/**
 * A fresh 6-digit code for the address, as the sign-in or reset email would carry. Local Supabase sends its
 * default emails, which hold only a link, so the tests take the code from here instead of the inbox.
 */
export async function oneTimeCode(email: string, type: "magiclink" | "recovery"): Promise<string> {
  const data = await admin("generate_link", { type, email });
  const code = data.email_otp ?? data.properties?.email_otp;
  if (!/^\d{6}$/.test(code ?? "")) throw new Error(`No code in generate_link response: ${JSON.stringify(data)}`);
  return code;
}

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Puts the shared test account back to English. Tests that change the language save it on the account. */
export async function resetTestUserLanguage() {
  const { url, anonKey } = localSupabase();
  const signIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_USER.email, password: TEST_USER.password }),
  });
  if (!signIn.ok) throw new Error(`Could not sign in the test user (${signIn.status}): ${await signIn.text()}`);
  const { access_token: token } = await signIn.json();
  const reset = await fetch(`${url}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    // `prefs: null` also drops the synced theme and measurement choices (PIN-154).
    body: JSON.stringify({ data: { locale: "en", prefs: null } }),
  });
  if (!reset.ok) throw new Error(`Could not reset the test user's language (${reset.status}): ${await reset.text()}`);
}

export type SeedRecipe = {
  title: string;
  is_favorite?: boolean;
  estimated_time_minutes?: number;
  effort_level?: "Easy" | "Medium" | "Hard";
  cost_estimate?: "$" | "$$" | "$$$";
  tags?: string[];
  image_url?: string;
  servings?: number;
  /** Courses it can be served as (PIN-224). */
  courses?: string[];
  calories?: number;
  /** PIN-80: grams for all servings. */
  nutrition?: { protein_g: number; carbs_g: number; fat_g: number };
  ingredients?: { name: string; quantity: number; unit: string; metric?: { quantity: number; unit: string }; spoons?: { quantity: number; unit: string }; guess?: AmountGuess }[];
  instructions?: { step: number; text: string }[];
  source_language?: string;
  extraction_status?: "full" | "partial";
  original_url?: string;
  /** Saved translations, by language code. */
  translations?: Record<string, { title: string; ingredients: unknown[]; instructions: unknown[] }>;
  /** Seconds before now, so the order of "newest first" is known. */
  createdSecondsAgo?: number;
  /** Where it was saved from. Defaults to a website. */
  platform?: "web" | "tiktok" | "instagram" | "youtube" | "photo";
  /** Marked as cooked this many days ago. Left out: never cooked. */
  cookedDaysAgo?: number;
  /** The note the cook left for next time. */
  cookNote?: string;
  /** Adapted to the kitchen: what changed, and the recipe before (its ingredients and steps). */
  adapted?: { summary: string; ingredients: SeedRecipe["ingredients"]; instructions?: SeedRecipe["instructions"] };
  /** How many times it was cooked, with `cookedDaysAgo` as the last. Left out: once. */
  cookCount?: number;
  /** The cook's photo of the dish, on that last cook (PIN-193). */
  cookPhoto?: string;
  /** What Pinch's check found wrong in it (PIN-231). */
  checkNotes?: { kind: string; message: string; translations?: Record<string, string> }[];
  /** Leave that cook unanswered, so the Library asks how it turned out. Other seeded cooks never show the card. */
  askVerdict?: boolean;
};

/**
 * Empties the shared test account's library (recipes and collections), then fills it with `recipes`. Done as the
 * account itself, through the normal API, so the same row-level security applies as in the app.
 */
export async function resetLibrary(recipes: SeedRecipe[]): Promise<string[]> {
  const { url, anonKey } = localSupabase();
  const signIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_USER.email, password: TEST_USER.password }),
  });
  if (!signIn.ok) throw new Error(`Could not sign in the test user (${signIn.status}): ${await signIn.text()}`);
  const { access_token: token, user } = await signIn.json();
  const headers = { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=minimal" };

  for (const table of ["collections", "recipes"]) {
    const response = await fetch(`${url}/rest/v1/${table}?user_id=eq.${user.id}`, { method: "DELETE", headers });
    if (!response.ok) throw new Error(`Could not clear ${table} (${response.status}): ${await response.text()}`);
  }
  // Cooks outlive their recipe (PIN-193) and clients can't delete them. Without this only one test in a run could
  // ever see the first-cook celebration.
  const { serviceRoleKey } = localSupabase();
  const cooks = await fetch(`${url}/rest/v1/recipe_cooks?user_id=eq.${user.id}`, {
    method: "DELETE",
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
  });
  if (!cooks.ok) throw new Error(`Could not clear recipe_cooks (${cooks.status}): ${await cooks.text()}`);
  if (recipes.length === 0) return [];

  const now = Date.now();
  const rows = recipes.map((recipe, index) => ({
    user_id: user.id,
    title: recipe.title,
    is_favorite: recipe.is_favorite ?? false,
    estimated_time_minutes: recipe.estimated_time_minutes ?? null,
    effort_level: recipe.effort_level ?? null,
    cost_estimate: recipe.cost_estimate ?? null,
    tags: recipe.tags ?? [],
    image_url: recipe.image_url ?? null,
    ingredients: recipe.ingredients ?? [{ name: "salt", quantity: 1, unit: "pinch" }],
    instructions: recipe.instructions ?? [{ step: 1, text: "Cook it." }],
    servings: recipe.servings ?? 1,
    courses: recipe.courses ?? null,
    check_notes: recipe.checkNotes ?? null,
    calories: recipe.calories ?? null,
    nutrition: recipe.nutrition ?? null,
    source_language: recipe.source_language ?? "en",
    extraction_status: recipe.extraction_status ?? "full",
    original_url: recipe.original_url ?? null,
    platform: recipe.platform ?? "web",
    last_cooked_at: recipe.cookedDaysAgo == null ? null : new Date(now - recipe.cookedDaysAgo * 24 * 60 * 60 * 1000).toISOString(),
    cook_count: recipe.cookCount ?? 0,
    cook_note: recipe.cookNote ?? null,
    kitchen_adapted_summary: recipe.adapted?.summary ?? null,
    kitchen_original: recipe.adapted
      ? {
          title: recipe.title,
          servings: recipe.servings ?? 1,
          ingredients: recipe.adapted.ingredients ?? [],
          instructions: recipe.adapted.instructions ?? recipe.instructions ?? [],
          language: recipe.source_language ?? "en",
        }
      : null,
    created_at: new Date(now - (recipe.createdSecondsAgo ?? index) * 1000).toISOString(),
  }));
  const insert = await fetch(`${url}/rest/v1/recipes?select=id`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify(rows),
  });
  if (!insert.ok) throw new Error(`Could not add recipes (${insert.status}): ${await insert.text()}`);
  const ids = ((await insert.json()) as { id: string }[]).map((row) => row.id);

  // Photos are written by an Edge Function in the app, so this takes the service key too.
  for (const [index, recipe] of recipes.entries()) {
    if (recipe.cookedDaysAgo == null) continue;
    const cook = await fetch(`${url}/rest/v1/recipe_cooks?recipe_id=eq.${ids[index]}`, {
      method: "PATCH",
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ verdict: recipe.askVerdict ? null : "skipped", ...(recipe.cookPhoto ? { photo_url: recipe.cookPhoto } : {}) }),
    });
    if (!cook.ok) throw new Error(`Could not set up the cook (${cook.status}): ${await cook.text()}`);
  }

  const translations = recipes.flatMap((recipe, index) =>
    Object.entries(recipe.translations ?? {}).map(([language_code, content]) => ({ recipe_id: ids[index], language_code, ...content })),
  );
  if (translations.length > 0) {
    const added = await fetch(`${url}/rest/v1/recipe_translations`, { method: "POST", headers, body: JSON.stringify(translations) });
    if (!added.ok) throw new Error(`Could not add translations (${added.status}): ${await added.text()}`);
  }
  return ids;
}

/** A collection in the test account's Library. `resetLibrary` clears it with the recipes. */
export async function addCollection(name: string, recipeIds: string[] = []): Promise<string> {
  const { url, anonKey } = localSupabase();
  const signIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_USER.email, password: TEST_USER.password }),
  });
  if (!signIn.ok) throw new Error(`Could not sign in the test user (${signIn.status}): ${await signIn.text()}`);
  const { access_token: token, user } = await signIn.json();
  const headers = { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" };
  const created = await fetch(`${url}/rest/v1/collections?select=id`, { method: "POST", headers, body: JSON.stringify({ user_id: user.id, name }) });
  if (!created.ok) throw new Error(`Could not add a collection (${created.status}): ${await created.text()}`);
  const [{ id }] = (await created.json()) as { id: string }[];
  if (recipeIds.length > 0) {
    const rows = recipeIds.map((recipe_id) => ({ collection_id: id, recipe_id }));
    const added = await fetch(`${url}/rest/v1/collection_recipes`, { method: "POST", headers, body: JSON.stringify(rows) });
    if (!added.ok) throw new Error(`Could not fill the collection (${added.status}): ${await added.text()}`);
  }
  return id;
}
