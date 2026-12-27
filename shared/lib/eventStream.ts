/** Reading an answer that arrives piece by piece (`text/event-stream`): Pinchat's (PIN-245) and an import's (PIN-200). */

/** Cuts a stream of text into the `data:` messages in it. Lines that start with ":" are keep-alives. */
export function createEventReader(): { push(chunk: string): unknown[] } {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk.replace(/\r\n?/g, '\n');
      const out: unknown[] = [];
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end === -1) break;
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!data) continue;
        try {
          out.push(JSON.parse(data));
        } catch {
          // A broken message is skipped; the end of the stream says whether the answer was whole.
        }
      }
      return out;
    },
  };
}
