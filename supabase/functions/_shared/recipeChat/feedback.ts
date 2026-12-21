/**
 * Thumbs and "Report this answer" (PIN-245, ADR 046).
 *
 * The server keeps no question and no answer, so it can't look up what a vote is about. Instead every answer ends with
 * a ticket: a few facts about the answer (which model wrote it, whether it had a photo, how it ended, a fingerprint of
 * its text), sealed so that only this server can read or make one, and only for the cook it was made for.
 *
 * - A vote stores the ticket's facts and the thumb. No cook, no text.
 * - A report stores the one question and answer the cook chose to send, with their account, for 90 days. The
 *   fingerprint says whether the text is what the server really sent.
 */
import { openJson, sealJson } from '../core/sealedPayload.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { photoBytes } from '../pantry/photoInput.ts';
import type { ChatPhoto } from './photo.ts';
import type { RecipeRef } from './request.ts';

/** How an answer ended. */
export type AnswerOutcome = 'answered' | 'fixed' | 'declined' | 'photo_rejected' | 'photo_unclear';

export type Ticket = {
  /** A new id for this answer. Nothing else is stored under it unless the cook votes or reports. */
  id: string;
  model: string;
  photo: boolean;
  outcome: AnswerOutcome;
  /** The fixed text shown, when there was one. */
  topic: string | null;
  language: string;
  recipeKind: RecipeRef['kind'];
  /** Seconds since 1970. */
  at: number;
  question: string;
  answer: string;
  /** Fingerprints of the recipe asked about and of the photo sent, so a report can't name another recipe or carry another photo. */
  recipe: string;
  photoPrint: string | null;
};

/** A ticket can be used for two days: the app keeps a conversation for one. */
const TICKET_MAX_AGE_SECONDS = 48 * 60 * 60;

const context = (userId: string) => `recipe-chat|${userId}`;

/** A short fingerprint of a text, the same however its white space was kept. */
export async function fingerprint(text: string): Promise<string> {
  // Without the characters nobody sees (direction marks, joiners): a report's text arrives without them.
  const plain = text.normalize('NFC').replace(/(?!\s)[\p{Cc}\p{Cf}\p{Co}\p{Cn}]+/gu, '').replace(/\s+/g, ' ').trim();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The recipe a question was about, as a ticket holds it. A shared link is a key, so only its fingerprint is kept. */
export function recipePrint(recipe: RecipeRef): Promise<string> {
  return fingerprint(`${recipe.kind}:${recipe.kind === 'share' ? recipe.token : recipe.id}`);
}

/** The start of today, UTC. A vote is kept by day, so its time can't be matched with what a cook did at that moment. */
function today(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** A second id made from the answer's, so a report (which has a cook) can't be matched with a vote (which has none). */
async function reportId(answerId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`recipe-chat-report|${answerId}`))).slice(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sealTicket(ticket: Ticket, userId: string, secret: string): Promise<string> {
  return sealJson(ticket, context(userId), secret);
}

/** The ticket, or null when it is not ours, not this cook's, or too old. */
export async function openTicket(sealed: string, userId: string, secret: string, now = Date.now()): Promise<Ticket | null> {
  const ticket = await openJson<Ticket>(sealed, context(userId), secret);
  if (!ticket || typeof ticket.id !== 'string' || typeof ticket.at !== 'number') return null;
  const age = Math.floor(now / 1000) - ticket.at;
  return age >= -60 && age <= TICKET_MAX_AGE_SECONDS ? ticket : null;
}

/**
 * A pass for one sentence of an answer (speak.ts). It lets the app have that sentence read aloud while the rest is
 * still being written, before the answer has its ticket. Sealed like a ticket: only this server can make one, only
 * for the cook it was made for, and it holds a fingerprint of the sentence, so nothing else can be read with it.
 */
type SayPass = { say: string; at: number };

export async function sealSayPass(sentence: string, userId: string, secret: string, now = Date.now()): Promise<string> {
  const pass: SayPass = { say: await fingerprint(sentence), at: Math.floor(now / 1000) };
  return sealJson(pass, context(userId), secret);
}

/** Whether `sealed` is a pass for exactly this text: ours, this cook's, and not older than a ticket may be. */
export async function isPassFor(sealed: string, text: string, userId: string, secret: string, now = Date.now()): Promise<boolean> {
  const pass = await openJson<SayPass>(sealed, context(userId), secret);
  if (!pass || typeof pass.say !== 'string' || typeof pass.at !== 'number') return false;
  const age = Math.floor(now / 1000) - pass.at;
  if (age < -60 || age > TICKET_MAX_AGE_SECONDS) return false;
  return text.trim().length > 0 && (await fingerprint(text)) === pass.say;
}

/** One vote per answer: voting again changes it. */
export async function recordVote(admin: Db, ticket: Ticket, vote: 'up' | 'down'): Promise<boolean> {
  const { error } = await admin.from('recipe_chat_votes').upsert(
    {
      answer_id: ticket.id,
      vote,
      model: ticket.model,
      had_photo: ticket.photo,
      outcome: ticket.outcome,
      language_code: ticket.language,
      recipe_kind: ticket.recipeKind,
      created_at: today(),
      updated_at: today(),
    },
    { onConflict: 'answer_id' },
  );
  if (error) console.error('[recipe-chat] vote not kept', error.code ?? 'error');
  return !error;
}

export type ReportInput = {
  userId: string;
  ticket: Ticket;
  recipe: RecipeRef;
  recipeTitle: string | null;
  question: string;
  answer: string;
  note: string;
  photo: ChatPhoto | null;
};

/** One report per answer: sending it again replaces it. */
export async function recordReport(admin: Db, input: ReportInput): Promise<boolean> {
  const { ticket } = input;
  // A fixed text is ours and the same for everyone, so its name is enough.
  const fixed = ticket.outcome !== 'answered';
  const sameAnswer = fixed || (await fingerprint(input.answer)) === ticket.answer;
  const sameQuestion = (await fingerprint(input.question)) === ticket.question;
  // Only the recipe the question was about, and only the photo that was sent with it.
  const sameRecipe = (await recipePrint(input.recipe)) === ticket.recipe;
  const samePhoto = input.photo !== null && ticket.photoPrint !== null && (await fingerprint(input.photo.base64)) === ticket.photoPrint;
  const photo = input.photo && samePhoto ? photoBytes(input.photo.base64) : null;
  const { error } = await admin.from('recipe_chat_reports').upsert(
    {
      answer_id: await reportId(ticket.id),
      user_id: input.userId,
      recipe_kind: ticket.recipeKind,
      // A shared link is a key to the recipe, so it is not kept.
      recipe_ref: sameRecipe && input.recipe.kind !== 'share' ? input.recipe.id : null,
      recipe_title: sameRecipe ? input.recipeTitle : null,
      question: input.question,
      answer: fixed ? `[${ticket.outcome}${ticket.topic ? `: ${ticket.topic}` : ''}]` : input.answer,
      note: input.note || null,
      // bytea over PostgREST: the hex form.
      photo: photo ? `\\x${[...photo].map((b) => b.toString(16).padStart(2, '0')).join('')}` : null,
      model: ticket.model,
      had_photo: ticket.photo,
      outcome: ticket.outcome,
      language_code: ticket.language,
      answered_at: new Date(ticket.at * 1000).toISOString(),
      text_verified: sameAnswer && sameQuestion,
    },
    { onConflict: 'answer_id' },
  );
  if (error) console.error('[recipe-chat] report not kept', error.code ?? 'error');
  return !error;
}
