/**
 * Cuts a model's answer into sentences while it is still being written (PIN-245, ADR 046). The server checks each
 * sentence before sending it, so nothing unchecked reaches the cook.
 *
 * The pieces join back into exactly the text that came in: every space and line break stays with the sentence before
 * it. So a cut in an odd place ("approx. 5 min") only makes the check look at two shorter pieces; the cook reads the
 * same words.
 */

/** Ends a sentence when white space follows: Latin, Arabic and CJK marks. A dot inside "1.5" or "evil.com" doesn't. */
const END_MARKS = new Set(['.', '!', '?', '…', '؟', '۔', '。', '！', '？']);
/** Closing marks that belong to the sentence they follow: `He said "stir."` */
const CLOSERS = new Set(['"', "'", '”', '’', '»', ')', ']', '*', '_']);

/** A sentence that never ends is cut here, at the last space, so a model can't hold everything back from the check. */
export const MAX_SENTENCE_CHARS = 400;

function isSpace(char: string): boolean {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t' || char === '\u00a0';
}

/** "1." or "12." at the start of a line: a list number, not the end of a sentence. */
function isListNumber(text: string, dotIndex: number): boolean {
  let i = dotIndex - 1;
  let digits = 0;
  while (i >= 0 && text[i] >= '0' && text[i] <= '9') {
    digits += 1;
    i -= 1;
  }
  if (digits === 0 || digits > 2) return false;
  while (i >= 0 && (text[i] === ' ' || text[i] === '\t')) i -= 1;
  return i < 0 || text[i] === '\n';
}

/**
 * Where the first complete sentence in `text` ends (the index after its trailing white space), or -1 when none is
 * complete yet. A sentence is complete only once something follows its white space, or a line break ends it: the next
 * piece could still add to "wait..." or bring more spaces.
 */
function firstSentenceEnd(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '\n') {
      let end = i + 1;
      while (end < text.length && isSpace(text[end])) end += 1;
      // More line breaks may still come; wait for the next word.
      return end < text.length ? end : -1;
    }
    if (!END_MARKS.has(char)) continue;
    if (char === '.' && isListNumber(text, i)) continue;
    let end = i + 1;
    while (end < text.length && (END_MARKS.has(text[end]) || CLOSERS.has(text[end]))) end += 1;
    if (end >= text.length) return -1;
    if (!isSpace(text[end])) continue;
    while (end < text.length && isSpace(text[end])) end += 1;
    return end < text.length ? end : -1;
  }
  return -1;
}

export class SentenceBuffer {
  private buffer = '';

  /** Adds text as it arrives and returns the sentences it completed, in order. */
  push(text: string): string[] {
    this.buffer += text;
    const out: string[] = [];
    for (;;) {
      const end = firstSentenceEnd(this.buffer);
      if (end >= 0) {
        out.push(this.buffer.slice(0, end));
        this.buffer = this.buffer.slice(end);
        continue;
      }
      if (this.buffer.length <= MAX_SENTENCE_CHARS) break;
      const space = this.buffer.lastIndexOf(' ', MAX_SENTENCE_CHARS);
      const cut = space > 0 ? space + 1 : MAX_SENTENCE_CHARS;
      out.push(this.buffer.slice(0, cut));
      this.buffer = this.buffer.slice(cut);
    }
    return out;
  }

  /** What is left when the answer ends, or null. */
  flush(): string | null {
    const rest = this.buffer;
    this.buffer = '';
    return rest.trim() ? rest : null;
  }

  /** What is held back so far, for a look at how the answer starts. */
  peek(): string {
    return this.buffer;
  }
}

/** All the sentences of a finished text. */
export function splitSentences(text: string): string[] {
  const buffer = new SentenceBuffer();
  const out = buffer.push(text);
  const rest = buffer.flush();
  return rest ? [...out, rest] : out;
}
