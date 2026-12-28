/**
 * A report about a bug in our own code, for the agent that fixes bugs (PIN-251, ADR 056).
 *
 * The repository is public: the report ends up in job logs and pull requests, and is all the coding agent is told. So
 * it is built only from things our code chose, and never from what a page or a cook gave us: the kind of error, the
 * places in our files, and the message only when it has one of a few fixed shapes.
 */
import { AppError, FetchError } from '../core/errors.ts';

export interface BugReport {
  platform: string;
  /** The class of the error: TypeError, AppError... */
  kind: string;
  /** Null when the message could hold text from the page. */
  message: string | null;
  /** Innermost first. The line is of the compiled file, so near the one in our source, not on it: "scrapeCreatorsGet (_shared/extraction/sources/scrapecreators.ts:104)". */
  frames: string[];
}

const MAX_FRAMES = 12;
const FRAME = /\/functions\/((?:_shared\/)?[\w./-]+\.ts):(\d+)(?::\d+)?\)?$/;

/** Messages the JavaScript engine writes, where the only free part is a name from our own code. */
const PLAIN_MESSAGES = [
  /^Cannot (?:read|set) properties of (?:undefined|null) \((?:reading|setting) '[A-Za-z_$][\w$]{0,40}'\)$/,
  /^[A-Za-z_$][\w$.?()]{0,80} is not (?:a function|iterable|defined|a constructor)$/,
  /^(?:undefined|null|object null) is not iterable\b[\w (),'.\[\]]{0,80}$/,
  /^Cannot access '[A-Za-z_$][\w$]{0,40}' before initialization$/,
  /^Assignment to constant variable\.$/,
  /^Maximum call stack size exceeded$/,
  /^Invalid (?:array length|time value|count value: -?\d+)$/,
  /^URI malformed$/,
];

/** Null when it isn't a bug of ours (a site or provider refused or was slow), or nothing says where it broke. */
export function bugReport(err: unknown, platform: string): BugReport | null {
  if (!(err instanceof Error)) return null;
  if (err instanceof FetchError && (err.details?.timedOut === true || err.details?.status !== undefined)) return null;
  // Only what comes after the message, which could hold lines made to look like a trace.
  const stack = err.stack ?? '';
  const messageAt = stack.indexOf(err.message);
  if (messageAt < 0) return null;
  const frames = stack.slice(messageAt + err.message.length)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '))
    .flatMap((line) => {
      const place = FRAME.exec(line);
      if (!place) return [];
      const name = /^at (?:async )?(?:new )?([\w$.<>]{1,80}) \(/.exec(line)?.[1] ?? 'anonymous';
      return [`${name} (${place[1]}:${place[2]})`];
    })
    .slice(0, MAX_FRAMES);
  if (frames.length === 0) return null;
  // An AppError's message can quote a provider, so only its class goes along. Its place is in the frames.
  const message = !(err instanceof AppError) && PLAIN_MESSAGES.some((shape) => shape.test(err.message)) ? err.message : null;
  return { platform, kind: /^\w{1,40}$/.test(err.name) ? err.name : 'Error', message, frames };
}

/** The same bug gives the same text, also after lines above it moved. */
export function bugFingerprint(report: BugReport): string {
  return `${report.kind} ${report.frames[0].replace(/:\d+\)$/, ')')}`.slice(0, 300);
}
