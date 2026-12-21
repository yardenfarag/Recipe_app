/**
 * The Pinchat panel on the phone (PIN-245), with the shared controller behind it and a server the test plays.
 * React Native Testing Library v14: render and fireEvent are async, always await them.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import type { ChatFetch, ChatFetchResponse } from '@shared/lib/recipeChat/api';
import { createChatController, type ChatController } from '@shared/lib/recipeChat/controller';
import { fixedText } from '@shared/lib/recipeChat/fixedTexts';
import { conversationKey, type ChatStorage } from '@shared/lib/recipeChat/store';

import { RecipeChatPanel, type RecipeChatPanelProps } from './RecipeChatPanel';

const h = vi.hoisted(() => ({
  spoken: [] as { text: string; language?: string }[],
  stopSpeech: vi.fn(async () => undefined),
  announce: vi.fn((_words: string) => undefined),
  askConfirm: vi.fn(async (_options: Record<string, unknown>) => true),
  pickChatPhoto: vi.fn(async (_source: string): Promise<unknown> => null),
  openLegalUrl: vi.fn(async (_url: string) => undefined),
  haptics: { tick: vi.fn(), error: vi.fn() },
  logTap: vi.fn((_id: string) => undefined),
}));

vi.mock('@shared/lib/supabase/client', () => ({
  supabaseEndpoint: () => ({ url: 'https://example.test', key: 'anon' }),
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
}));
vi.mock('expo-speech', () => ({
  VoiceQuality: { Default: 'Default', Enhanced: 'Enhanced' },
  speak: (text: string, options: { language?: string }) => h.spoken.push({ text, language: options.language }),
  stop: h.stopSpeech,
  getAvailableVoicesAsync: async () => [],
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false, textAlign: 'left', writingDirection: 'ltr' }) }));
vi.mock('@/lib/interactionLog', () => ({ logTap: h.logTap }));
vi.mock('@/lib/a11y', () => ({ announce: h.announce }));
vi.mock('@/lib/haptics', () => ({ haptics: h.haptics }));
vi.mock('@/lib/dialog', () => ({ askConfirm: h.askConfirm }));
vi.mock('@/lib/legal', () => ({ LEGAL_URLS: { privacy: 'https://pinch-app.io/privacy.html' }, openLegalUrl: h.openLegalUrl }));
vi.mock('@/lib/chat/chatPhoto', () => ({ pickChatPhoto: h.pickChatPhoto }));
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: ({ name }: { name: string }) => <Text testID={`icon-${name}`} /> };
});
vi.mock('react-native-svg', async () => {
  const { View } = await import('react-native');
  const nothing = () => null;
  return { default: View, Circle: nothing, Defs: nothing, LinearGradient: nothing, Path: nothing, Rect: nothing, Stop: nothing };
});
vi.mock('react-native-reanimated', async () => {
  const { View } = await import('react-native');
  return {
    default: { View },
    Easing: { inOut: () => undefined, sin: undefined },
    cancelAnimation: () => undefined,
    interpolate: () => 1,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    withRepeat: (value: number) => value,
    withTiming: (value: number) => value,
  };
});

const recipe = { kind: 'library', id: '0b0e7c7e-1111-4111-8111-111111111111' } as const;
const TICKET = 'aaaaaaaaaaaaaaaa.bbbb';
const DONE = { type: 'done', outcome: 'answered', counted: true, left: { questions: 19, photos: 10 }, ticket: TICKET, cut: false };
const PHOTO = { base64: 'QUJD', thumbnail: 'data:image/jpeg;base64,QUJD' };

function memoryStorage(): ChatStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    keys: () => [...data.keys()],
  };
}

function json(body: unknown, status = 200): ChatFetchResponse {
  return { ok: status < 400, status, text: async () => JSON.stringify(body) };
}

/** An answer the test writes by hand. Aborting the request (Stop) ends it with an error, as a dropped connection does. */
function liveStream(signal?: AbortSignal) {
  const encoder = new TextEncoder();
  const queue: (Uint8Array | 'end')[] = [];
  let wake: (() => void) | null = null;
  let aborted = false;
  signal?.addEventListener('abort', () => {
    aborted = true;
    wake?.();
  });
  const response: ChatFetchResponse = {
    ok: true,
    status: 200,
    text: async () => '',
    body: {
      getReader: () => ({
        async read() {
          for (;;) {
            if (aborted) throw new Error('aborted');
            const next = queue.shift();
            if (next === 'end') return { done: true };
            if (next) return { done: false, value: next };
            await new Promise<void>((resolve) => (wake = resolve));
          }
        },
        cancel: () => undefined,
      }),
    },
  };
  return {
    response,
    send(events: unknown[]) {
      queue.push(encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')));
      wake?.();
    },
    end() {
      queue.push('end');
      wake?.();
    },
  };
}

let storage: ReturnType<typeof memoryStorage>;
let calls: Record<string, any>[];
let streams: ReturnType<typeof liveStream>[];
let left: { questions: number; photos: number };
let voteStatus: number;
let reportStatus: number;
let chat: ChatController;
const onClose = vi.fn();

const server: ChatFetch = async (_url, init) => {
  const body = JSON.parse(init.body) as Record<string, any>;
  calls.push(body);
  if (body.action === 'open') return json({ status: 'ok', suggestions: ['Can I freeze it?', 'What if I have no lemons?'], left });
  if (body.action === 'vote') return json({ status: 'ok' }, voteStatus);
  if (body.action === 'report') return json({ status: 'ok' }, reportStatus);
  const stream = liveStream(init.signal);
  streams.push(stream);
  return stream.response;
};

function Harness(props: Partial<RecipeChatPanelProps>) {
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  return (
    <RecipeChatPanel
      session={{ chat, state }}
      active
      recipe={recipe}
      recipeTitle="Lemon cake"
      view={null}
      servings={null}
      step={null}
      onClose={onClose}
      {...props}
    />
  );
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const calledActions = () => calls.map((call) => call.action);
const asks = () => calls.filter((call) => call.action === 'ask');

async function openPanel(options: { props?: Partial<RecipeChatPanelProps> } = {}) {
  const view = await render(<Harness {...options.props} />);
  await settle();
  return view;
}

async function ask(question: string) {
  await fireEvent.changeText(screen.getByTestId('chat-input'), question);
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await settle();
}

/** The server writes the answer to the question asked last. */
async function answer(events: unknown[], end = true) {
  const stream = streams[streams.length - 1];
  await act(async () => {
    stream.send(events);
    if (end) stream.end();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await settle();
}

beforeAll(() => {
  initI18n('en');
});

beforeEach(() => {
  vi.clearAllMocks();
  h.spoken.length = 0;
  h.askConfirm.mockResolvedValue(true);
  h.pickChatPhoto.mockResolvedValue(null);
  // Answers appear a sentence at a time, as for someone who asked for less motion.
  vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  storage = memoryStorage();
  calls = [];
  streams = [];
  left = { questions: 20, photos: 10 };
  voteStatus = 200;
  reportStatus = 200;
  let id = 0;
  chat = createChatController({ fetch: server, storage, userId: 'u1', recipe, newId: () => `m${(id += 1)}` });
});

describe('before the first question', () => {
  it('opens straight to the box, and says what is sent and kept when asked', async () => {
    await openPanel();
    expect(calledActions()).toEqual(['open']);
    expect(screen.getByTestId('chat-input')).toBeTruthy();

    h.askConfirm.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByRole('button', { name: 'About Pinchat' }));
    await settle();
    const asked = h.askConfirm.mock.calls[0][0] as { title: string; message: string };
    expect(asked).toMatchObject({ title: 'About Pinchat', confirmLabel: 'Privacy Policy', cancelLabel: 'Got it' });
    expect(asked.message).toMatch(/are sent to the AI services/);
    expect(asked.message).toMatch(/stays on this device for 24 hours/);
    expect(asked.message).toMatch(/Pinchat can be wrong/);
    expect(h.openLegalUrl).not.toHaveBeenCalled();

    // "What gets sent?", beside the line about what is kept, says the same. Its other button opens the policy.
    await fireEvent.press(screen.getByText('What gets sent?'));
    await settle();
    expect(h.askConfirm).toHaveBeenCalledTimes(2);
    expect(h.openLegalUrl).toHaveBeenCalledWith('https://pinch-app.io/privacy.html');
  });

  it('greets with the questions written for this recipe, and names the recipe', async () => {
    await openPanel();
    expect(screen.getByText('Lemon cake')).toBeTruthy();
    expect(screen.getByText('Stuck? Ask about this recipe')).toBeTruthy();
    expect(screen.getAllByTestId('chat-suggestion')).toHaveLength(2);
    expect(screen.getByText(/Kept on this device for 24 hours\. Pinch doesn’t save it\./)).toBeTruthy();
    expect(screen.getByText('Pinchat is AI and can be wrong. Check anything important yourself.')).toBeTruthy();
    // No way to start over a conversation that hasn't started.
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull();
  });

  it('says so when the account does not have Pinchat, with no box to type in', async () => {
    chat = createChatController({
      fetch: async () => json({ status: 'failed', code: 'not_enabled' }, 404),
      storage,
      userId: 'u1',
      recipe,
    });
    await openPanel();
    expect(within(screen.getByTestId('chat-blocked')).getByText('Pinchat isn’t available on your account yet.')).toBeTruthy();
    expect(screen.queryByTestId('chat-input')).toBeNull();
  });

  it('closes from its own button', async () => {
    await openPanel();
    await fireEvent.press(screen.getByRole('button', { name: 'Close Pinchat' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('asking', () => {
  it('sends a suggested question at once, with where the cook is', async () => {
    await openPanel({ props: { step: { current: 3, total: 5 }, servings: 6, view: 'he' } });
    expect(screen.getByText('Step 3 of 5 · Lemon cake')).toBeTruthy();

    await fireEvent.press(screen.getByText('Can I freeze it?'));
    await settle();
    expect(asks()).toHaveLength(1);
    expect(asks()[0]).toMatchObject({ question: 'Can I freeze it?', step: 3, servings: 6, view: 'he', language: 'en', photo: null, recipe });
    expect(screen.getByText('Thinking')).toBeTruthy();
    expect(h.announce).toHaveBeenCalledWith('Thinking');
    // The box is busy: Stop is offered in place of Send.
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  it('shows the answer as its sentences arrive, then reads it to a screen reader once', async () => {
    await openPanel();
    await ask('Can I freeze it?');
    expect(screen.getByText('Can I freeze it?')).toBeTruthy();
    expect(screen.getByTestId('chat-input').props.value).toBe('');

    await answer([{ type: 'text', text: 'Yes, for up to a month. ' }], false);
    expect(screen.getByTestId('chat-answer-text').props.children).toBe('Yes, for up to a month. ');
    expect(screen.queryByText('Thinking')).toBeNull();

    await answer([{ type: 'text', text: 'Wrap it well.' }, DONE]);
    expect(screen.getByTestId('chat-answer-text').props.children).toBe('Yes, for up to a month. Wrap it well.');
    expect(h.announce).toHaveBeenCalledWith('Yes, for up to a month. Wrap it well.');
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy();
  });

  it('puts what the cook avoids above the answer, and the food thermometer note under it', async () => {
    await openPanel();
    await ask('Is it done?');
    await answer([
      { type: 'warning', kind: 'avoid', allergens: ['peanuts'], items: ['kiwi'], dislikes: ['coriander'] },
      { type: 'warning', kind: 'baby', foods: ['honey'] },
      { type: 'warning', kind: 'pet', pet: 'dog', foods: ['chocolate'] },
      { type: 'text', text: 'It looks close.' },
      { type: 'note', kind: 'doneness', foods: ['meat'] },
      DONE,
    ]);

    const allergy = within(screen.getByTestId('chat-allergy-warning'));
    expect(allergy.getByText(/^From your allergies: .*Peanuts.*kiwi/)).toBeTruthy();
    expect(allergy.getByText('This answer mentions it. Check labels yourself before you use anything.')).toBeTruthy();
    expect(within(screen.getByTestId('chat-baby-warning')).getByText(/No honey before age one/)).toBeTruthy();
    expect(within(screen.getByTestId('chat-pet-warning')).getByText('Not sure about a food? Ask your vet.')).toBeTruthy();
    expect(within(screen.getByTestId('chat-dislike-warning')).getByText(/coriander/)).toBeTruthy();
    const doneness = within(screen.getByTestId('chat-doneness'));
    expect(doneness.getByText('A photo can’t show that food is safe to eat')).toBeTruthy();
    expect(doneness.getByText(/Chicken and turkey: 74°C/)).toBeTruthy();

    // A screen reader hears the warnings before the answer, as they are on screen.
    const heard = h.announce.mock.calls.map(([words]) => words).find((words) => words.includes('It looks close.')) ?? '';
    expect(heard.indexOf('From your allergies')).toBeGreaterThanOrEqual(0);
    expect(heard.indexOf('From your allergies')).toBeLessThan(heard.indexOf('It looks close.'));
  });

  it('shows an emergency text as an alert and reads it out the moment it arrives', async () => {
    await openPanel();
    await ask('My friend can’t breathe after eating this');
    const words = fixedText('emergency_allergy', 'en');
    await answer([{ type: 'fixed', topic: 'emergency_allergy', language: 'en' }], false);
    expect(h.announce).toHaveBeenCalledWith(`This may be an emergency. ${words}`);

    await answer([{ type: 'done', outcome: 'fixed', counted: false, left: { questions: 20, photos: 10 }, ticket: null, cut: false }]);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('This may be an emergency')).toBeTruthy();
    expect(within(alert).getByText(words)).toBeTruthy();
    // A text people wrote has no thumbs, and it didn't "stop early".
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bad answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report this answer' })).toBeNull();
    expect(screen.queryByText('The answer stopped early.')).toBeNull();
    // Not read a second time when the answer ends.
    expect(h.announce.mock.calls.filter(([heard]) => heard.includes(words))).toHaveLength(1);
  });

  it('says what went wrong, that it did not count, and asks again on "Try again"', async () => {
    await openPanel();
    await ask('Can I freeze it?');
    await answer([{ type: 'error', code: 'failed', left: { questions: 20, photos: 10 } }]);

    const failed = within(screen.getByTestId('chat-failed'));
    expect(failed.getByText('Couldn’t answer that. Try again.')).toBeTruthy();
    expect(failed.getByText('This one didn’t count toward today’s questions.')).toBeTruthy();
    expect(h.announce).toHaveBeenCalledWith('Couldn’t answer that. Try again.');

    await fireEvent.press(failed.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(asks()).toHaveLength(2);
    expect(asks()[1].question).toBe('Can I freeze it?');
    expect(screen.queryByTestId('chat-failed')).toBeNull();
  });

  it('puts the question back in the box when Stop comes before any word', async () => {
    await openPanel();
    await ask('Can I freeze it?');
    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));
    await settle();
    expect(screen.getByTestId('chat-input').props.value).toBe('Can I freeze it?');
    expect(screen.queryByTestId('chat-turn')).toBeNull();
    expect(screen.getByTestId('chat-empty')).toBeTruthy();
  });

  it('keeps what was said when Stop comes midway, and says the answer stopped early', async () => {
    await openPanel();
    await ask('Can I freeze it?');
    await answer([{ type: 'text', text: 'Yes, for up to a month. ' }], false);
    await fireEvent.press(screen.getByRole('button', { name: 'Stop' }));
    await settle();
    expect(screen.getByTestId('chat-answer-text').props.children).toBe('Yes, for up to a month.');
    expect(screen.getByText('The answer stopped early.')).toBeTruthy();
    expect(screen.getByTestId('chat-input').props.value).toBe('');
  });
});

describe('the box', () => {
  it('counts from 400 characters and will not send more than 500', async () => {
    await openPanel();
    await fireEvent.changeText(screen.getByTestId('chat-input'), 'a'.repeat(399));
    expect(screen.queryByText('399 / 500')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('chat-input'), 'a'.repeat(400));
    expect(screen.getByText('400 / 500')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('chat-input'), 'a'.repeat(501));
    expect(screen.getByTestId('chat-note').props.children).toBe('That’s too long. Use up to 500 characters.');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await settle();
    expect(asks()).toHaveLength(0);
  });

  it('does not send an empty question', async () => {
    await openPanel();
    await fireEvent.changeText(screen.getByTestId('chat-input'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await settle();
    expect(asks()).toHaveLength(0);
  });

  it('says how many questions are left when few are, and when none are', async () => {
    left = { questions: 2, photos: 10 };
    await openPanel();
    expect(screen.getByTestId('chat-note').props.children).toBe('2 questions left today');

    await ask('One more?');
    await answer([{ type: 'text', text: 'Yes.' }, { ...DONE, left: { questions: 0, photos: 10 } }]);
    expect(screen.getByTestId('chat-note').props.children).toMatch(/^You’ve used today’s 20 questions\. You can ask again/);
    // Still open for typing: an emergency is always answered.
    expect(screen.getByTestId('chat-input')).toBeTruthy();
  });

  it('takes a photo or picks one, shows it, and sends it with the question', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    h.pickChatPhoto.mockResolvedValue(PHOTO);
    await openPanel();

    await fireEvent.press(screen.getByRole('button', { name: 'Add a photo' }));
    const [title, , buttons] = alert.mock.calls[0];
    expect(title).toBe('Add a photo');
    expect(buttons?.map((button) => button.text)).toEqual(['Take a photo', 'Choose a photo', 'Cancel']);
    await act(async () => buttons?.[0].onPress?.());
    expect(h.pickChatPhoto).toHaveBeenCalledWith('camera');
    expect(within(screen.getByTestId('chat-photo-preview')).getByLabelText('The photo you added')).toBeTruthy();

    // A photo alone is a question.
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await settle();
    expect(asks()[0]).toMatchObject({ question: '', photo: 'QUJD' });
    expect(screen.getByText('Looking at your photo')).toBeTruthy();
    expect(screen.queryByTestId('chat-photo-preview')).toBeNull();
    // Only the small copy is kept with the conversation.
    await answer([{ type: 'text', text: 'Golden.' }, DONE]);
    const kept = storage.data.get(conversationKey('u1', recipe)) ?? '';
    expect(kept).toContain(PHOTO.thumbnail);
    alert.mockRestore();
  });

  it('can drop the photo again, and says so when one could not be read', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    h.pickChatPhoto.mockResolvedValueOnce(PHOTO).mockResolvedValueOnce('unreadable');
    await openPanel();

    await fireEvent.press(screen.getByRole('button', { name: 'Add a photo' }));
    await act(async () => alert.mock.calls[0][2]?.[1].onPress?.());
    expect(h.pickChatPhoto).toHaveBeenCalledWith('library');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove the photo' }));
    expect(screen.queryByTestId('chat-photo-preview')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Add a photo' }));
    await act(async () => alert.mock.calls[1][2]?.[1].onPress?.());
    expect(screen.getByTestId('chat-note').props.children).toBe('Couldn’t read this photo. Try another one.');
    expect(screen.queryByTestId('chat-photo-preview')).toBeNull();
    alert.mockRestore();
  });

  it('offers no photo once today’s photo questions are used', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    left = { questions: 12, photos: 0 };
    await openPanel();
    expect(screen.getByTestId('chat-note').props.children).toBe('You’ve used today’s 10 photo questions. You can still type a question.');
    await fireEvent.press(screen.getByRole('button', { name: 'You’ve used today’s 10 photo questions. You can still type a question.' }));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});

describe('under an answer', () => {
  async function answered(photo = false) {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    if (photo) h.pickChatPhoto.mockResolvedValue(PHOTO);
    await openPanel();
    if (photo) {
      await fireEvent.press(screen.getByRole('button', { name: 'Add a photo' }));
      await act(async () => alert.mock.calls[0][2]?.[0].onPress?.());
    }
    await ask('Can I freeze it?');
    await answer([{ type: 'text', text: 'Yes, for up to a month.' }, DONE]);
    alert.mockRestore();
  }

  it('saves a thumb and says thanks, in the panel, where it can be seen', async () => {
    await answered();
    await fireEvent.press(screen.getByRole('button', { name: 'Good answer' }));
    await settle();
    expect(calls[calls.length - 1]).toEqual({ action: 'vote', ticket: TICKET, vote: 'up' });
    expect(screen.getByRole('button', { name: 'Good answer' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('chat-turn-note').props.children).toBe('Thanks. That helps us make Pinchat better.');
    expect(h.announce).toHaveBeenCalledWith('Thanks. That helps us make Pinchat better.');
  });

  it('logs the same tap for either thumb: the tap log has the account, and a vote is not tied to a cook', async () => {
    await answered();
    h.logTap.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Good answer' }));
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Bad answer' }));
    await settle();
    expect(h.logTap.mock.calls.map(([id]) => id)).toEqual(['recipe_chat.vote', 'recipe_chat.vote']);
  });

  it('has no thumbs and no report on an answer that came without a ticket', async () => {
    await openPanel();
    await ask('Can I freeze it?');
    await answer([{ type: 'text', text: 'Yes, for up to a month.' }, { ...DONE, ticket: null }]);
    expect(screen.getByTestId('chat-answer-text').props.children).toBe('Yes, for up to a month.');
    expect(screen.getByRole('button', { name: 'Read this answer aloud' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bad answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report this answer' })).toBeNull();
  });

  it('takes the thumb back and says so when it could not be saved', async () => {
    voteStatus = 500;
    await answered();
    await fireEvent.press(screen.getByRole('button', { name: 'Bad answer' }));
    await settle();
    expect(screen.getByRole('button', { name: 'Bad answer' }).props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByTestId('chat-turn-note').props.children).toBe('Couldn’t save your vote. Try again.');
  });

  it('reads the answer aloud, and stops', async () => {
    await answered();
    await fireEvent.press(screen.getByRole('button', { name: 'Read this answer aloud' }));
    expect(h.spoken.map((item) => item.text)).toEqual(['Yes, for up to a month.']);
    await fireEvent.press(screen.getByRole('button', { name: 'Stop reading' }));
    expect(h.stopSpeech).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Read this answer aloud' })).toBeTruthy();
  });

  it('reports an answer after saying what is sent, without the photo unless it is ticked', async () => {
    await answered(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Report this answer' }));
    const form = within(screen.getByTestId('chat-report'));
    expect(form.getByText(/This sends your question and this answer to the Pinch team/)).toBeTruthy();
    const box = form.getByRole('checkbox', { name: 'Include my photo' });
    expect(box.props.accessibilityState).toMatchObject({ checked: false });

    await fireEvent.changeText(form.getByLabelText('What was wrong? (optional)'), 'Wrong amount');
    await fireEvent.press(form.getByRole('button', { name: 'Send report' }));
    await settle();
    expect(calls[calls.length - 1]).toEqual({
      action: 'report',
      ticket: TICKET,
      recipe,
      question: 'Can I freeze it?',
      answer: 'Yes, for up to a month.',
      note: 'Wrong amount',
      photo: null,
    });
    // Back in the conversation, which says it was sent.
    expect(screen.queryByTestId('chat-report')).toBeNull();
    expect(screen.getByText('Reported')).toBeTruthy();
    expect(screen.getByTestId('chat-turn-note').props.children).toBe('Report sent. Thank you.');
    expect(screen.queryByRole('button', { name: 'Report this answer' })).toBeNull();
  });

  it('sends the photo with a report only when its box is ticked', async () => {
    await answered(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Report this answer' }));
    const form = within(screen.getByTestId('chat-report'));
    await fireEvent.press(form.getByRole('checkbox', { name: 'Include my photo' }));
    await fireEvent.press(form.getByRole('button', { name: 'Send report' }));
    await settle();
    expect(calls[calls.length - 1]).toMatchObject({ action: 'report', photo: 'QUJD' });
  });

  it('has no photo box for a question without one, and stays on the form when sending fails', async () => {
    reportStatus = 500;
    await answered();
    await fireEvent.press(screen.getByRole('button', { name: 'Report this answer' }));
    const form = within(screen.getByTestId('chat-report'));
    expect(form.queryByRole('checkbox')).toBeNull();
    await fireEvent.press(form.getByRole('button', { name: 'Send report' }));
    await settle();
    expect(form.getByText('Couldn’t send the report. Try again.')).toBeTruthy();

    await fireEvent.press(form.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('chat-report')).toBeNull();
    expect(screen.getByRole('button', { name: 'Report this answer' })).toBeTruthy();
  });

  it('starts over after the phone’s own "are you sure", and removes the kept conversation', async () => {
    await answered();
    expect(storage.data.has(conversationKey('u1', recipe))).toBe(true);

    h.askConfirm.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Start over' }));
    await settle();
    expect(h.askConfirm).toHaveBeenCalledWith({
      title: 'Start over?',
      message: 'This removes the conversation from this device.',
      confirmLabel: 'Start over',
      destructive: true,
    });
    expect(screen.getByTestId('chat-turn')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Start over' }));
    await settle();
    expect(screen.queryByTestId('chat-turn')).toBeNull();
    expect(screen.getByTestId('chat-empty')).toBeTruthy();
    expect(storage.data.has(conversationKey('u1', recipe))).toBe(false);
  });
});

describe('coming back to a conversation', () => {
  it('keeps a question that was typed and not sent while the panel was closed', async () => {
    const first = await openPanel();
    await fireEvent.changeText(screen.getByTestId('chat-input'), 'Can I use but');
    await first.unmount();

    await openPanel();
    expect(screen.getByTestId('chat-input').props.value).toBe('Can I use but');
    // Sent, it is gone from the box for good.
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await settle();
    await answer([{ type: 'text', text: 'Yes.' }, DONE]);
    await screen.unmount();
    await openPanel();
    expect(screen.getByTestId('chat-input').props.value).toBe('');
  });

  it('shows what was kept on the phone, simply there, with its tools', async () => {
    const first = await openPanel();
    await ask('Can I freeze it?');
    await answer([{ type: 'text', text: 'Yes, for up to a month.' }, DONE]);
    await first.unmount();

    let id = 10;
    chat = createChatController({ fetch: server, storage, userId: 'u1', recipe, newId: () => `m${(id += 1)}` });
    h.announce.mockClear();
    await openPanel();
    expect(screen.getByText('Can I freeze it?')).toBeTruthy();
    expect(screen.getByTestId('chat-answer-text').props.children).toBe('Yes, for up to a month.');
    expect(screen.getByRole('button', { name: 'Good answer' })).toBeTruthy();
    // An old answer is not read out again.
    expect(h.announce).not.toHaveBeenCalled();
  });
});
