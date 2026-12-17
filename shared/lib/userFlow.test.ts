import { describe, expect, it } from 'vitest';

import {
  buildFlowSession,
  buildUserFlow,
  describeEvent,
  flowExtras,
  flowHabits,
  partOfDay,
  placeName,
  settingText,
  tapStep,
  type FlowEvent,
  type FlowSessionRow,
} from './userFlow';

function ev(kind: FlowEvent['kind'], name: string, at: string, extra: Partial<FlowEvent> = {}): FlowEvent {
  return { kind, name, screen: null, properties: {}, at, signed_in: true, ...extra };
}

function session(id: string, events: FlowEvent[], overrides: Partial<FlowSessionRow> = {}): FlowSessionRow {
  const times = events.map((e) => e.at).sort();
  return {
    session_id: id,
    platform: 'ios',
    app_version: '1.0.12',
    started_at: times[0],
    last_at: times[times.length - 1],
    event_count: events.length,
    events,
    ...overrides,
  };
}

describe('placeName', () => {
  it('names the main tabs and routes', () => {
    expect(placeName('/(tabs)')).toBe('Library');
    expect(placeName('/(tabs)/hub')).toBe('Hub');
    expect(placeName('/recipe/[id]')).toBe('Recipe');
  });

  it('reads routes nobody named', () => {
    expect(placeName('/settings/recipe-preferences')).toBe('Settings › Recipe preferences');
    expect(placeName('/admin/users')).toBe('Admin › Users');
    expect(placeName(null)).toBe('App');
  });
});

describe('settingText', () => {
  it('says what a setting was changed to', () => {
    expect(settingText('avatar', 'pizza')).toBe('Chose the 🍕 pizza avatar');
    expect(settingText('avatar', 'photo')).toBe('Uploaded a photo as their profile picture');
    expect(settingText('theme', 'dark')).toBe('Switched to dark mode');
    expect(settingText('pets', 'dog,cat')).toBe('Said they have a dog and a cat');
    expect(settingText('pets', '')).toBe('Took their pets out of their settings');
    expect(settingText('theme', 'system')).toBe('Set the theme to follow their device');
    expect(settingText('theme_pack', 'mist')).toBe('Picked the Mist Drift colours');
    expect(settingText('language', 'he')).toBe('Switched the app to Hebrew');
    expect(settingText('diets', 'vegan,gluten_free')).toBe('Set their diet to vegan, gluten free');
    expect(settingText('diets', '')).toBe('Cleared their diet');
    expect(settingText('haptics', false)).toBe('Turned vibration off');
    expect(settingText('emails', true)).toBe('Turned on tips emails');
    expect(settingText('avoid_list', '1')).toBe('Changed their avoid list (1 item)');
  });

  it('reads a setting nobody described', () => {
    expect(settingText('font_size', 'large')).toBe('Set font size to large');
    expect(settingText('household_photo', undefined)).toBe('Changed household photo');
  });
});

describe('tapStep', () => {
  it('uses the sentence written for a tap', () => {
    expect(tapStep('recipe.save').text).toBe('Saved the recipe');
  });

  it('reads picks out of the tap id', () => {
    expect(tapStep('settings.avatar.food.taco').text).toBe('Tapped the 🌮 taco avatar');
    expect(tapStep('onboarding.diet.vegan').text).toBe('Tapped diet: vegan');
    expect(tapStep('nav.account_menu.language.ar').text).toBe('Tapped Arabic');
    expect(tapStep('onboarding.heard.tiktok')).toEqual({ text: 'Heard about Pinch from Tiktok', tone: 'milestone' });
  });

  it('reads any other tap by its parts', () => {
    expect(tapStep('pantry.scan.retake').text).toBe('Pantry › scan › retake');
    expect(tapStep('household.invite.stop').text).toBe('Household › invite › stop');
    expect(tapStep('plan.meal.open').text).toBe('Meal plan › meal › opened');
    expect(tapStep('library.card.long').text).toBe('Long-pressed Library › card');
  });

  it('greys out closing a sheet', () => {
    expect(tapStep('add_to_list.cancel')).toEqual({ text: 'Shopping list › cancel', tone: 'muted' });
    expect(tapStep('recipe.more.backdrop').tone).toBe('muted');
  });
});

describe('describeEvent', () => {
  it('describes auth events', () => {
    expect(describeEvent(ev('auth', 'auth.signup', 't', { properties: { method: 'google' } }))).toEqual({
      at: 't',
      text: 'Signed up with Google',
      tone: 'milestone',
    });
    expect(describeEvent(ev('auth', 'auth.signin_failed', 't', { properties: { reason: 'invalid_credentials' } }))).toEqual({
      at: 't',
      text: 'Sign-in failed',
      detail: 'invalid credentials',
      tone: 'bad',
    });
  });

  it('skips taps that have no name', () => {
    expect(describeEvent(ev('tap', 'unnamed', 't'))).toBeNull();
  });
});

describe('buildFlowSession', () => {
  const row = session('s1', [
    ev('screen', '/welcome', '2026-11-28T18:00:00Z', { signed_in: false }),
    ev('tap', 'welcome.get_started', '2026-11-28T18:00:10Z', { signed_in: false }),
    ev('auth', 'auth.signup', '2026-11-28T18:01:00Z', { properties: { method: 'google' } }),
    ev('screen', '/(tabs)/settings', '2026-11-28T18:02:00Z'),
    ev('tap', 'settings.avatar.change', '2026-11-28T18:02:05Z', { screen: '/(tabs)/settings' }),
    ev('setting', 'avatar', '2026-11-28T18:02:09Z', { properties: { value: 'pizza' } }),
    ev('screen', '/recipe/[id]', '2026-11-28T18:05:00Z'),
    ev('tap', 'cook_mode.next_step', '2026-11-28T18:06:00Z'),
    ev('tap', 'cook_mode.next_step', '2026-11-28T18:07:00Z'),
    ev('tap', 'cook_mode.next_step', '2026-11-28T18:08:00Z'),
    ev('screen', '/recipe/[id]', '2026-11-28T18:09:00Z'),
    ev('tap', 'unnamed', '2026-11-28T18:10:00Z'),
  ]);

  it('groups steps under the screen they happened on, repeats folded', () => {
    const flow = buildFlowSession(row);
    expect(flow.path).toEqual(['Welcome', 'Settings', 'Recipe']);
    expect(flow.stops.map((stop) => stop.steps.map((step) => [step.text, step.count]))).toEqual([
      [
        ['Tapped Get started', undefined],
        ['Signed up with Google', undefined],
      ],
      [
        ['Opened the avatar picker', undefined],
        ['Chose the 🍕 pizza avatar', undefined],
      ],
      [['Next step', 3]],
    ]);
  });

  it('knows the session length, device and that they signed up partway', () => {
    const flow = buildFlowSession(row);
    expect(flow).toMatchObject({ device: 'iPhone', minutes: 10, signedInPartway: true, settingsChanged: 1 });
  });

  it('places saved recipes and purchases in the session they happened in', () => {
    const flow = buildFlowSession(row, [
      { at: '2026-11-28T18:05:30Z', text: 'Saved “Shakshuka”', tone: 'milestone' },
      { at: '2026-11-28T18:13:00Z', text: 'Bought 25 credits', tone: 'milestone' },
      { at: '2026-11-29T09:00:00Z', text: 'Saved “Another day”', tone: 'milestone' },
    ]);
    const texts = flow.stops[2].steps.map((step) => step.text);
    expect(texts).toEqual(['Saved “Shakshuka”', 'Next step', 'Bought 25 credits']);
    expect(flow.stops.flatMap((stop) => stop.steps).some((step) => step.text.includes('Another day'))).toBe(false);
  });

  it('starts at the tap’s screen when the session has no screen view yet', () => {
    const flow = buildFlowSession(session('s2', [ev('tap', 'recipe.save', '2026-11-28T10:00:00Z', { screen: '/recipe/[id]' })]));
    expect(flow.stops).toEqual([{ at: '2026-11-28T10:00:00Z', place: 'Recipe', steps: [{ at: '2026-11-28T10:00:00Z', text: 'Saved the recipe' }] }]);
  });
});

describe('flowExtras', () => {
  it('turns the account’s records into flow steps', () => {
    const extras = flowExtras({
      recipes: [
        {
          id: 'r1', title: 'Shakshuka', platform: 'tiktok', url: null, image_url: null, source: null, status: null,
          created_at: '2026-11-28T18:05:30Z', is_favorite: false, last_cooked_at: null, ingredients: 5, minutes: 20, calories: null,
        },
      ],
      purchases: [{ created_at: '2026-11-28T18:13:00Z', product_id: 'pinch_credits_25', provider: 'polar', credits: 25, revoked_at: null }],
      ai_events: [
        { created_at: '2026-11-28T18:04:00Z', action: 'extract', status: 'failed', platform: 'instagram', source: null, cost_usd: 0, duration_ms: null, message: null },
        { created_at: '2026-11-28T18:05:00Z', action: 'extract', status: 'full', platform: 'tiktok', source: null, cost_usd: 0, duration_ms: null, message: null },
      ],
      events: [{ created_at: '2026-11-28T18:12:00Z', name: 'paywall_viewed', properties: {}, country: null }],
    });
    expect(extras.map((extra) => extra.text)).toEqual([
      'Saved “Shakshuka”',
      'Bought 25 credits',
      'Recipe extraction failed',
      'Saw the buy-credits screen',
    ]);
  });
});

describe('flowHabits', () => {
  it('sums up when, where and what', () => {
    const sessions = buildUserFlow([
      session('a', [ev('screen', '/(tabs)', '2026-11-27T19:00:00Z'), ev('tap', 'recipe.save', '2026-11-27T19:04:00Z')]),
      session('b', [ev('screen', '/(tabs)', '2026-11-28T20:00:00Z'), ev('tap', 'recipe.save', '2026-11-28T20:10:00Z'), ev('setting', 'theme', '2026-11-28T20:11:00Z', { properties: { value: 'dark' } })]),
      session('c', [ev('screen', '/(tabs)/hub', '2026-11-28T08:00:00Z'), ev('tap', 'recipe.more.backdrop', '2026-11-28T08:02:00Z')], { platform: 'web' }),
    ]);
    const habits = flowHabits(sessions, (iso) => new Date(iso).getUTCHours());
    expect(sessions.map((s) => s.id)).toEqual(['b', 'c', 'a']);
    expect(habits).toEqual({
      sessions: 3,
      activeDays: 2,
      typicalMinutes: 4,
      timeOfDay: [
        { label: 'Evening', count: 2 },
        { label: 'Morning', count: 1 },
      ],
      devices: [
        { label: 'iPhone', count: 2 },
        { label: 'Web', count: 1 },
      ],
      places: [
        { label: 'Library', count: 2 },
        { label: 'Hub', count: 1 },
      ],
      actions: [{ label: 'Saved the recipe', count: 2 }],
      settings: ['Switched to dark mode'],
    });
  });

  it('names the part of the day', () => {
    expect([4, 5, 12, 17, 22].map(partOfDay)).toEqual(['Night', 'Morning', 'Afternoon', 'Evening', 'Night']);
  });
});
