/**
 * One person's flow through the app, in words, for the admin People page (admin_user_flow).
 *
 * The raw log is screen views, tap ids ("settings.avatar.food.pizza"), auth events and saved settings. This turns
 * each session into a short story: where they went (stops), what they did there (steps), with repeats folded
 * ("Next step ×6"), plus the recipes they saved and the credits they bought at the moment they happened. `flowHabits`
 * sums the sessions up: when they use Pinch, on what, for how long, and what they reach for most.
 *
 * Pure: both admin apps can use it. Tap ids nobody has described yet still read ("Pantry › scan › retake").
 */
import { isThemePackId, ThemePacks } from '../constants/themes';
import { deviceName, featureName, humanize, type UserDetail } from './adminDashboard';
import { getAppLanguageLabel, isAppLanguageCode } from './appLanguages';

// What admin_user_flow returns --------------------------------------------------------------------------------------

export type FlowEventKind = 'screen' | 'tap' | 'auth' | 'setting';

export type FlowEvent = {
  kind: FlowEventKind;
  name: string;
  screen: string | null;
  properties: Record<string, unknown> | null;
  at: string;
  /** False for the guest steps of a session they signed into partway. */
  signed_in: boolean;
};

export type FlowSessionRow = {
  session_id: string;
  platform: string | null;
  app_version: string | null;
  started_at: string;
  last_at: string;
  event_count: number;
  events: FlowEvent[];
};

export type UserFlowPage = { sessions: FlowSessionRow[]; has_more: boolean };

// What the page draws -----------------------------------------------------------------------------------------------

/** `setting`: a saved choice. `milestone`: signed up, saved a recipe, bought credits. `muted`: closing a sheet and such. */
export type FlowTone = 'setting' | 'milestone' | 'bad' | 'muted';

export type FlowStep = { at: string; text: string; tone?: FlowTone; detail?: string; count?: number };

/** A screen they were on, and what they did there. */
export type FlowStop = { at: string; place: string; steps: FlowStep[] };

export type FlowSession = {
  id: string;
  device: string;
  appVersion: string | null;
  startedAt: string;
  endedAt: string;
  minutes: number;
  /** The places in order, repeats folded: "Library → Recipe → Cook mode". */
  path: string[];
  stops: FlowStop[];
  /** They started as a guest and signed in or up during this session. */
  signedInPartway: boolean;
  settingsChanged: number;
};

/** Something from the account's records (a saved recipe, a purchase) to show in the session it happened in. */
export type FlowExtra = { at: string; text: string; tone?: FlowTone; detail?: string };

// Places ------------------------------------------------------------------------------------------------------------

const PLACES: Record<string, string> = {
  '/(tabs)': 'Library',
  '/(tabs)/index': 'Library',
  '/(tabs)/favorites': 'Favourites',
  '/(tabs)/hub': 'Hub',
  '/(tabs)/add': 'Snap',
  '/(tabs)/list': 'Shopping list',
  '/(tabs)/plan': 'Meal plan',
  '/(tabs)/settings': 'Settings',
  '/plan': 'Meal plan',
  '/pantry': 'Pantry',
  '/pantry-intro': 'Pantry intro',
  '/recipe/[id]': 'Recipe',
  '/recipe/[id]/edit': 'Recipe editor',
  '/recipe/edit': 'Recipe editor',
  '/recipe/new': 'Write a recipe',
  '/recipe/preview': 'Recipe preview',
  '/hub/[id]': 'Hub recipe',
  '/s/[token]': 'Shared recipe',
  '/c/[token]': 'Shared collection',
  '/c/[token]/[recipeId]': 'Recipe in a shared collection',
  '/welcome': 'Welcome',
  '/auth': 'Sign in',
  '/auth-callback': 'Sign in',
  '/reset-password': 'Reset password',
  '/onboarding': 'Onboarding',
  '/first-recipes': 'First recipes picker',
  '/cookbook': 'Cookbook',
  '/whatsapp-import': 'WhatsApp import',
  '/join/[code]': 'Household invite',
};

/** "/(tabs)/hub" → "Hub", "/settings/appearance" → "Settings › Appearance", "/admin/users" → "Admin › Users". */
export function placeName(route: string | null | undefined): string {
  if (!route) return 'App';
  const known = PLACES[route];
  if (known) return known;
  const parts = route
    .split('/')
    .filter((part) => part && !/^\(.*\)$/.test(part) && !/^\[.*\]$/.test(part))
    .map((part) => humanize(part.replaceAll('-', '_')));
  return parts.length ? parts.join(' › ') : 'App';
}

// Settings ----------------------------------------------------------------------------------------------------------

const AVATAR_EMOJI: Record<string, string> = {
  spaghetti: '🍝',
  pizza: '🍕',
  avocado: '🥑',
  egg: '🍳',
  sushi: '🍣',
  donut: '🍩',
  strawberry: '🍓',
  dumpling: '🥟',
  cupcake: '🧁',
  broccoli: '🥦',
  taco: '🌮',
  cookie: '🍪',
};

function avatarName(id: string): string {
  const emoji = AVATAR_EMOJI[id];
  return emoji ? `${emoji} ${id}` : humanize(id).toLowerCase();
}

function languageName(code: string): string {
  return isAppLanguageCode(code) ? getAppLanguageLabel(code) : code;
}

function packName(id: string): string {
  return isThemePackId(id) ? ThemePacks[id].name : humanize(id);
}

function onOff(value: unknown): string {
  return value === true || value === 'true' || value === 'on' ? 'on' : 'off';
}

function words(list: string): string {
  return list
    .split(',')
    .map((item) => humanize(item.trim()).toLowerCase())
    .filter(Boolean)
    .join(', ');
}

/** "theme" + "dark" → "Switched to dark mode". */
export function settingText(name: string, value: unknown): string {
  const v = value == null ? '' : String(value);
  switch (name) {
    case 'avatar':
      if (v === 'photo') return 'Uploaded a photo as their profile picture';
      if (v === 'none') return 'Removed their profile picture';
      return `Chose the ${avatarName(v)} avatar`;
    case 'theme':
      return v === 'system' ? 'Set the theme to follow their device' : `Switched to ${v} mode`;
    case 'theme_pack':
      return `Picked the ${packName(v)} colours`;
    case 'language':
      return `Switched the app to ${languageName(v)}`;
    case 'measurement':
      return v === 'metric' ? 'Set amounts to grams and ml' : 'Set amounts to as written (cups, spoons)';
    case 'units':
      return v === 'us' ? 'Set units to US' : 'Set units to metric';
    case 'diets':
      return v ? `Set their diet to ${words(v)}` : 'Cleared their diet';
    case 'servings':
      return v && v !== '0' ? `Set default servings to ${v}` : 'Cleared default servings';
    case 'avoid_list':
      return `Changed their avoid list (${v || 0} ${v === '1' ? 'item' : 'items'})`;
    case 'tweaks':
      return `Changed what they always use more or less of (${v || 0})`;
    case 'pets':
      return v ? `Said they have a ${words(v).replace(', ', ' and a ')}` : 'Took their pets out of their settings';
    case 'swaps':
      return `Changed their always-swap list (${v || 0})`;
    case 'pantry_staples':
      return `Changed their pantry staples (${v || 0})`;
    case 'auto_apply':
      return `Turned ${onOff(value)} “apply my kitchen to new recipes”`;
    case 'contribute_to_hub':
      return `Turned ${onOff(value)} sharing recipes with the Hub`;
    case 'emails':
      return `Turned ${onOff(value)} tips emails`;
    case 'push':
      return `Turned ${onOff(value)} push notifications`;
    case 'haptics':
      return `Turned vibration ${onOff(value)}`;
    case 'appliances':
      if (v === 'off') return 'Turned off appliance checks';
      return v === '0' ? 'Said they have none of the listed appliances' : `Set their appliances (${v} ticked)`;
    case 'household_name':
      return 'Changed their name in the household';
    default:
      return v ? `Set ${humanize(name).toLowerCase()} to ${v}` : `Changed ${humanize(name).toLowerCase()}`;
  }
}

// Auth --------------------------------------------------------------------------------------------------------------

function methodName(method: unknown): string {
  if (typeof method !== 'string' || !method) return '';
  const names: Record<string, string> = { google: 'Google', apple: 'Apple', email: 'email', password: 'a password', code: 'an email code', otp: 'an email code', magic_link: 'an email link' };
  return ` with ${names[method] ?? humanize(method).toLowerCase()}`;
}

function authStep(event: FlowEvent): Omit<FlowStep, 'at'> {
  const props = event.properties ?? {};
  if (event.name === 'auth.signup') return { text: `Signed up${methodName(props.method)}`, tone: 'milestone' };
  if (event.name === 'auth.login') return { text: `Signed in${methodName(props.method)}` };
  if (event.name === 'auth.logout') return { text: 'Signed out' };
  const failed = /^auth\.(\w+)_failed$/.exec(event.name);
  if (failed) {
    const what: Record<string, string> = { signin: 'Sign-in', signup: 'Sign-up', social: 'Google/Apple sign-in', reset: 'Password reset', update: 'Password change', code: 'Email code' };
    const reason = typeof props.reason === 'string' ? humanize(props.reason).toLowerCase() : undefined;
    return { text: `${what[failed[1]] ?? humanize(failed[1])} failed`, detail: reason, tone: 'bad' };
  }
  return { text: humanize(event.name.replace(/^auth\./, '')) };
}

// Taps --------------------------------------------------------------------------------------------------------------

/** The tap ids worth a sentence of their own. Everything else is read by the rules below. */
const TAPS: Record<string, string> = {
  'welcome.get_started': 'Tapped Get started',
  'welcome.have_account': 'Tapped “I have an account”',
  'auth.google': 'Chose Google sign-in',
  'auth.email.submit': 'Sent their email',
  'auth.code.verify': 'Entered the email code',
  'auth.code.resend': 'Asked for a new code',
  'auth.forgot_password': 'Tapped Forgot password',
  'settings.avatar.change': 'Opened the avatar picker',
  'settings.avatar.upload': 'Chose to upload a photo',
  'settings.sign_out': 'Tapped Sign out',
  'settings.share_app': 'Shared the app',
  'settings.send_feedback': 'Opened feedback',
  'settings.delete_account': 'Opened Delete account',
  'settings.delete_account_dialog.confirm': 'Deleted their account',
  'settings.haptics': 'Flipped the vibration switch',
  'settings.backup.download': 'Downloaded a backup',
  'snap.photo': 'Snapped from a photo',
  'snap.photo.camera': 'Took a photo to snap',
  'snap.photo.choose': 'Chose a photo to snap',
  'snap.pdf': 'Snapped a PDF',
  'snap.write_recipe': 'Chose to write a recipe',
  'snap.whatsapp_import': 'Opened WhatsApp import',
  'snap.use_phone': 'Used their phone to snap',
  'snap.submit_keyboard': 'Snapped a link (keyboard)',
  'snap.failed.retry': 'Retried a failed snap',
  'snap.credits.buy': 'Tapped Buy credits after a snap',
  'library.snap_bar.snap': 'Snapped a link from the Library',
  'library.snap_bar.photo': 'Snapped a photo from the Library',
  'library.snap_tile': 'Tapped the Snap tile',
  'library.recipe': 'Opened a recipe',
  'library.card': 'Opened a recipe',
  'library.list_tile.open': 'Opened a recipe',
  'library.favorites.toggle': 'Toggled Favourites only',
  'library.what_can_i_cook': 'Asked what they can cook',
  'library.fridge_match': 'Opened fridge match',
  'library.tonight.open': 'Opened tonight’s pick',
  'library.tonight.another': 'Asked for another pick for tonight',
  'library.tonight.start_cooking': 'Started cooking tonight’s pick',
  'library.collection.create': 'Created a collection',
  'library.tab.hub': 'Switched to the Hub',
  'library.tab.mine': 'Switched to their recipes',
  'hub.recipe': 'Opened a Hub recipe',
  'hub.recipe.open': 'Opened a Hub recipe',
  'hub.pull_refresh': 'Refreshed the Hub',
  'hub_recipe.add_to_library': 'Added a Hub recipe to their Library',
  'recipe.save': 'Saved the recipe',
  'recipe.favorite': 'Favourited a recipe',
  'recipe.share': 'Shared a recipe',
  'recipe.start_cooking': 'Started cooking',
  'recipe.cook_mode.open': 'Opened cook mode',
  'recipe.cooked.toggle': 'Marked a recipe cooked',
  'recipe.remix.open': 'Opened remix',
  'recipe.remix.apply': 'Applied a remix',
  'recipe.translate': 'Translated a recipe',
  'recipe.add_to_shopping_list': 'Added ingredients to the shopping list',
  'recipe.add_to_plan': 'Added a recipe to the meal plan',
  'recipe.add_to_collection': 'Added a recipe to a collection',
  'recipe.view_original': 'Opened the original post',
  'recipe.video.play': 'Played the video',
  'recipe.servings': 'Changed servings',
  'recipe.delete_dialog.confirm': 'Deleted a recipe',
  'recipe.ingredient.swap': 'Swapped an ingredient',
  'recipe.step.timer.start': 'Started a step timer',
  'recipe_preview.save': 'Saved the snapped recipe',
  'recipe_preview.discard': 'Discarded the snapped recipe',
  'recipe_editor.save': 'Saved their edits',
  'cook_mode.next_step': 'Next step',
  'cook_mode.prev_step': 'Previous step',
  'cook_mode.swipe': 'Swiped a step',
  'cook_mode.mark_cooked': 'Marked it cooked',
  'cook_mode.close': 'Left cook mode',
  'cook_mode.timer.start': 'Started a timer',
  'cook_mode.ingredients.open': 'Looked at the ingredients',
  'cook_mode.read_aloud.toggle': 'Toggled read aloud',
  'cooked_note.save': 'Wrote a cooked note',
  'cooked_note.skip': 'Skipped the cooked note',
  'first_recipes.save': 'Saved their first recipes',
  'first_recipes.continue_without': 'Skipped the first recipes',
  'first_recipe.snap': 'Snapped their first recipe',
  'shopping_list.add.submit': 'Added an item to the shopping list',
  'shopping_list.item.toggle': 'Ticked an item',
  'shopping_list.from_recipes': 'Built a list from recipes',
  'shopping_list.going_shopping': 'Went shopping',
  'shopping_list.clear_checked_dialog.confirm': 'Cleared ticked items',
  'plan.fill.fill': 'Filled the meal plan',
  'plan.open_fill': 'Opened Fill my week',
  'plan.meal.shuffle': 'Shuffled a meal',
  'plan.send.add': 'Sent the plan to the shopping list',
  'pantry.scan': 'Scanned their pantry',
  'pantry.scan_kitchen': 'Scanned their kitchen',
  'pantry.add': 'Added a pantry item',
  'pantry.review.save': 'Saved the pantry scan',
  'pantry_review.save': 'Saved the pantry scan',
  'household.invite': 'Opened Invite to household',
  'household.invite.share': 'Shared a household invite',
  'household.invite.whatsapp': 'Sent a household invite on WhatsApp',
  'household.setup.create': 'Set up a household',
  'household.join.open_list': 'Joined a household',
  'credits.buy': 'Tapped Buy credits',
  'credits.pack.buy': 'Picked a credit pack',
  'credits.sheet.close': 'Closed the credits sheet',
  'whatsapp_import.choose_file': 'Chose a WhatsApp chat',
  'whatsapp_import.import': 'Imported from WhatsApp',
  'cookbook.create': 'Started a cookbook',
  'cookbook.build.print': 'Printed a cookbook',
  'feedback.submit': 'Sent feedback',
  'support_ticket.submit': 'Sent a support ticket',
  'onboarding.heard.skip': 'Skipped “where did you hear about us”',
  'onboarding.pantry.now': 'Chose to set up the pantry now',
  'onboarding.pantry.later': 'Left the pantry for later',
  'onboarding.cook.everything': 'Said they cook everything',
  'review_prompt.requested': 'Was asked for a store review',
  'walkthrough.next': 'Walkthrough: next',
  'walkthrough.skip': 'Skipped the walkthrough',
  'nav.account_menu': 'Opened the account menu',
  'nav.account_menu.sign_out': 'Signed out from the menu',
};

const AREAS: Record<string, string> = {
  recipe: 'Recipe',
  recipe_editor: 'Recipe editor',
  recipe_preview: 'Recipe preview',
  recipe_actions: 'Recipe menu',
  settings: 'Settings',
  library: 'Library',
  household: 'Household',
  plan: 'Meal plan',
  pantry: 'Pantry',
  pantry_scan: 'Pantry scan',
  pantry_review: 'Pantry scan',
  pantry_used_up: 'Pantry',
  shopping_list: 'Shopping list',
  shopping_list_from_recipes: 'Shopping list',
  add_to_list: 'Shopping list',
  whatsapp_import: 'WhatsApp import',
  snap: 'Snap',
  snap_bar: 'Snap',
  cookbook: 'Cookbook',
  onboarding: 'Onboarding',
  nav: 'Navigation',
  auth: 'Sign in',
  cook_mode: 'Cook mode',
  cook_along: 'Cook along',
  hub: 'Hub',
  hub_recipe: 'Hub recipe',
  credits: 'Credits',
  tags: 'Tags',
  support: 'Support',
  support_ticket: 'Support',
  first_recipes: 'First recipes',
  add_to_collection: 'Collections',
  select_recipes: 'Recipe picker',
  cook_match: 'What can I cook',
  what_can_i_cook: 'What can I cook',
  shared_recipe: 'Shared recipe',
  recipe_translate: 'Translate',
  substitution: 'Substitution',
  cooked_note: 'Cooked note',
  feedback: 'Feedback',
  welcome: 'Welcome',
  admin: 'Admin',
};

/** Names a pick from the tap id's last part: a diet, a language, a theme pack. */
function pickName(value: string): string {
  if (isAppLanguageCode(value)) return languageName(value);
  if (isThemePackId(value)) return packName(value);
  return humanize(value).toLowerCase();
}

const TAP_RULES: [RegExp, (...groups: string[]) => string | Omit<FlowStep, 'at'>][] = [
  [/^settings\.avatar\.food\.(.+)$/, (id) => `Tapped the ${avatarName(id)} avatar`],
  [/^(?:settings|nav\.account_menu|onboarding)\.theme\.(light|dark|system)$/, (mode) => `Tapped ${mode === 'system' ? 'device' : mode} theme`],
  [/^(?:settings|nav\.account_menu|onboarding)\.theme_pack\.(.+)$/, (id) => `Tapped the ${packName(id)} colours`],
  [/^(?:settings|nav\.account_menu|onboarding)\.language\.(.+)$/, (code) => `Tapped ${languageName(code)}`],
  [/^(?:settings\.kitchen|onboarding)\.diet\.(.+)$/, (key) => `Tapped diet: ${pickName(key)}`],
  [/^onboarding\.cook\.diet\.(.+)$/, (key) => `Tapped diet: ${pickName(key)}`],
  [/^onboarding\.heard\.(.+)$/, (source) => ({ text: `Heard about Pinch from ${humanize(source)}`, tone: 'milestone' })],
  [/^nav\.(?:tab|sidebar)\.(.+)$/, (id) => `Went to ${humanize(id)}`],
  [/^library\.quick\.(.+)$/, (filter) => `Filtered the Library: ${pickName(filter)}`],
  [/^(library|hub)\.sort\.(.+)$/, (area, key) => `Sorted the ${humanize(area)} by ${pickName(key)}`],
  [/^snap\.submit\.(.+)$/, (what) => `Snapped (${pickName(what)})`],
  [/^snap\.intent\.(.+)$/, (what) => `Chose to snap ${pickName(what)}`],
  [/^recipe\.remix\.(?!open$|apply$|sheet$|custom$|revert$|try_another$|pick_different$)(.+)$/, (key) => `Picked remix: ${pickName(key)}`],
  [/^recipe_translate\.language\.(.+)$/, (code) => `Translated a recipe to ${languageName(code)}`],
  [/^cook_along\.height\.(.+)$/, (preset) => `Resized cook along: ${pickName(preset)}`],
  [/^settings\.appliances\.toggle\.(.+)$/, (appliance) => `Toggled appliance: ${pickName(appliance)}`],
];

/** Endings that only mean a sheet or menu was dismissed. */
const DISMISS = /\.(backdrop|close|close_button|cancel|sheet|panel|dismiss)$/;

/** Endings that read better as a verb. */
const VERBS: Record<string, string> = {
  open: 'opened',
  save: 'saved',
  submit: 'sent',
  retry: 'retried',
  toggle: 'toggled',
  delete: 'deleted',
  remove: 'removed',
  add: 'added',
  clear: 'cleared',
  share: 'shared',
  edit: 'edited',
  confirm: 'confirmed',
  rename: 'renamed',
  create: 'created',
};

function genericTap(name: string): Omit<FlowStep, 'at'> {
  const long = name.endsWith('.long');
  const id = long ? name.slice(0, -'.long'.length) : name;
  const [area, ...rest] = id.split('.');
  const areaName = AREAS[area] ?? humanize(area);
  const dismissed = DISMISS.test(id);
  const parts = rest.map((part, i) => {
    const word = part.replace(/_dialog$/, '');
    if (i === rest.length - 1 && VERBS[word]) return VERBS[word];
    return humanize(word).toLowerCase();
  });
  const text = parts.length ? `${areaName} › ${parts.join(' › ')}` : areaName;
  return { text: long ? `Long-pressed ${text}` : text, ...(dismissed ? { tone: 'muted' as const } : null) };
}

/** One tap id in words: "settings.avatar.food.pizza" → "Tapped the 🍕 pizza avatar". */
export function tapStep(name: string): Omit<FlowStep, 'at'> {
  const exact = TAPS[name];
  if (exact) return { text: exact };
  for (const [pattern, describe] of TAP_RULES) {
    const match = pattern.exec(name);
    if (match) {
      const result = describe(...match.slice(1));
      return typeof result === 'string' ? { text: result } : result;
    }
  }
  return genericTap(name);
}

/** One logged event in words. Null for events that add nothing (an untagged tap). */
export function describeEvent(event: FlowEvent): FlowStep | null {
  switch (event.kind) {
    case 'auth':
      return { at: event.at, ...authStep(event) };
    case 'setting':
      return { at: event.at, text: settingText(event.name, event.properties?.value), tone: 'setting' };
    case 'tap':
      if (event.name === 'unnamed') return null;
      return { at: event.at, ...tapStep(event.name) };
    default:
      return null;
  }
}

// Sessions ----------------------------------------------------------------------------------------------------------

/** Folds a step into the list, counting it when it repeats the one before ("Next step ×6"). */
function pushStep(steps: FlowStep[], step: FlowStep) {
  const last = steps[steps.length - 1];
  if (last && last.text === step.text && last.detail === step.detail && last.tone === step.tone) {
    last.count = (last.count ?? 1) + 1;
    return;
  }
  steps.push({ ...step });
}

/** Extras can land a little after the last tap (an extraction finishing) or before the first. */
const EXTRA_BEFORE_MS = 2 * 60_000;
const EXTRA_AFTER_MS = 5 * 60_000;

function minutesBetween(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
}

/** One session as stops and steps, with the extras that happened during it, oldest first. */
export function buildFlowSession(row: FlowSessionRow, extras: readonly FlowExtra[] = []): FlowSession {
  const events = [...row.events].sort((a, b) => a.at.localeCompare(b.at));
  const start = Date.parse(row.started_at) - EXTRA_BEFORE_MS;
  const end = Date.parse(row.last_at) + EXTRA_AFTER_MS;
  const mine = extras.filter((extra) => {
    const at = Date.parse(extra.at);
    return at >= start && at <= end;
  });

  type Item = { at: string; event?: FlowEvent; extra?: FlowExtra };
  const items: Item[] = [...events.map((event) => ({ at: event.at, event })), ...mine.map((extra) => ({ at: extra.at, extra }))].sort(
    (a, b) => a.at.localeCompare(b.at),
  );

  const stops: FlowStop[] = [];
  let current: FlowStop | null = null;
  let settingsChanged = 0;
  for (const item of items) {
    if (item.event?.kind === 'screen') {
      const place = placeName(item.event.name);
      if (current && current.place === place) continue;
      current = { at: item.at, place, steps: [] };
      stops.push(current);
      continue;
    }
    const step: FlowStep | null = item.extra ? { ...item.extra } : item.event ? describeEvent(item.event) : null;
    if (!step) continue;
    if (item.event?.kind === 'setting') settingsChanged += 1;
    if (!current) {
      current = { at: item.at, place: placeName(item.event?.screen), steps: [] };
      stops.push(current);
    }
    pushStep(current.steps, step);
  }

  const path: string[] = [];
  for (const stop of stops) if (path[path.length - 1] !== stop.place) path.push(stop.place);

  const signedIn = events.map((event) => event.signed_in);
  return {
    id: row.session_id,
    device: deviceName(row.platform),
    appVersion: row.app_version,
    startedAt: row.started_at,
    endedAt: row.last_at,
    minutes: minutesBetween(row.started_at, row.last_at),
    path,
    stops,
    signedInPartway: signedIn.length > 0 && !signedIn[0] && signedIn.includes(true),
    settingsChanged,
  };
}

/** Sessions newest first, each with the extras that happened in it. */
export function buildUserFlow(rows: readonly FlowSessionRow[], extras: readonly FlowExtra[] = []): FlowSession[] {
  return rows.map((row) => buildFlowSession(row, extras)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** The account's records worth seeing in the flow: saved recipes, purchases, failed snaps and cooked recipes. */
export function flowExtras(detail: Pick<UserDetail, 'recipes' | 'purchases' | 'ai_events' | 'events'>): FlowExtra[] {
  const extras: FlowExtra[] = [];
  for (const recipe of detail.recipes) {
    extras.push({ at: recipe.created_at, text: `Saved “${recipe.title || 'Untitled recipe'}”`, detail: recipe.platform ? humanize(recipe.platform) : undefined, tone: 'milestone' });
  }
  for (const purchase of detail.purchases) {
    extras.push({ at: purchase.created_at, text: `Bought ${purchase.credits} credits${purchase.revoked_at ? ' (refunded)' : ''}`, tone: 'milestone' });
  }
  for (const event of detail.ai_events) {
    if (!['error', 'failed', 'metering_error'].includes(event.status)) continue;
    extras.push({ at: event.created_at, text: `${featureName(event.action)} failed`, detail: event.platform ? humanize(event.platform) : undefined, tone: 'bad' });
  }
  for (const event of detail.events) {
    if (event.name === 'paywall_viewed') extras.push({ at: event.created_at, text: 'Saw the buy-credits screen', tone: 'muted' });
  }
  return extras;
}

// Habits ------------------------------------------------------------------------------------------------------------

export type Tally = { label: string; count: number };

export type FlowHabits = {
  sessions: number;
  activeDays: number;
  /** Typical session length, in minutes (the median). */
  typicalMinutes: number;
  /** Morning, afternoon, evening or night, in the viewer's timezone, most first. */
  timeOfDay: Tally[];
  devices: Tally[];
  places: Tally[];
  /** What they did most, not counting closing sheets. */
  actions: Tally[];
  settings: string[];
};

function tally(values: string[], limit = 5): Tally[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

export function partOfDay(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 22) return 'Evening';
  return 'Night';
}

/** What their sessions add up to. `hourOf` reads the hour (the viewer's local time by default). */
export function flowHabits(sessions: readonly FlowSession[], hourOf: (iso: string) => number = (iso) => new Date(iso).getHours()): FlowHabits {
  const lengths = sessions.map((s) => s.minutes).sort((a, b) => a - b);
  const mid = Math.floor(lengths.length / 2);
  const median = lengths.length === 0 ? 0 : lengths.length % 2 ? lengths[mid] : Math.round((lengths[mid - 1] + lengths[mid]) / 2);
  const steps = sessions.flatMap((s) => s.stops.flatMap((stop) => stop.steps));
  return {
    sessions: sessions.length,
    activeDays: new Set(sessions.map((s) => s.startedAt.slice(0, 10))).size,
    typicalMinutes: median,
    timeOfDay: tally(sessions.map((s) => partOfDay(hourOf(s.startedAt))), 4),
    devices: tally(sessions.map((s) => s.device), 3),
    places: tally(sessions.flatMap((s) => s.path), 6),
    actions: tally(
      steps.filter((step) => step.tone !== 'muted' && step.tone !== 'setting').flatMap((step) => Array(step.count ?? 1).fill(step.text) as string[]),
      6,
    ),
    settings: steps.filter((step) => step.tone === 'setting').map((step) => step.text),
  };
}
