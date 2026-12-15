import { withNoteAnswer } from "@shared/lib/noteUpdate";

const keyFor = (userId: string) => `pinch:declinedTweaks:${userId}`;
/** When storage is blocked, a no lasts until the page closes. */
const memory = new Map<string, string[]>();

/** The habits from notes this cook said no to ("less:garlic"), so each is asked about once. */
export function declinedTweaks(userId: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyFor(userId)) ?? "null");
    if (Array.isArray(saved)) return saved.filter((key): key is string => typeof key === "string");
  } catch {
    // Blocked or broken: what this visit knows.
  }
  return memory.get(userId) ?? [];
}

const notesKeyFor = (userId: string) => `pinch:declinedNotes:${userId}`;
const noteMemory = new Map<string, string[]>();

/** The notes this cook said no to putting into their recipe (noteAnswerKey), so each is offered once. */
export function declinedNotes(userId: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(notesKeyFor(userId)) ?? "null");
    if (Array.isArray(saved)) return saved.filter((key): key is string => typeof key === "string");
  } catch {
    // Blocked or broken: what this visit knows.
  }
  return noteMemory.get(userId) ?? [];
}

export function declineNote(userId: string, key: string): void {
  const next = withNoteAnswer(declinedNotes(userId), key);
  noteMemory.set(userId, next);
  try {
    window.localStorage.setItem(notesKeyFor(userId), JSON.stringify(next));
  } catch {
    // Kept in memory instead.
  }
}

export function declineTweak(userId: string, key: string): void {
  const next = [...new Set([...declinedTweaks(userId), key])];
  memory.set(userId, next);
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // Kept in memory instead.
  }
}
