import { describe, expect, it } from 'vitest';

import { createEventReader } from './api';
import {
  answerLanguage,
  canAddPhoto,
  chatHistory,
  type ChatMessage,
  hasWarnings,
  isBusy,
  leftAfter,
  leftNotice,
  newChatMessage,
  spokenCharsPerSecond,
  typedLength,
  withChatEvent,
  withStreamEnded,
} from './conversation';
import { FIXED_TEXTS } from './fixedTexts';
import {
  CHAT_KEEP_MS,
  type ChatStorage,
  clearConversations,
  conversationKey,
  loadConversation,
  saveConversation,
  sweepConversations,
} from './store';
import { CHAT_LANGUAGES, chatLanguageOf, type ChatEvent, FIXED_TEXT_KEYS, readChatEvent, recipeRefKey } from './types';

const NOW = 1_800_000_000_000;

function message(over: Partial<ChatMessage> = {}): ChatMessage {
  return { ...newChatMessage({ id: 'm1', at: NOW, question: 'Can I use butter?', thumbnail: null, hasPhoto: false, step: null }), ...over };
}

function answered(over: Partial<ChatMessage> = {}): ChatMessage {
  return message({ phase: 'done', text: 'Yes, the same amount.', outcome: 'answered', ticket: 'abc', ...over });
}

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

describe('readChatEvent', () => {
  it('takes the events the server sends', () => {
    expect(readChatEvent({ type: 'text', text: 'Yes. ' })).toEqual({ type: 'text', text: 'Yes. ' });
    // A sentence can come with its pass to be read aloud. Anything that isn't one is dropped, and the sentence stays.
    expect(readChatEvent({ type: 'text', text: 'Yes. ', say: 'aaaa.bbbb' })).toEqual({ type: 'text', text: 'Yes. ', say: 'aaaa.bbbb' });
    expect(readChatEvent({ type: 'text', text: 'Yes. ', say: 7 })).toEqual({ type: 'text', text: 'Yes. ' });
    expect(readChatEvent({ type: 'text', text: 'Yes. ', say: 'x'.repeat(701) })).toEqual({ type: 'text', text: 'Yes. ' });
    expect(readChatEvent({ type: 'warning', kind: 'avoid', allergens: ['peanuts'], items: [], dislikes: [] })).toEqual({
      type: 'warning',
      kind: 'avoid',
      allergens: ['peanuts'],
      items: [],
      dislikes: [],
    });
    expect(readChatEvent({ type: 'warning', kind: 'pet', pet: 'dog', foods: ['onion'] })).toEqual({ type: 'warning', kind: 'pet', pet: 'dog', foods: ['onion'] });
    expect(readChatEvent({ type: 'note', kind: 'doneness', foods: ['meat', 'soup'] })).toEqual({ type: 'note', kind: 'doneness', foods: ['meat'] });
    expect(readChatEvent({ type: 'fixed', topic: 'emergency_choking', language: 'he' })).toEqual({ type: 'fixed', topic: 'emergency_choking', language: 'he' });
    expect(readChatEvent({ type: 'done', outcome: 'answered', counted: true, left: { questions: 3, photos: 9 }, ticket: 't', cut: false })).toEqual({
      type: 'done',
      outcome: 'answered',
      counted: true,
      left: { questions: 3, photos: 9 },
      ticket: 't',
      cut: false,
    });
    expect(readChatEvent({ type: 'error', code: 'photo_check_failed', left: null })).toEqual({ type: 'error', code: 'photo_check_failed', left: null });
  });

  it('drops what it does not know, and empty warnings', () => {
    expect(readChatEvent(null)).toBeNull();
    expect(readChatEvent({ type: 'tool', name: 'run' })).toBeNull();
    expect(readChatEvent({ type: 'text', text: '' })).toBeNull();
    expect(readChatEvent({ type: 'fixed', topic: 'something_new', language: 'en' })).toBeNull();
    expect(readChatEvent({ type: 'warning', kind: 'avoid', allergens: [], items: [], dislikes: [] })).toBeNull();
    expect(readChatEvent({ type: 'warning', kind: 'pet', pet: 'parrot', foods: ['onion'] })).toBeNull();
  });

  it('ends the answer on an outcome it does not know, so a newer server never leaves it looking cut short', () => {
    expect(readChatEvent({ type: 'done', outcome: 'won', counted: true, left: { questions: 4, photos: 2 } })).toEqual({
      type: 'done',
      outcome: 'answered',
      counted: true,
      left: { questions: 4, photos: 2 },
      ticket: null,
      cut: false,
    });
  });

  it('reads a fixed text in a language it does not have as English', () => {
    expect(readChatEvent({ type: 'fixed', topic: 'canning', language: 'fr' })).toEqual({ type: 'fixed', topic: 'canning', language: 'en' });
  });
});

describe('createEventReader', () => {
  it('finds whole messages across chunks and skips keep-alives', () => {
    const reader = createEventReader();
    expect(reader.push(': ok\n\ndata: {"type":"te')).toEqual([]);
    expect(reader.push('xt","text":"Hi. "}\n\ndata: {"type":"text","text":"Yes."}\n')).toEqual([{ type: 'text', text: 'Hi. ' }]);
    expect(reader.push('\n')).toEqual([{ type: 'text', text: 'Yes.' }]);
  });

  it('takes Windows line ends and skips a broken message', () => {
    const reader = createEventReader();
    expect(reader.push('data: {oops\r\n\r\ndata: {"a":1}\r\n\r\n')).toEqual([{ a: 1 }]);
  });
});

describe('a conversation', () => {
  it('grows an answer sentence by sentence and ends with a ticket', () => {
    let current = message();
    const events: ChatEvent[] = [
      { type: 'warning', kind: 'avoid', allergens: ['milk'], items: [], dislikes: [] },
      { type: 'text', text: 'Yes, butter works. ' },
      { type: 'warning', kind: 'avoid', allergens: ['milk', 'eggs'], items: ['kiwi'], dislikes: [] },
      { type: 'text', text: 'Use the same amount. ' },
      { type: 'done', outcome: 'answered', counted: true, left: { questions: 19, photos: 10 }, ticket: 'ticket', cut: false },
    ];
    for (const event of events) current = withChatEvent(current, event);
    expect(current.phase).toBe('done');
    expect(current.text).toBe('Yes, butter works. Use the same amount.');
    expect(current.warnings.allergens).toEqual(['milk', 'eggs']);
    expect(current.warnings.allergyItems).toEqual(['kiwi']);
    expect(hasWarnings(current.warnings)).toBe(true);
    expect(current.ticket).toBe('ticket');
  });

  it('keeps one line per pet', () => {
    let current = message();
    current = withChatEvent(current, { type: 'warning', kind: 'pet', pet: 'dog', foods: ['onion'] });
    current = withChatEvent(current, { type: 'warning', kind: 'pet', pet: 'dog', foods: ['garlic', 'onion'] });
    current = withChatEvent(current, { type: 'warning', kind: 'pet', pet: 'cat', foods: ['chocolate'] });
    expect(current.warnings.pets).toEqual([
      { pet: 'dog', foods: ['onion', 'garlic'] },
      { pet: 'cat', foods: ['chocolate'] },
    ]);
  });

  it('shows a fixed text in place of an answer', () => {
    let current = withChatEvent(message(), { type: 'fixed', topic: 'emergency_allergy', language: 'es' });
    current = withChatEvent(current, { type: 'done', outcome: 'fixed', counted: false, left: null, ticket: null, cut: false });
    expect(current.fixed).toEqual({ topic: 'emergency_allergy', language: 'es' });
    expect(current.phase).toBe('done');
  });

  it('fails a question that got an error and nothing else, and keeps what was said otherwise', () => {
    expect(withChatEvent(message(), { type: 'error', code: 'photo_check_failed', left: null })).toMatchObject({ phase: 'failed', problem: 'photo_check_failed' });
    const half = withChatEvent(message(), { type: 'text', text: 'Yes. ' });
    expect(withChatEvent(half, { type: 'error', code: 'failed', left: null })).toMatchObject({ phase: 'done', cut: true, text: 'Yes.' });
  });

  it('a stream that just ends: keeps a started answer as cut short, fails or drops an empty one', () => {
    const half = withChatEvent(message(), { type: 'text', text: 'Yes. ' });
    expect(withStreamEnded(half, 'offline')).toMatchObject({ phase: 'done', cut: true, ticket: null });
    expect(withStreamEnded(message(), 'offline')).toMatchObject({ phase: 'failed', problem: 'offline' });
    // The cook pressed Stop before a word came: the question goes back to the box.
    expect(withStreamEnded(message(), null)).toBeNull();
    const finished = answered();
    expect(withStreamEnded(finished, 'offline')).toBe(finished);
    // A text we wrote arrived whole: nothing was cut, even if the connection dropped right after it.
    const emergency = withChatEvent(message(), { type: 'fixed', topic: 'emergency_choking', language: 'en' });
    expect(withStreamEnded(emergency, 'offline')).toMatchObject({ phase: 'done', cut: false });
  });

  it('is busy while the last question is on its way', () => {
    expect(isBusy([])).toBe(false);
    expect(isBusy([answered(), message()])).toBe(true);
    expect(isBusy([message(), answered()])).toBe(false);
  });

  it('sends the last ten answered questions as history, without fixed texts, failures and photo-only questions', () => {
    const many = Array.from({ length: 12 }, (_, index) => answered({ id: `a${index}`, question: `Question ${index}` }));
    const history = chatHistory([
      ...many,
      answered({ fixed: { topic: 'canning', language: 'en' }, outcome: 'fixed', text: '' }),
      message({ phase: 'failed', problem: 'failed' }),
      answered({ question: '' }),
      message(),
    ]);
    expect(history).toHaveLength(10);
    expect(history[0].question).toBe('Question 2');
    expect(history[9]).toEqual({ question: 'Question 11', answer: 'Yes, the same amount.' });
  });
});

describe('what is left today', () => {
  it('says so from three left, and when none are', () => {
    expect(leftNotice(undefined)).toBeNull();
    expect(leftNotice(null)).toBeNull();
    expect(leftNotice({ questions: 4, photos: 4 })).toBeNull();
    expect(leftNotice({ questions: 3, photos: 3 })).toEqual({ kind: 'few', count: 3 });
    expect(leftNotice({ questions: 0, photos: 0 })).toEqual({ kind: 'none' });
  });

  it('lets a photo be added while both counts allow it', () => {
    expect(canAddPhoto(undefined)).toBe(true);
    expect(canAddPhoto(null)).toBe(true);
    expect(canAddPhoto({ questions: 5, photos: 0 })).toBe(false);
    expect(canAddPhoto({ questions: 0, photos: 5 })).toBe(false);
  });

  it('keeps the last count when an error names none', () => {
    const before = { questions: 5, photos: 5 };
    expect(leftAfter({ type: 'error', code: 'failed', left: null }, before)).toBe(before);
    expect(leftAfter({ type: 'done', outcome: 'answered', counted: true, left: null, ticket: null, cut: false }, before)).toBeNull();
    expect(leftAfter({ type: 'text', text: 'a' }, before)).toBe(before);
  });
});

describe('answerLanguage', () => {
  it('goes by the letters', () => {
    expect(answerLanguage('כן, אפשר להשתמש בחמאה.', 'en')).toBe('he');
    expect(answerLanguage('نعم، يمكنك استخدام الزبدة.', 'en')).toBe('ar');
    expect(answerLanguage('Да, можно взять масло.', 'he')).toBe('ru');
    expect(answerLanguage('Sí, puedes usar mantequilla.', 'es')).toBe('es');
    expect(answerLanguage('Yes, butter works.', 'he')).toBe('en');
    expect(answerLanguage('180 °C', 'ru')).toBe('en');
    expect(answerLanguage('…', 'ru')).toBe('ru');
  });

  it('tells Spanish from English by their small words, whatever the app is in', () => {
    expect(answerLanguage('Si, puedes usar aceite de oliva en lugar de mantequilla.', 'en')).toBe('es');
    expect(answerLanguage('Un termómetro es la comprobación más fiable; sin él, corta por la parte más gruesa.', 'he')).toBe('es');
    expect(answerLanguage('Yes, you can use olive oil in place of the butter.', 'es')).toBe('en');
    expect(answerLanguage('Add the jalapeño and the crème fraîche to the pan.', 'en')).toBe('en');
    // Nothing to go by: the app's language.
    expect(answerLanguage('Mmm.', 'es')).toBe('es');
  });
});

describe('typedLength', () => {
  it('moves forward at least one character and never past the end', () => {
    expect(typedLength(0, 10, 1)).toBe(1);
    expect(typedLength(9, 10, 5000)).toBe(10);
    expect(typedLength(10, 10, 16)).toBe(10);
  });

  it('types faster the further behind it is', () => {
    const near = typedLength(0, 30, 100) - 0;
    const far = typedLength(0, 300, 100) - 0;
    expect(far).toBeGreaterThan(near);
  });
});

describe('spokenCharsPerSecond', () => {
  it('has a pace for every language, slower where most vowels are not written', () => {
    for (const language of CHAT_LANGUAGES) expect(spokenCharsPerSecond(language)).toBeGreaterThan(5);
    expect(spokenCharsPerSecond('he')).toBeLessThan(spokenCharsPerSecond('en'));
  });
});

describe('the conversation kept on the device', () => {
  const recipe = { kind: 'library', id: '0B0E7C7E-1111-4111-8111-111111111111' } as const;

  it('names one conversation per account and recipe', () => {
    expect(recipeRefKey(recipe)).toBe('library:0b0e7c7e-1111-4111-8111-111111111111');
    expect(conversationKey('u1', recipe)).not.toBe(conversationKey('u2', recipe));
    expect(recipeRefKey({ kind: 'share', token: 'AbC' })).toBe('share:AbC');
  });

  it('keeps finished messages and gives them back', async () => {
    const storage = memoryStorage();
    await saveConversation(storage, 'u1', recipe, [answered({ vote: 'up' }), message(), message({ phase: 'failed', problem: 'failed' })], NOW);
    const loaded = await loadConversation(storage, 'u1', recipe, NOW + 1000);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ question: 'Can I use butter?', text: 'Yes, the same amount.', vote: 'up', phase: 'done', ticket: 'abc' });
    expect(await loadConversation(storage, 'u2', recipe, NOW)).toEqual([]);
  });

  it('drops each message 24 hours after it was asked', async () => {
    const storage = memoryStorage();
    await saveConversation(storage, 'u1', recipe, [answered({ id: 'old', at: NOW - CHAT_KEEP_MS + 60_000 }), answered({ id: 'new', at: NOW })], NOW);
    expect(await loadConversation(storage, 'u1', recipe, NOW)).toHaveLength(2);
    const later = await loadConversation(storage, 'u1', recipe, NOW + 120_000);
    expect(later.map((item) => item.id)).toEqual(['new']);
    expect(await loadConversation(storage, 'u1', recipe, NOW + CHAT_KEEP_MS)).toEqual([]);
  });

  it('removes the conversation when nothing is left ("Start over")', async () => {
    const storage = memoryStorage();
    await saveConversation(storage, 'u1', recipe, [answered()], NOW);
    expect(storage.data.size).toBe(1);
    await saveConversation(storage, 'u1', recipe, [], NOW);
    expect(storage.data.size).toBe(0);
  });

  it('keeps the small picture only when it is a JPEG, and never the photo', async () => {
    const storage = memoryStorage();
    const good = 'data:image/jpeg;base64,AAAA';
    await saveConversation(
      storage,
      'u1',
      recipe,
      [answered({ id: 'a', photo: { thumbnail: good } }), answered({ id: 'b', photo: { thumbnail: 'javascript:alert(1)' } })],
      NOW,
    );
    const loaded = await loadConversation(storage, 'u1', recipe, NOW);
    expect(loaded[0].photo).toEqual({ thumbnail: good });
    expect(loaded[1].photo).toEqual({ thumbnail: null });
  });

  it('ignores what is not a conversation', async () => {
    const storage = memoryStorage();
    storage.data.set(conversationKey('u1', recipe), '{"v":1,"messages":[{"id":1},null,"x"]}');
    expect(await loadConversation(storage, 'u1', recipe, NOW)).toEqual([]);
    storage.data.set(conversationKey('u1', recipe), 'not json');
    expect(await loadConversation(storage, 'u1', recipe, NOW)).toEqual([]);
  });

  it('sweeps away expired conversations and leaves other keys alone', async () => {
    const storage = memoryStorage();
    const other = { kind: 'hub', id: 'tomato-soup' } as const;
    await saveConversation(storage, 'u1', recipe, [answered({ at: NOW - CHAT_KEEP_MS + 1000 })], NOW - 5000);
    await saveConversation(storage, 'u1', other, [answered()], NOW);
    storage.data.set('theme', 'dark');
    await sweepConversations(storage, NOW + 60_000);
    expect([...storage.data.keys()].sort()).toEqual([conversationKey('u1', other), 'theme'].sort());
  });

  it('signing out removes every conversation but no other key', async () => {
    const storage = memoryStorage();
    await saveConversation(storage, 'u1', recipe, [answered()], NOW);
    await saveConversation(storage, 'u2', recipe, [answered()], NOW);
    storage.data.set('theme', 'dark');
    await clearConversations(storage);
    expect(await loadConversation(storage, 'u1', recipe, NOW)).toEqual([]);
    expect(storage.data.get('theme')).toBe('dark');
  });

  it('tidies away the flag of the old "Before you ask" page', async () => {
    const storage = memoryStorage();
    storage.data.set('pinch:chat-notice:v1:u1', '1');
    storage.data.set('theme', 'dark');
    await sweepConversations(storage, NOW);
    expect([...storage.data.keys()]).toEqual(['theme']);
  });

  it('a storage that throws is an empty one', async () => {
    const broken: ChatStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
      keys: () => {
        throw new Error('blocked');
      },
    };
    await expect(saveConversation(broken, 'u1', recipe, [answered()], NOW)).resolves.toBeUndefined();
    await expect(loadConversation(broken, 'u1', recipe, NOW)).resolves.toEqual([]);
    await expect(clearConversations(broken)).resolves.toBeUndefined();
    await expect(sweepConversations(broken, NOW)).resolves.toBeUndefined();
  });
});

describe('the fixed texts', () => {
  it('has every text in every language', () => {
    for (const language of CHAT_LANGUAGES) {
      for (const topic of FIXED_TEXT_KEYS) {
        expect(FIXED_TEXTS[language][topic]?.length ?? 0, `${language}.${topic}`).toBeGreaterThan(40);
      }
    }
  });

  it('never links anywhere', () => {
    for (const language of CHAT_LANGUAGES) {
      for (const topic of FIXED_TEXT_KEYS) expect(FIXED_TEXTS[language][topic]).not.toMatch(/https?:|www\./);
    }
  });
});

describe('chatLanguageOf', () => {
  it('maps the app language to one the server takes', () => {
    expect(chatLanguageOf('he-IL')).toBe('he');
    expect(chatLanguageOf('es')).toBe('es');
    expect(chatLanguageOf('fr')).toBe('en');
    expect(chatLanguageOf(undefined)).toBe('en');
  });
});
