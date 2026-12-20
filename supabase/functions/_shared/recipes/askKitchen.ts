import type { Db } from '../core/supabaseAdmin.ts';
import {
  type AvoidList,
  cleanAvoidItems,
  dislikeInstruction,
  fitInstruction,
  isAllergenKey,
  MAX_DISLIKES,
  MAX_OTHER_ALLERGIES,
} from './remixAvoidList.ts';

/**
 * What an Ask Pinch recipe is written for, from the cook's kitchen profile (`profiles.kitchen`, PIN-105, ADR 039).
 *
 * - The avoid list always holds: the writer never adds an allergen on its own (ADR 045).
 * - Diets, always-swaps, dislikes and tweaks only when the cook turned on "Make every recipe mine"
 *   (`autoApplyOnExtract`): changing ingredients needs a yes (ADR 039).
 * - Pets never change a recipe (ADR 044), and servings and measures are shown by the app, so neither is here.
 *
 * The profile is the app's JSON, read from the database, so everything is checked and anything odd is dropped.
 */
export type AskKitchen = {
  avoid: AvoidList;
  /** The diets and swaps to write the recipe for, or null when there are none or adapting is off. */
  adapt: string | null;
  /** The cook's diets, also when adapting is off: an ask that goes against one gets a question (askRead.ts). */
  diets: string[];
};

export const EMPTY_ASK_KITCHEN: AskKitchen = {
  avoid: { allergies: [], otherAllergies: [], dislikes: [] },
  adapt: null,
  diets: [],
};

const DIET_KEY = /^[a-z][a-z_]{1,29}$/;
const MAX_DIETS = 6;
const MAX_SWAPS = 10;
const MAX_TWEAKS = 10;

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** The parts of a stored kitchen profile that shape an Ask recipe. */
export function askKitchenFrom(raw: unknown): AskKitchen {
  const profile = record(raw);
  const avoid: AvoidList = {
    allergies: [...new Set(list(profile.allergies).filter(isAllergenKey))],
    otherAllergies: cleanAvoidItems(profile.otherAllergies, MAX_OTHER_ALLERGIES),
    dislikes: cleanAvoidItems(profile.dislikes, MAX_DISLIKES),
  };
  const diets = list(profile.diets)
    .filter((d): d is string => typeof d === 'string' && DIET_KEY.test(d))
    .map((d) => d.replace(/_/g, ' '))
    .slice(0, MAX_DIETS);
  if (profile.autoApplyOnExtract !== true) return { avoid, adapt: null, diets };

  const swaps = list(profile.alwaysSwap)
    .map(record)
    .map((s) => ({ from: cleanAvoidItems([s.from], 1)[0], to: cleanAvoidItems([s.to], 1)[0] }))
    .filter((s) => s.from && s.to)
    .slice(0, MAX_SWAPS);
  const tweaks = list(profile.tweaks)
    .map(record)
    .map((t) => ({ kind: t.kind === 'more' || t.kind === 'less' ? t.kind : null, food: cleanAvoidItems([t.food], 1)[0] }))
    .filter((t) => t.kind && t.food)
    .slice(0, MAX_TWEAKS);

  const adapt = fitInstruction([
    ...diets.map((d) => `Make it ${d}`),
    ...swaps.map((s) => `Always swap ${s.from} for ${s.to}`),
    dislikeInstruction(avoid.dislikes),
    ...tweaks.map((t) => `Use ${t.kind} ${t.food}`),
  ]);
  return { avoid, adapt, diets };
}

/** The settings an ask can go against, as the reader sees them. Null when the cook set none. */
export function kitchenSettings({ avoid, diets }: AskKitchen): Record<string, string[]> | null {
  const settings = {
    allergies: [...avoid.allergies.map((key) => key.replace(/_/g, ' ')), ...avoid.otherAllergies],
    diets,
    dislikes: avoid.dislikes,
  };
  const set = Object.entries(settings).filter(([, items]) => items.length > 0);
  return set.length ? Object.fromEntries(set) : null;
}

/**
 * The cook's profile for an ask. Throws when it can't be read: an ask with the allergies silently missing is worse than
 * a free "try again" (askPinch.ts).
 */
export async function loadAskKitchen(admin: Db, userId: string): Promise<AskKitchen> {
  const { data, error } = await admin.from('profiles').select('kitchen').eq('id', userId).maybeSingle();
  if (error) throw new Error(`kitchen profile read failed: ${error.message}`);
  return askKitchenFrom((data as { kitchen?: unknown } | null)?.kitchen);
}
