import { withSaveLimit } from './saveLimit';

/**
 * One value the person keeps tapping, such as a heart or a name, on data the screen keeps elsewhere (PIN-199).
 * For a list of things with several kinds of changes, see optimisticStore.ts.
 */
export type LatestValueChange<T> = {
  /** What it was before this tap. */
  from: T;
  to: T;
  /** Puts a value on the screen: `to` at once, or the last saved one when saving fails. */
  show: (value: T) => void;
  save: (value: T) => Promise<unknown>;
};

/**
 * Shows each tap at once and saves them one at a time. A tap that was overtaken by a newer one while it waited is not
 * sent, and its failure isn't reported: the newer one decides. If the last one fails, the value the server has comes
 * back and the promise rejects. `key` names the thing and the field, such as `heart:<recipe id>`.
 */
export function createLatestValueSaver() {
  const fields = new Map<string, { saved: unknown; turn: number; tail: Promise<unknown> }>();

  return function saveLatest<T>(key: string, { from, to, show, save }: LatestValueChange<T>): Promise<void> {
    const field = fields.get(key) ?? { saved: from, turn: 0, tail: Promise.resolve() };
    fields.set(key, field);
    const turn = ++field.turn;
    show(to);
    const run = field.tail.then(async () => {
      if (field.turn !== turn) return;
      try {
        await withSaveLimit(() => save(to));
        field.saved = to;
        // Again: a read that started before the save may have brought the old value back meanwhile.
        if (field.turn === turn) show(to);
      } catch (err) {
        if (field.turn !== turn) return;
        show(field.saved as T);
        throw err;
      } finally {
        if (field.turn === turn) fields.delete(key);
      }
    });
    field.tail = run.catch(() => undefined);
    return run;
  };
}
