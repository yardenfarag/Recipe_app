import { localSupabase } from "./env.mjs";
import type { SeedCard } from "./hubSeed";
import { signInTestUser } from "./hubSeed";

/** Events for the browser tests (PIN-223), in local Supabase only, written and read as the test account itself. */

async function api(path: string, init: RequestInit = {}) {
  const { url, anonKey } = localSupabase();
  const { id, token } = await signInTestUser();
  const response = await fetch(`${url}/rest/v1/${path.replace("$ME", id)}`, {
    ...init,
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
  });
  if (!response.ok) throw new Error(`${path} failed (${response.status}): ${await response.text()}`);
  const text = await response.text();
  return { id, rows: text ? JSON.parse(text) : [] };
}

export async function resetEvents(): Promise<void> {
  await api("events?user_id=eq.$ME", { method: "DELETE" });
}

export type SavedEvent = {
  id: string;
  name: string;
  event_date: string;
  people: number;
  needs: { kind: string; key: string; guests: number | null }[];
  event_dishes: { title: string; course: string; listed_at: string | null; listed_times: number | null; added_by_host: boolean }[];
  event_shares: { token: string; include_recipes: boolean } | { token: string; include_recipes: boolean }[] | null;
};

export async function readEvents(): Promise<SavedEvent[]> {
  const { rows } = await api("events?user_id=eq.$ME&select=*,event_dishes(*),event_shares(*)&order=event_date");
  return rows as SavedEvent[];
}

export async function changePeople(id: string, people: number): Promise<void> {
  await api(`events?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ people }) });
}

/** An event with the Hub recipes given, as saved. */
export async function addEvent(
  event: { name: string; daysAway: number; people?: number; needs?: SavedEvent["needs"]; courses?: Record<string, number> },
  dishes: { title: string; course: string; cardId: string }[] = [],
): Promise<string> {
  const date = new Date();
  date.setDate(date.getDate() + event.daysAway);
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  const { id: user } = await signInTestUser();
  const { rows } = await api("events", {
    method: "POST",
    body: JSON.stringify({
      user_id: user,
      name: event.name,
      event_date: day,
      people: event.people ?? 8,
      needs: event.needs ?? [],
      courses: event.courses ?? { starter: 1, main: 2, side: 1, dessert: 1 },
      missing_appliances: [],
    }),
  });
  const id = rows[0].id as string;
  if (dishes.length > 0) {
    await api("event_dishes", {
      method: "POST",
      body: JSON.stringify(dishes.map((dish, index) => ({ event_id: id, course: dish.course, position: index, title: dish.title, card_id: dish.cardId }))),
    });
  }
  return id;
}

const VEG = ["vegetarian", "pescatarian"];
const PLANTS = ["vegan", "vegetarian", "pescatarian", "dairy_free"];

/** Hub recipes for a dinner. One of the desserts and one of the mains have nuts in them. */
export const DINNER_CARDS: SeedCard[] = [
  { name: "Pepper hummus", courses: ["starter"], diets: PLANTS, contains: ["sesame"], ingredients: ["chickpeas", "red pepper", "olive oil"], appliances: ["blender"], servings: 4, minutes: 20 },
  { name: "Walnut dip", courses: ["starter"], diets: PLANTS, contains: ["tree_nuts"], ingredients: ["walnuts", "red pepper"], appliances: [], servings: 4, minutes: 15 },
  { name: "Tomato soup", courses: ["starter"], diets: PLANTS, contains: [], ingredients: ["tomatoes", "onion", "olive oil"], appliances: ["stovetop"], servings: 4, minutes: 35 },
  { name: "Lemon chicken", courses: ["main"], diets: ["dairy_free"], contains: [], ingredients: ["chicken thighs", "lemon", "olive oil"], appliances: ["oven"], servings: 4, minutes: 70 },
  { name: "Mushroom risotto", courses: ["main"], diets: VEG, contains: ["milk"], ingredients: ["arborio rice", "mushrooms", "parmesan"], appliances: ["stovetop"], servings: 4, minutes: 45 },
  { name: "Chickpea curry", courses: ["main"], diets: PLANTS, contains: [], ingredients: ["chickpeas", "coconut milk", "onion"], appliances: ["stovetop"], servings: 4, minutes: 35 },
  { name: "Cashew noodles", courses: ["main"], diets: PLANTS, contains: ["tree_nuts", "wheat"], ingredients: ["noodles", "cashews"], appliances: ["stovetop"], servings: 4, minutes: 25 },
  { name: "Green salad", courses: ["side"], diets: PLANTS, contains: [], ingredients: ["lettuce", "cucumber", "lemon"], appliances: [], servings: 4, minutes: 10 },
  { name: "Roast carrots", courses: ["side"], diets: PLANTS, contains: [], ingredients: ["carrots", "olive oil"], appliances: ["oven"], servings: 4, minutes: 40 },
  { name: "Olive oil cake", courses: ["dessert"], diets: VEG, contains: ["eggs", "wheat"], ingredients: ["flour", "eggs", "olive oil"], appliances: ["oven"], servings: 8, minutes: 55 },
  { name: "Fruit sorbet", courses: ["dessert"], diets: PLANTS, contains: [], ingredients: ["strawberries", "sugar"], appliances: ["blender"], servings: 4, minutes: 15 },
  { name: "Almond tart", courses: ["dessert"], diets: VEG, contains: ["tree_nuts", "eggs"], ingredients: ["almonds", "eggs"], appliances: ["oven"], servings: 8, minutes: 60 },
];
