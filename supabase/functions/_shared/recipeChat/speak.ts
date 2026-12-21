/**
 * Pinchat's own voice (PIN-245, ADR 046): an answer read aloud by a voice model, in place of the browser's voice.
 *
 * - Only an answer Pinchat itself wrote is read. The app sends the answer's ticket and its text; the ticket holds a
 *   fingerprint of what the server sent, so nobody can have other text read on Pinch's bill.
 * - One voice for each language, picked by Yarden (21 December 2026). The model reads every one of the five languages
 *   in any of the voices, so a voice asked to read another language still reads it, with an accent.
 * - The sound is made, sent and forgotten. Nothing is stored.
 */
import { estimateSpeechCostUsd } from '../llm/speech.ts';
import { fingerprint, type Ticket } from './feedback.ts';
import type { ChatLanguage } from './safetyWords.ts';

/** ElevenLabs v4 Turbo: the faster, cheaper one of the two ElevenLabs models that read Hebrew. */
export const SPEECH_MODEL = 'elevenlabs/eleven-v4-turbo';

/** The voice for each language, by its id in ElevenLabs' voice library. */
export const SPEECH_VOICES: Record<ChatLanguage, string> = {
  /** Mark: natural, conversational. */
  en: 'UgBBYS2sOqTuMpoF3BR0',
  /** Roee: warm, calm. */
  he: '54VrwgCiq9f5XaDtdWNK',
  /** David Martin: confident, balanced. */
  es: 'Nh2zY9kknu6z4pZy6FhD',
  /** Artem Lebedev. */
  ru: 'rQOBu7YxCDxGiFdTm28w',
  /** Adam: deep, rich. */
  ar: 'OFHP1Qg30FPoNfkUFFlA',
};

/**
 * The longest answer that is read. The longest of the 84 answers in the model test was 331 characters; past this an
 * answer is read by the device's own voice.
 */
export const MAX_SPOKEN_CHARS = 900;

/**
 * A reading is counted by its length, in units of this many characters: a sentence is one or two, a whole answer
 * three or four. So the day's limit is a limit on what is read, however it is cut up.
 */
export const SPOKEN_UNIT_CHARS = 100;

/** How many units reading this text takes from the day's limit. */
export function speechUnits(text: string): number {
  return Math.max(1, Math.ceil([...text].length / SPOKEN_UNIT_CHARS));
}

/** Whether `answer` is the text the server sent for this ticket. A fixed text or a decline has no answer to read. */
export async function isAnswerOf(ticket: Ticket, answer: string): Promise<boolean> {
  return ticket.outcome === 'answered' && answer.trim().length > 0 && (await fingerprint(answer)) === ticket.answer;
}

/** The answer as one run of words: a voice reads a line break as nothing, and a list reads better with pauses. */
export function spokenText(answer: string): string {
  return answer
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
    .map((line) => (/[.!?:;,…。]$/u.test(line) ? line : `${line}.`))
    .join(' ');
}

/** What reading this text costs, for the usage record. */
export function speechCostUsd(text: string): number {
  return estimateSpeechCostUsd(SPEECH_MODEL, [...text].length);
}
