import { describe, expect, it, vi } from 'vitest';

import { createTalk, type HearingEnd, type TalkAsked, type TalkHands } from './talk';

/** Ears, an asker and a reader that do nothing until the test says what happened. */
function harness(options: { quietMs?: number } = {}) {
  const ears: { language: string; heard: (words: string) => void; said: (words: string) => void; ended: (why: HearingEnd) => void; stopped: boolean }[] = [];
  const asked: { question: string; reading: () => void; resolve: (outcome: TalkAsked) => void; reject: (error: unknown) => void }[] = [];
  const reads: (() => void)[] = [];
  const hush = vi.fn();
  let time = 0;
  const hands: TalkHands = {
    listen: (tag, on) => {
      const ear = { language: tag, ...on, stopped: false };
      ears.push(ear);
      return () => {
        ear.stopped = true;
      };
    },
    language: 'en-US',
    ask: (question, reading) => new Promise((resolve, reject) => asked.push({ question, reading, resolve, reject })),
    read: (done) => reads.push(done),
    hush,
  };
  const talk = createTalk(hands, { now: () => time, quietMs: options.quietMs ?? 60_000 });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    talk,
    ears,
    asked,
    reads,
    hush,
    ear: () => ears[ears.length - 1]!,
    wait: (ms: number) => {
      time += ms;
    },
    speak: (tag: string) => talk.use({ ...hands, language: tag }),
    settle,
  };
}

describe('createTalk', () => {
  it('listens, asks what was said, reads the answer, and listens again', async () => {
    const h = harness();
    expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: null });

    h.talk.start();
    expect(h.talk.getState().phase).toBe('listening');
    expect(h.ear().language).toBe('en-US');

    h.ear().heard('can I use');
    expect(h.talk.getState()).toEqual({ phase: 'listening', heard: 'can I use', ended: null });
    h.ear().said(' can I use oat milk ');
    expect(h.talk.getState()).toEqual({ phase: 'thinking', heard: 'can I use oat milk', ended: null });
    expect(h.asked.map((ask) => ask.question)).toEqual(['can I use oat milk']);
    // Nothing is listening while the answer is written or read: the microphone would hear it.
    expect(h.ears).toHaveLength(1);

    h.asked[0]!.resolve('answered');
    await h.settle();
    expect(h.talk.getState().phase).toBe('speaking');
    expect(h.reads).toHaveLength(1);
    expect(h.ears).toHaveLength(1);

    h.reads[0]!();
    expect(h.talk.getState()).toEqual({ phase: 'listening', heard: '', ended: null });
    expect(h.ears).toHaveLength(2);
  });

  it('the answer can start being read while it is still written, and the cook can cut in from then on', async () => {
    const h = harness();
    h.talk.start();
    h.ear().said('can I use oat milk');
    expect(h.talk.getState().phase).toBe('thinking');

    // The first sentence is being read; the rest is not here yet.
    h.asked[0]!.reading();
    expect(h.talk.getState()).toEqual({ phase: 'speaking', heard: '', ended: null });
    expect(h.ears).toHaveLength(1);
    h.asked[0]!.reading();

    // The whole answer is here: the reading goes on to its end, then it listens.
    h.asked[0]!.resolve('answered');
    await h.settle();
    expect(h.talk.getState().phase).toBe('speaking');
    expect(h.reads).toHaveLength(1);
    h.reads[0]!();
    expect(h.talk.getState().phase).toBe('listening');

    // Next question: the cook cuts in on the first sentence, before the answer is whole.
    h.ear().said('and how long');
    h.asked[1]!.reading();
    h.talk.cutIn();
    expect(h.hush).toHaveBeenCalledTimes(1);
    expect(h.talk.getState().phase).toBe('listening');
    expect(h.ears).toHaveLength(3);
    // The answer finishing later starts no reading and no second round of listening.
    h.asked[1]!.resolve('answered');
    await h.settle();
    expect(h.reads).toHaveLength(1);
    expect(h.ears).toHaveLength(3);
    expect(h.talk.getState().phase).toBe('listening');
  });

  it('an answer that fails after its first sentence was read is hushed, and it turns off', async () => {
    const h = harness();
    h.talk.start();
    h.ear().said('can I use oat milk');
    h.asked[0]!.reading();
    h.asked[0]!.resolve('not_answered');
    await h.settle();
    expect(h.hush).toHaveBeenCalledTimes(1);
    expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: 'not_answered' });
    expect(h.reads).toHaveLength(0);
  });

  it('a reading reported by an old round changes nothing', async () => {
    const h = harness();
    h.talk.start();
    h.ear().said('one');
    h.talk.stop();
    h.asked[0]!.reading();
    expect(h.talk.getState().phase).toBe('off');
  });

  it('listens afresh in the new language when it changes while listening, and only then', async () => {
    const h = harness();
    // Off: nothing to restart.
    h.talk.listenAgain();
    expect(h.ears).toHaveLength(0);

    h.talk.start();
    h.ear().heard('shalom');
    h.speak('he-IL');
    h.talk.listenAgain();
    expect(h.ears).toHaveLength(2);
    expect(h.ears[0]!.stopped).toBe(true);
    expect(h.ear().language).toBe('he-IL');
    expect(h.talk.getState()).toEqual({ phase: 'listening', heard: '', ended: null });
    // What the old ear reports afterwards is ignored.
    h.ears[0]!.said('ignored');
    expect(h.asked).toHaveLength(0);

    // While it thinks or reads, the change waits for the next time it listens.
    h.ear().said('אפשר');
    h.talk.listenAgain();
    expect(h.ears).toHaveLength(2);
    expect(h.talk.getState().phase).toBe('thinking');
  });

  it('tells its listeners only when something changed', () => {
    const h = harness();
    const listener = vi.fn();
    const off = h.talk.subscribe(listener);
    h.talk.start();
    h.ear().heard('one');
    h.ear().heard('one');
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    h.ear().heard('two');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps listening through short silences, and stops by itself after a minute of quiet', () => {
    const h = harness();
    h.talk.start();
    h.wait(8_000);
    h.ear().ended('silence');
    expect(h.talk.getState().phase).toBe('listening');
    expect(h.ears).toHaveLength(2);

    // Words that turn out to be nothing are silence too.
    h.wait(8_000);
    h.ear().said('   ');
    expect(h.talk.getState().phase).toBe('listening');
    expect(h.ears).toHaveLength(3);

    h.wait(44_000);
    h.ear().ended('silence');
    expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: 'quiet' });
    expect(h.ears).toHaveLength(3);
  });

  it('counts the quiet from the end of the last answer, not from the start', async () => {
    const h = harness();
    h.talk.start();
    h.wait(50_000);
    h.ear().said('how long');
    h.asked[0]!.resolve('answered');
    await h.settle();
    h.wait(30_000);
    h.reads[0]!();
    h.wait(20_000);
    h.ear().ended('silence');
    expect(h.talk.getState().phase).toBe('listening');
  });

  it('turns off and says why when the microphone is refused, missing or broken', () => {
    for (const why of ['denied', 'failed'] as const) {
      const h = harness();
      h.talk.start();
      h.ear().ended(why);
      expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: 'no_mic' });
    }
    const broken = createTalk({
      listen: () => {
        throw new Error('no recognition');
      },
      language: 'en-US',
      ask: async () => 'answered',
      read: () => undefined,
      hush: () => undefined,
    });
    broken.start();
    expect(broken.getState()).toEqual({ phase: 'off', heard: '', ended: 'no_mic' });
  });

  it('turns off when the question was too long or was not answered, without reading anything', async () => {
    for (const outcome of ['too_long', 'not_answered'] as const) {
      const h = harness();
      h.talk.start();
      h.ear().said('a question');
      h.asked[0]!.resolve(outcome);
      await h.settle();
      expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: outcome });
      expect(h.reads).toHaveLength(0);
    }
    const h = harness();
    h.talk.start();
    h.ear().said('a question');
    h.asked[0]!.reject(new Error('offline'));
    await h.settle();
    expect(h.talk.getState().ended).toBe('not_answered');
  });

  it('cutting in stops the reading and listens at once; the old reading ending later changes nothing', async () => {
    const h = harness();
    h.talk.start();
    h.ear().said('first');
    h.asked[0]!.resolve('answered');
    await h.settle();

    h.talk.cutIn();
    expect(h.hush).toHaveBeenCalledTimes(1);
    expect(h.talk.getState().phase).toBe('listening');
    expect(h.ears).toHaveLength(2);

    h.reads[0]!();
    expect(h.ears).toHaveLength(2);

    // Cutting in means something only while an answer is read.
    h.talk.cutIn();
    expect(h.hush).toHaveBeenCalledTimes(1);
    expect(h.ears).toHaveLength(2);
  });

  it('stop ends listening, and what was heard or answered afterwards is ignored', async () => {
    const h = harness();
    h.talk.start();
    const first = h.ear();
    h.talk.stop();
    expect(first.stopped).toBe(true);
    expect(h.talk.getState()).toEqual({ phase: 'off', heard: '', ended: null });
    first.said('too late');
    expect(h.asked).toHaveLength(0);

    // Stopped while the answer was on its way: it is not read.
    h.talk.start();
    h.ear().said('a question');
    h.talk.stop();
    h.asked[0]!.resolve('answered');
    await h.settle();
    expect(h.talk.getState().phase).toBe('off');
    expect(h.reads).toHaveLength(0);

    // Stopped while reading: the voice stops too.
    h.talk.start();
    h.ear().said('another');
    h.asked[1]!.resolve('answered');
    await h.settle();
    expect(h.talk.getState().phase).toBe('speaking');
    h.talk.stop();
    expect(h.hush).toHaveBeenCalledTimes(1);
    h.reads[0]!();
    expect(h.talk.getState().phase).toBe('off');
  });

  it('starting again clears why it stopped, and listens in the language the app has now', () => {
    const h = harness({ quietMs: 0 });
    h.talk.start();
    h.ear().ended('silence');
    expect(h.talk.getState().ended).toBe('quiet');
    h.speak('he-IL');
    h.talk.start();
    expect(h.talk.getState()).toEqual({ phase: 'listening', heard: '', ended: null });
    expect(h.ear().language).toBe('he-IL');
    // A second start while it is on does nothing.
    h.talk.start();
    expect(h.ears).toHaveLength(2);
  });

  it('goes back to listening when the answer cannot be read', async () => {
    const talk = createTalk({
      listen: (_language, on) => {
        if (calls === 0) queueMicrotask(() => on.said('hello'));
        calls += 1;
        return () => undefined;
      },
      language: 'en-US',
      ask: async () => 'answered',
      read: () => {
        throw new Error('no voice');
      },
      hush: () => undefined,
    });
    let calls = 0;
    talk.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(talk.getState().phase).toBe('listening');
    expect(calls).toBe(2);
  });
});
