import { describe, expect, it, vi } from 'vitest';

import { createAnswerVoice, MAX_SPOKEN_CHARS, type ClipPlayer, type SpokenAnswer } from './answerVoice';

const clipOf = (...bytes: number[]) => new Uint8Array(bytes).buffer;
const answer = (over: Partial<SpokenAnswer> = {}): SpokenAnswer => ({ id: 'm1', ticket: 't1', answer: 'Cut it open and look.', language: 'en', ...over });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A server and a player that do nothing until the test says what happened. */
function harness() {
  const asked: { answer: SpokenAnswer; signal: AbortSignal; resolve: (clip: ArrayBuffer | 'limit' | 'never' | null) => void; reject: (error: unknown) => void }[] = [];
  const playing: { clip: ArrayBuffer; onDone: () => void; onError: () => void }[] = [];
  const stopPlayer = vi.fn();
  const player: ClipPlayer = { play: (clip, callbacks) => playing.push({ clip, ...callbacks }), stop: stopPlayer };
  const voice = createAnswerVoice({
    fetchClip: (spoken, signal) => new Promise((resolve, reject) => asked.push({ answer: spoken, signal, resolve, reject })),
    player,
  });
  const device: (() => void)[] = [];
  const fallback = (done: () => void) => device.push(done);
  return { voice, asked, playing, stopPlayer, device, fallback, settle };
}

describe('Pinchat\'s own voice', () => {
  it('fetches the clip for an answer, plays it and says when it was read to the end', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone });
    expect(h.voice.isSpeaking()).toBe(true);
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]!.answer).toMatchObject({ ticket: 't1', answer: 'Cut it open and look.', language: 'en' });

    h.asked[0]!.resolve(clipOf(1, 2, 3));
    await h.settle();
    expect(h.playing).toHaveLength(1);
    expect(onDone).not.toHaveBeenCalled();

    h.playing[0]!.onDone();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(h.voice.isSpeaking()).toBe(false);
    expect(h.device).toHaveLength(0);
  });

  it('plays an answer it has already fetched without asking again', async () => {
    const h = harness();
    h.voice.say(answer(), { fallback: h.fallback });
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    h.playing[0]!.onDone();

    h.voice.say(answer(), { fallback: h.fallback });
    expect(h.asked).toHaveLength(1);
    expect(h.playing).toHaveLength(2);
    expect(h.playing[1]!.clip).toBe(h.playing[0]!.clip);
  });

  it('hands over to the device\'s voice when the server fails, and tries the server again next time', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone });
    h.asked[0]!.resolve(null);
    await h.settle();
    expect(h.device).toHaveLength(1);
    expect(h.voice.isSpeaking()).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
    // The device's voice read it to the end.
    h.device[0]!();
    expect(onDone).toHaveBeenCalledTimes(1);

    h.voice.say(answer(), { fallback: h.fallback });
    expect(h.asked).toHaveLength(2);
  });

  it('hands over when the request itself throws', async () => {
    const h = harness();
    h.voice.say(answer(), { fallback: h.fallback });
    h.asked[0]!.reject(new Error('offline'));
    await h.settle();
    expect(h.device).toHaveLength(1);
  });

  it('hands over when the browser won\'t play the clip', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone });
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    h.playing[0]!.onError();
    expect(h.device).toHaveLength(1);
    expect(h.voice.isSpeaking()).toBe(false);
    h.device[0]!();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing more on this page once today\'s readings are used up', async () => {
    const h = harness();
    h.voice.say(answer(), { fallback: h.fallback });
    h.asked[0]!.resolve('limit');
    await h.settle();
    expect(h.device).toHaveLength(1);

    expect(h.voice.canRead(answer({ id: 'm2', ticket: 't2' }))).toBe(false);
    h.voice.say(answer({ id: 'm2', ticket: 't2' }), { fallback: h.fallback });
    expect(h.asked).toHaveLength(1);
    expect(h.device).toHaveLength(2);
  });

  it('does not ask again for an answer the server won\'t read, and still asks for others', async () => {
    const h = harness();
    h.voice.say(answer(), { fallback: h.fallback });
    h.asked[0]!.resolve('never');
    await h.settle();
    h.voice.say(answer(), { fallback: h.fallback });
    expect(h.asked).toHaveLength(1);
    expect(h.device).toHaveLength(2);

    h.voice.say(answer({ id: 'm2', ticket: 't2' }), { fallback: h.fallback });
    expect(h.asked).toHaveLength(2);
  });

  it('goes straight to the device\'s voice without a ticket, without text or with too much of it', () => {
    const h = harness();
    for (const spoken of [answer({ ticket: null }), answer({ answer: '  ' }), answer({ answer: 'a'.repeat(MAX_SPOKEN_CHARS + 1) })]) {
      expect(h.voice.canRead(spoken)).toBe(false);
      h.voice.say(spoken, { fallback: h.fallback });
    }
    expect(h.voice.canRead(answer({ answer: 'a'.repeat(MAX_SPOKEN_CHARS) }))).toBe(true);
    expect(h.asked).toHaveLength(0);
    expect(h.device).toHaveLength(3);
    expect(h.voice.isSpeaking()).toBe(false);
  });

  it('stop gives up the request, and a clip that arrives late is kept quiet', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone });
    h.voice.stop();
    expect(h.asked[0]!.signal.aborted).toBe(true);
    expect(h.voice.isSpeaking()).toBe(false);

    h.asked[0]!.resolve(clipOf(1));
    await h.settle();
    expect(h.playing).toHaveLength(0);
    expect(h.device).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('stop while a clip plays silences it and never calls onDone', async () => {
    const h = harness();
    const onDone = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone });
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

  it('a new answer cuts the one being read: only the new one finishes', async () => {
    const h = harness();
    const first = vi.fn();
    const second = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone: first });
    h.asked[0]!.resolve(clipOf(1));
    await h.settle();

    h.voice.say(answer({ id: 'm2', ticket: 't2' }), { fallback: h.fallback, onDone: second });
    h.asked[1]!.resolve(clipOf(2));
    await h.settle();
    h.playing[0]!.onDone();
    expect(first).not.toHaveBeenCalled();
    h.playing[1]!.onDone();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a fallback that finishes after the next answer began does not finish that one', async () => {
    const h = harness();
    const first = vi.fn();
    h.voice.say(answer(), { fallback: h.fallback, onDone: first });
    h.asked[0]!.resolve(null);
    await h.settle();
    h.voice.say(answer({ id: 'm2', ticket: 't2' }), { fallback: h.fallback });
    h.device[0]!();
    expect(first).not.toHaveBeenCalled();
  });

  it('keeps only the latest clips', async () => {
    const h = harness();
    for (let i = 0; i < 14; i += 1) {
      h.voice.say(answer({ id: `m${i}`, ticket: `t${i}` }), { fallback: h.fallback });
      h.asked[i]!.resolve(clipOf(i));
      await h.settle();
    }
    // The first two were dropped; the last twelve are still there.
    h.voice.say(answer({ id: 'm0', ticket: 't0' }), { fallback: h.fallback });
    expect(h.asked).toHaveLength(15);
    h.voice.say(answer({ id: 'm13', ticket: 't13' }), { fallback: h.fallback });
    expect(h.asked).toHaveLength(15);
  });
});
