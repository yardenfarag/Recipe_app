// Scoring for the PIN-228 timeline eval. Pure, so it is unit-tested in timelineScore_test.ts.

export type TimelineCase = {
  slug: string;
  lang: string;
  title: string;
  /** Is the whole finished dish still good and safe the next day? `either` isn't scored: cooks would disagree. */
  day_before: 'yes' | 'no' | 'either';
  part_day_before: 'yes' | 'no' | 'either';
  serve: string[];
  oven: boolean;
  /** Every temperature the recipe states. Empty: it states none. */
  oven_celsius: number[];
  /** The range a fair reader could give. Null: the recipe leaves it open. */
  work_minutes: [number, number] | null;
  wait_minutes: [number, number] | null;
};

export type TimelineAnswer = {
  work_minutes: number;
  wait_minutes: number;
  oven_minutes: number;
  oven_celsius: number | null;
  serve: string;
  day_before_reason: string;
  day_before: boolean;
  part_day_before: string;
};

/** In range, or off by no more than a fifth or five minutes: a timeline rounds to five minutes anyway. */
export function inRange(value: number, [low, high]: [number, number]): boolean {
  return value >= low - Math.max(5, low * 0.2) && value <= high + Math.max(5, high * 0.2);
}

const share = (values: boolean[]) => (values.length === 0 ? 1 : values.filter(Boolean).length / values.length);

/** A call that failed counts as wrong everywhere, except that it never says "make it the day before". */
export function score(answers: { testCase: TimelineCase; answer: TimelineAnswer | null }[]) {
  const notes: string[] = [];
  const note = (ok: boolean, text: string) => {
    if (!ok) notes.push(text);
    return ok;
  };
  const wrongAhead: string[] = [];
  const found: boolean[] = [];
  const serve: boolean[] = [], oven: boolean[] = [], celsius: boolean[] = [], work: boolean[] = [], wait: boolean[] = [];
  const said = new Map<string, Set<boolean>>();
  let notAhead = 0;
  for (const { testCase: c, answer: a } of answers) {
    if (a) said.set(c.slug, (said.get(c.slug) ?? new Set()).add(a.day_before));
    if (c.day_before === 'no') {
      notAhead += 1;
      if (a?.day_before) {
        wrongAhead.push(c.title);
        notes.push(`**${c.title}: day before, wrongly.** ${a.day_before_reason}`);
      }
    }
    if (c.day_before === 'yes') found.push(note(a?.day_before === true, `${c.title}: not the day before. ${a?.day_before_reason}`));
    serve.push(note(!!a && c.serve.includes(a.serve), `${c.title}: serve ${a?.serve}, not ${c.serve.join(' or ')}`));
    oven.push(note(!!a && a.oven_minutes > 0 === c.oven, `${c.title}: oven ${a?.oven_minutes} minutes`));
    const degrees = c.oven_celsius.length > 0
      ? !!a?.oven_celsius && c.oven_celsius.some((known) => Math.abs(known - a.oven_celsius!) <= 5)
      : !!a && !a.oven_celsius;
    celsius.push(note(degrees, `${c.title}: ${a?.oven_celsius} °C, not ${c.oven_celsius.join(' or ') || 'none'}`));
    if (c.work_minutes) {
      work.push(note(!!a && inRange(a.work_minutes, c.work_minutes), `${c.title}: work ${a?.work_minutes}, not ${c.work_minutes.join('–')}`));
    }
    if (c.wait_minutes) {
      wait.push(note(!!a && inRange(a.wait_minutes, c.wait_minutes), `${c.title}: wait ${a?.wait_minutes}, not ${c.wait_minutes.join('–')}`));
    }
  }
  return {
    wrongAhead,
    notAhead,
    foundAhead: share(found),
    steady: share([...said.values()].map((set) => set.size === 1)),
    serve: share(serve),
    oven: share(oven),
    celsius: share(celsius),
    work: share(work),
    wait: share(wait),
    failed: answers.filter(({ answer }) => !answer).length,
    notes,
  };
}
