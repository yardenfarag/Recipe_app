import { describe, expect, it } from 'vitest';

import {
  IMPORT_STAGES,
  NO_STAGE,
  PROGRESS_AT_COUNTDOWN_END,
  PROGRESS_CEILING,
  SNAP_TIMINGS,
  countdownSeconds,
  guessStatusLines,
  importEtaAt,
  importSteps,
  nextStageMark,
  snapEtaAt,
  snapEtaText,
  snapProgressAt,
  snapStatusKeyAt,
  snapTimingKind,
  stageProgressAt,
  stageTarget,
  withTranslation,
  type SnapTimingKind,
} from './snapProgress';

const KINDS = Object.keys(SNAP_TIMINGS) as SnapTimingKind[];

describe('snapTimingKind', () => {
  it('reads the platform from the link', () => {
    expect(snapTimingKind('extract', 'https://www.tiktok.com/@cook/video/7312345678901234567')).toBe('tiktok');
    expect(snapTimingKind('extract', 'https://www.instagram.com/reel/C9xAbCdEfGh/')).toBe('instagram');
    expect(snapTimingKind('extract', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('youtube');
    expect(snapTimingKind('extract', 'https://pin.it/53posxf7Z')).toBe('pinterest');
    expect(snapTimingKind('extract', 'https://www.seriouseats.com/crispy-roast-potatoes')).toBe('web');
  });

  it('uses the photo timing without a link, and Guess the recipe for invent', () => {
    expect(snapTimingKind('extract', null)).toBe('photo');
    expect(snapTimingKind('invent', 'https://www.tiktok.com/@cook/video/7312345678901234567')).toBe('invent');
    expect(snapTimingKind('invent', null)).toBe('invent');
  });

  it('treats a link it cannot place as a web page', () => {
    expect(snapTimingKind('extract', 'not a link')).toBe('web');
  });

  it('uses the PDF timing for a PDF', () => {
    expect(snapTimingKind('extract', null, true)).toBe('pdf');
  });
});

describe('snapProgressAt', () => {
  it.each(KINDS)('%s starts at 0, never goes backwards and never fills', (kind) => {
    expect(snapProgressAt(kind, 0)).toBe(0);
    let previous = 0;
    for (let t = 0.5; t <= 300; t += 0.5) {
      const progress = snapProgressAt(kind, t);
      expect(progress).toBeGreaterThanOrEqual(previous);
      expect(progress).toBeLessThan(1);
      previous = progress;
    }
  });

  it.each(KINDS)('%s reaches 90%% when the countdown ends', (kind) => {
    expect(snapProgressAt(kind, countdownSeconds(kind))).toBeCloseTo(PROGRESS_AT_COUNTDOWN_END, 5);
  });

  it('treats a negative clock as no time at all', () => {
    expect(snapProgressAt('web', -3)).toBe(0);
  });
});

describe('countdownSeconds', () => {
  it('sits halfway between the usual time and the slow case', () => {
    expect(countdownSeconds('tiktok')).toBe(22.5);
    expect(countdownSeconds('web')).toBe(11);
  });
});

describe('snapEtaAt', () => {
  it('counts down in steps of 5 seconds', () => {
    expect(snapEtaAt('tiktok', 0)).toEqual({ kind: 'secondsLeft', seconds: 25 });
    expect(snapEtaAt('tiktok', 3)).toEqual({ kind: 'secondsLeft', seconds: 20 });
    expect(snapEtaAt('tiktok', 12)).toEqual({ kind: 'secondsLeft', seconds: 15 });
    expect(snapEtaAt('tiktok', 17)).toEqual({ kind: 'secondsLeft', seconds: 10 });
  });

  it('says "a few seconds" for the last 5', () => {
    expect(snapEtaAt('tiktok', 18)).toEqual({ kind: 'fewSecondsLeft' });
    expect(snapEtaAt('tiktok', 22)).toEqual({ kind: 'fewSecondsLeft' });
  });

  it('never counts back up after running out', () => {
    expect(snapEtaAt('tiktok', 23)).toEqual({ kind: 'fewMoreSeconds' });
    expect(snapEtaAt('tiktok', 28)).toEqual({ kind: 'fewMoreSeconds' });
    expect(snapEtaAt('tiktok', 29)).toEqual({ kind: 'longerThanUsual' });
    expect(snapEtaAt('tiktok', 120)).toEqual({ kind: 'longerThanUsual' });
  });

  it.each(KINDS)('%s only shows multiples of 5, falling over time', (kind) => {
    let previous = Infinity;
    for (let t = 0; t <= 60; t += 0.25) {
      const eta = snapEtaAt(kind, t);
      if (eta.kind !== 'secondsLeft') continue;
      expect(eta.seconds % 5).toBe(0);
      expect(eta.seconds).toBeLessThanOrEqual(previous);
      previous = eta.seconds;
    }
  });
});

describe('snapEtaText', () => {
  const t = (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key);

  it('passes the seconds to the translation', () => {
    expect(snapEtaText({ kind: 'secondsLeft', seconds: 15 }, t)).toBe('snap.etaSecondsLeft:{"count":15}');
  });

  it('has a line for each other state', () => {
    expect(snapEtaText({ kind: 'fewSecondsLeft' }, t)).toBe('snap.etaFewSecondsLeft');
    expect(snapEtaText({ kind: 'fewMoreSeconds' }, t)).toBe('snap.etaFewMoreSeconds');
    expect(snapEtaText({ kind: 'longerThanUsual' }, t)).toBe('snap.etaLongerThanUsual');
  });
});

describe('guessStatusLines', () => {
  it('names what is being read, goes on in order and keeps the last line', () => {
    expect(guessStatusLines(null)[0].key).toBe('snap.statusReadingPhoto');
    expect(guessStatusLines('https://www.seriouseats.com/x')[0].key).toBe('snap.statusReadingPage');
    const lines = guessStatusLines('https://www.tiktok.com/@a/video/7312345678901234567');
    expect(snapStatusKeyAt(lines, 0)).toBe('snap.statusReadingVideo');
    expect(snapStatusKeyAt(lines, 0.3)).toBe('snap.statusFiguringDish');
    expect(snapStatusKeyAt(lines, 0.97)).toBe('snap.statusWritingHome');
  });
});

describe('the ring when the import reports its stages', () => {
  it('follows the estimate until a stage is reported', () => {
    expect(stageProgressAt('tiktok', NO_STAGE, 6)).toBe(snapProgressAt('tiktok', 6));
  });

  it('never goes back and never fills, whatever the timing', () => {
    for (const kind of KINDS) {
      for (const gap of [0.2, 3, 40]) {
        let mark = NO_STAGE;
        let last = 0;
        let now = 0;
        for (const stage of IMPORT_STAGES) {
          now += gap;
          mark = nextStageMark(kind, mark, stage, now);
          for (const after of [0, gap / 2, gap]) {
            const progress = stageProgressAt(kind, mark, now + after);
            expect(progress).toBeGreaterThanOrEqual(last);
            expect(progress).toBeLessThanOrEqual(PROGRESS_CEILING);
            last = progress;
          }
        }
      }
    }
  });

  it('waits at the end of a stage that takes long', () => {
    const mark = nextStageMark('web', NO_STAGE, 'reading', 0);
    expect(stageProgressAt('web', mark, 120)).toBeLessThanOrEqual(0.2);
  });
});

describe('a translation on the same wait (PIN-252)', () => {
  const finishing = nextStageMark('web', nextStageMark('web', NO_STAGE, 'writing', 2), 'finishing', 8);

  it('leaves room on the ring: the finishing touches stop short, and the translation takes the rest', () => {
    const announced = withTranslation('web', finishing, 8.1);
    expect(stageProgressAt('web', announced, 60)).toBeCloseTo(0.9, 5);
    expect(stageTarget('web', { ...announced, stage: 'finishing' }).to).toBe(0.9);
    const translating = nextStageMark('web', announced, 'translating', 10);
    expect(translating.translationAt).toBe(8.1);
    expect(stageProgressAt('web', translating, 10)).toBeGreaterThanOrEqual(stageProgressAt('web', announced, 10));
    expect(stageProgressAt('web', translating, 60)).toBeGreaterThan(0.9);
    expect(stageProgressAt('web', translating, 600)).toBeLessThanOrEqual(PROGRESS_CEILING);
  });

  it('never moves the ring back, even when it is said late', () => {
    // The app found out by itself, after the finishing touches had nearly filled their part.
    const before = stageProgressAt('web', finishing, 30);
    const announced = withTranslation('web', finishing, 30);
    expect(stageProgressAt('web', announced, 30)).toBe(before);
    const translating = nextStageMark('web', announced, 'translating', 30);
    expect(stageProgressAt('web', translating, 30)).toBeGreaterThanOrEqual(before);
    expect(stageProgressAt('web', translating, 40)).toBeGreaterThanOrEqual(before);
    expect(withTranslation('web', announced, 45)).toBe(announced);
  });

  it('counts down for the translation from when it was said', () => {
    expect(importEtaAt('web', finishing, 9)).toEqual({ kind: 'fewSecondsLeft' });
    expect(importEtaAt('web', nextStageMark('web', NO_STAGE, 'writing', 2), 4)).toEqual(snapEtaAt('web', 4));
    const announced = withTranslation('web', finishing, 8);
    expect(importEtaAt('web', announced, 8)).toEqual({ kind: 'secondsLeft', seconds: 15 });
    const translating = nextStageMark('web', announced, 'translating', 10);
    expect(importEtaAt('web', translating, 16)).toEqual(snapEtaAt('translate', 8));
    expect(importEtaAt('web', translating, 60)).toEqual({ kind: 'longerThanUsual' });
  });
});

describe('importSteps', () => {
  const states = (...args: Parameters<typeof importSteps>) => importSteps(...args).map((step) => step.state);

  it('names what is being read', () => {
    const first = (url: string | null, pdf = false) => importSteps('reading', url, pdf)[0].key;
    expect(first('https://www.tiktok.com/@cook/video/7312345678901234567')).toBe('snap.stepReadingPost');
    expect(first('https://www.seriouseats.com/x')).toBe('snap.stepReadingPage');
    expect(first(null)).toBe('snap.stepReadingPhoto');
    expect(first(null, true)).toBe('snap.stepReadingPdf');
  });

  it('ticks a step only once the import is past it', () => {
    expect(states(null, null)).toEqual(['now', 'next', 'next']);
    expect(states('reading', null)).toEqual(['now', 'next', 'next']);
    // The recipe check is part of reading: the cook is not told about it.
    expect(states('checking', null)).toEqual(['now', 'next', 'next']);
    expect(states('writing', null)).toEqual(['done', 'now', 'next']);
    expect(states('finishing', null)).toEqual(['done', 'done', 'now']);
    expect(states('finishing', null, false, true)).toEqual(['done', 'done', 'done']);
  });

  it('has a fourth step for a recipe that is translated on the same wait (PIN-252)', () => {
    const steps = importSteps('finishing', null, false, false, true);
    expect(steps.map((step) => step.key).at(-1)).toBe('snap.stepTranslating');
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'now', 'next']);
    expect(states('translating', null, false, false, true)).toEqual(['done', 'done', 'done', 'now']);
    expect(states('translating', null, false, true, true)).toEqual(['done', 'done', 'done', 'done']);
    // An import that never said a translation was coming keeps its three steps.
    expect(states('translating', null)).toEqual(['done', 'done', 'now']);
  });
});
