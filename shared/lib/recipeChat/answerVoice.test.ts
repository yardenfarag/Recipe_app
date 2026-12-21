import { describe, expect, it, vi } from 'vitest';

import { createAnswerVoice, MAX_SPOKEN_CHARS, type ClipPlayer, type SpokenPiece } from './answerVoice';
import type { ChatLanguage } from './types';

const clipOf = (...bytes: number[]) => new Uint8Array(bytes).buffer;
const piece = (over: Partial<SpokenPiece> = {}): SpokenPiece => ({ key: 'm1:0', proof: 'p1', text: 'Cut it open and look.', ...over });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A server, a player and a device voice that do nothing until the test says what happened. */
function harness() {
  const asked: { piece: SpokenPiece; language: ChatLanguage; signal: AbortSignal; resolve: (clip: ArrayBuffer | 'limit' | 'never' | null) => void; reject: (error: unknown) => void }[] = [];
  const playing: { clip: ArrayBuffer; onDone: () => void; onError: () => void }[] = [];
  const stopPlayer = vi.fn();
  const player: ClipPlayer = { play: (clip, callbacks) => playing.push({ clip, ...callbacks }), stop: stopPlayer };
  const voice = createAnswerVoice({
    fetchClip: (spoken, language, signal) => new Promise((resolve, reject) => asked.push({ piece: spoken, language, signal, resolve, reject })),
    player,
  });
  const device: { text: string; done: () => void }[] = [];
  const fallback = (text: string, done: () => void) => device.push({ text, done });
  /** A reading of one piece, the way a finished answer without sentences is read. */
  const say = (spoken: SpokenPiece, onDone?: () => void) => {
    const reading = voice.read({ language: 'en', fallback, onDone });
    reading.add(spoken);
    reading.end();
    return reading;
  };
  return { voice, asked, playing, stopPlayer, device, fallback, say, settle };
}

describe('Pinchat\'s own voice', () => {
  it('fetches the clip for a piece, plays it and says when it was read to the end', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.say(piece(), onDone);
    expect(h.voice.isSpeaking()).toBe(true);
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]!.piece).toMatchObject({ proof: 'p1', text: 'Cut it open and look.' });
    expect(h.asked[0]!.language).toBe('en');

    h.asked[0]!.resolve(clipOf(1, 2, 3));
    await h.settle();
    expect(h.playing).toHaveLength(1);
    expect(onDone).not.toHaveBeenCalled();

    h.playing[0]!.onDone();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(h.voice.isSpeaking()).toBe(false);
    expect(h.device).toHaveLength(0);
  });

  it('says which piece it has reached, in either voice, so the words can keep step', async () => {
    const h = harness();
    const reached: string[] = [];
    const reading = h.voice.read({ language: 'en', fallback: h.fallback, onPiece: ({ key }) => reached.push(key) });
    reading.add(piece({ key: 'm1:0', text: 'One.' }));
    reading.add(piece({ key: 'm1:1', text: 'Two.' }));
    reading.end();
    // Fetched is not heard yet.
    expect(reached).toEqual([]);
    h.asked[0]!.resolve(clipOf(1));
    h.asked[1]!.resolve(null);
    await h.settle();
    expect(reached).toEqual(['m1:0']);
    // The second can't be had in Pinchat's voice: the device reads it, and it counts all the same.
    h.playing[0]!.onDone();
    await h.settle();
    expect(reached).toEqual(['m1:0', 'm1:1']);
    expect(h.device.map((said) => said.text)).toEqual(['Two.']);
  });

  it('reads the first sentence while the rest is still being written', async () => {
    const h = harness();
    const onDone = vi.fn();
    const reading = h.voice.read({ language: 'he', fallback: h.fallback, onDone });
    // Nothing has arrived yet: it waits, and counts as speaking so nothing else starts.
    expect(h.voice.isSpeaking()).toBe(true);
    expect(h.asked).toHaveLength(0);

    reading.add(piece({ key: 'm1:0', proof: 'p0', text: 'Yes, oat milk works.' }));
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]!.language).toBe('he');
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    // The first sentence plays before the second has even been written.
    expect(h.playing).toHaveLength(1);

    // The next sentences arrive while the first plays: their clips are fetched at once, and wait their turn.
    reading.add(piece({ key: 'm1:1', proof: 'p1', text: 'Use the same amount.' }));
    reading.add(piece({ key: 'm1:2', proof: 'p2', text: 'Unsweetened is best.' }));
    expect(h.asked).toHaveLength(3);
    h.asked[2]!.resolve(clipOf(3));
    h.asked[1]!.resolve(clipOf(2));
    await h.settle();
    expect(h.playing).toHaveLength(1);

    h.playing[0]!.onDone();
    await h.settle();
    expect(h.playing).toHaveLength(2);
    expect(new Uint8Array(h.playing[1]!.clip)[0]).toBe(2);

    // The second is read to its end before the answer is: it waits for more, still speaking.
    h.playing[1]!.onDone();
    await h.settle();
    expect(new Uint8Array(h.playing[2]!.clip)[0]).toBe(3);
    h.playing[2]!.onDone();
    await h.settle();
    expect(onDone).not.toHaveBeenCalled();
    expect(h.voice.isSpeaking()).toBe(true);

    reading.end();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(h.voice.isSpeaking()).toBe(false);
  });

  it('waits for a sentence whose clip is slow, and keeps the order', async () => {
    const h = harness();
    const reading = h.voice.read({ language: 'en', fallback: h.fallback });
    reading.add(piece({ key: 'm1:0' }));
    reading.add(piece({ key: 'm1:1', text: 'Second.' }));
    reading.end();
    // The second clip is here first: it still waits for the first.
    h.asked[1]!.resolve(clipOf(2));
    await h.settle();
    expect(h.playing).toHaveLength(0);
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    expect(h.playing.map((played) => new Uint8Array(played.clip)[0])).toEqual([1]);
  });

  it('ending with nothing to read finishes at once', () => {
    const h = harness();
    const onDone = vi.fn();
    const reading = h.voice.read({ language: 'en', fallback: h.fallback, onDone });
    reading.add(piece({ text: '   ' }));
    reading.end();
    reading.end();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(h.asked).toHaveLength(0);
    expect(h.voice.isSpeaking()).toBe(false);
  });

  it('plays a piece it has already fetched without asking again', async () => {
    const h = harness();
    h.say(piece());
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    h.playing[0]!.onDone();

    h.say(piece());
    await h.settle();
    expect(h.asked).toHaveLength(1);
    expect(h.playing).toHaveLength(2);
    expect(h.playing[1]!.clip).toBe(h.playing[0]!.clip);
  });

  it('hands over to the device\'s voice when the server fails, and tries the server again next time', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.say(piece(), onDone);
    h.asked[0]!.resolve(null);
    await h.settle();
    expect(h.device.map((read) => read.text)).toEqual(['Cut it open and look.']);
    expect(onDone).not.toHaveBeenCalled();
    // Still a reading under way: the device's voice has the floor.
    expect(h.voice.isSpeaking()).toBe(true);
    h.device[0]!.done();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(h.voice.isSpeaking()).toBe(false);

    h.say(piece());
    expect(h.asked).toHaveLength(2);
  });

  it('once the device\'s voice took over, it reads the rest of that answer', async () => {
    const h = harness();
    const onDone = vi.fn();
    const reading = h.voice.read({ language: 'en', fallback: h.fallback, onDone });
    reading.add(piece({ key: 'm1:0', text: 'First.' }));
    reading.add(piece({ key: 'm1:1', text: 'Second.' }));
    h.asked[0]!.resolve(null);
    // The second one's clip did arrive, but one answer is not read in two voices.
    h.asked[1]!.resolve(clipOf(2));
    await h.settle();
    expect(h.device.map((read) => read.text)).toEqual(['First.']);
    h.device[0]!.done();
    await h.settle();
    expect(h.device.map((read) => read.text)).toEqual(['First.', 'Second.']);
    expect(h.playing).toHaveLength(0);

    // A sentence that arrives later is not even asked for.
    reading.add(piece({ key: 'm1:2', text: 'Third.' }));
    expect(h.asked).toHaveLength(2);
    h.device[1]!.done();
    expect(h.device.map((read) => read.text)).toEqual(['First.', 'Second.', 'Third.']);
    reading.end();
    h.device[2]!.done();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('hands over when the request itself throws', async () => {
    const h = harness();
    h.say(piece());
    h.asked[0]!.reject(new Error('offline'));
    await h.settle();
    expect(h.device).toHaveLength(1);
  });

  it('hands over when the browser won\'t play the clip', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.say(piece(), onDone);
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    h.playing[0]!.onError();
    expect(h.device).toHaveLength(1);
    h.device[0]!.done();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a fallback that throws does not leave the reading stuck', () => {
    const h = harness();
    const onDone = vi.fn();
    const reading = h.voice.read({
      language: 'en',
      fallback: () => {
        throw new Error('no voice');
      },
      onDone,
    });
    reading.add(piece({ proof: null }));
    reading.end();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing more on this page once today\'s readings are used up', async () => {
    const h = harness();
    h.say(piece());
    h.asked[0]!.resolve('limit');
    await h.settle();
    expect(h.device).toHaveLength(1);
    h.device[0]!.done();

    expect(h.voice.canRead(piece({ key: 'm2:0', proof: 'p2' }))).toBe(false);
    h.say(piece({ key: 'm2:0', proof: 'p2' }));
    expect(h.asked).toHaveLength(1);
    expect(h.device).toHaveLength(2);
  });

  it('does not ask again for a piece the server won\'t read, and still asks for others', async () => {
    const h = harness();
    h.say(piece());
    h.asked[0]!.resolve('never');
    await h.settle();
    h.say(piece());
    expect(h.asked).toHaveLength(1);
    expect(h.device).toHaveLength(2);

    h.say(piece({ key: 'm2:0', proof: 'p2' }));
    expect(h.asked).toHaveLength(2);
  });

  it('goes straight to the device\'s voice without a proof or with too much text', () => {
    const h = harness();
    for (const spoken of [piece({ proof: null }), piece({ text: 'a'.repeat(MAX_SPOKEN_CHARS + 1) })]) {
      expect(h.voice.canRead(spoken)).toBe(false);
      h.say(spoken);
    }
    expect(h.voice.canRead(piece({ text: '  ' }))).toBe(false);
    expect(h.voice.canRead(piece({ text: 'a'.repeat(MAX_SPOKEN_CHARS) }))).toBe(true);
    expect(h.asked).toHaveLength(0);
    expect(h.device).toHaveLength(2);
  });

  it('stop gives up every request, and a clip that arrives late is kept quiet', async () => {
    const h = harness();
    const onDone = vi.fn();
    const reading = h.voice.read({ language: 'en', fallback: h.fallback, onDone });
    reading.add(piece({ key: 'm1:0' }));
    reading.add(piece({ key: 'm1:1', text: 'Second.' }));
    h.voice.stop();
    expect(h.asked.map((ask) => ask.signal.aborted)).toEqual([true, true]);
    expect(h.voice.isSpeaking()).toBe(false);

    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    // What comes after the stop is not read: not a late clip, not a late sentence, not the end.
    reading.add(piece({ key: 'm1:2', text: 'Third.' }));
    reading.end();
    expect(h.asked).toHaveLength(2);
    expect(h.playing).toHaveLength(0);
    expect(h.device).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('stop while a clip plays silences it and never calls onDone', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.say(piece(), onDone);
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    h.voice.stop();
    expect(h.stopPlayer).toHaveBeenCalledTimes(1);
    // A player that still reports the cut clip as finished changes nothing.
    h.playing[0]!.onDone();
    h.playing[0]!.onError();
    expect(onDone).not.toHaveBeenCalled();
    expect(h.device).toHaveLength(0);
  });

  it('a new reading cuts the one under way: only the new one finishes', async () => {
    const h = harness();
    const first = vi.fn();
    const second = vi.fn();
    h.say(piece(), first);
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();

    h.say(piece({ key: 'm2:0', proof: 'p2' }), second);
    h.asked[1]!.resolve(clipOf(2));
    await h.settle();
    h.playing[0]!.onDone();
    expect(first).not.toHaveBeenCalled();
    h.playing[1]!.onDone();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a fallback that finishes after the next reading began does not finish that one', async () => {
    const h = harness();
    const first = vi.fn();
    h.say(piece(), first);
    h.asked[0]!.resolve(null);
    await h.settle();
    h.say(piece({ key: 'm2:0', proof: 'p2' }));
    h.device[0]!.done();
    expect(first).not.toHaveBeenCalled();
    expect(h.voice.isSpeaking()).toBe(true);
  });

  it('keeps only the latest clips', async () => {
    const h = harness();
    for (let i = 0; i < 42; i += 1) {
      h.say(piece({ key: `m${i}:0`, proof: `p${i}` }));
      h.asked[i]!.resolve(clipOf(i));
      await h.settle();
    }
    // The first two were dropped; the last forty are still there.
    h.say(piece({ key: 'm0:0', proof: 'p0' }));
    expect(h.asked).toHaveLength(43);
    h.say(piece({ key: 'm41:0', proof: 'p41' }));
    expect(h.asked).toHaveLength(43);
  });
});
