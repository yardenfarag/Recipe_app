import { describe, expect, it, vi } from 'vitest';

import { createLatestValueSaver } from './latestValue';

/** A heart on a screen, and a server that answers when told to. */
function heart() {
  const screen = { value: false };
  const sent: { to: boolean; ok: () => void; fail: () => void }[] = [];
  const saveLatest = createLatestValueSaver();
  const tap = () =>
    saveLatest('heart:1', {
      from: screen.value,
      to: !screen.value,
      show: (value) => {
        screen.value = value;
      },
      save: (to) => new Promise<void>((resolve, reject) => sent.push({ to, ok: resolve, fail: () => reject(new Error('no')) })),
    });
  return { screen, sent, tap };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createLatestValueSaver', () => {
  it('shows the tap at once, and puts it back when saving fails', async () => {
    const { screen, sent, tap } = heart();
    const save = tap();
    expect(screen.value).toBe(true);
    await settled();
    sent[0].fail();
    await expect(save).rejects.toThrow('no');
    expect(screen.value).toBe(false);
  });

  it('two quick taps end where they started, sent in order', async () => {
    const { screen, sent, tap } = heart();
    const first = tap();
    await settled();
    const second = tap();
    expect(screen.value).toBe(false);
    expect(sent.map((s) => s.to)).toEqual([true]);
    sent[0].ok();
    await first;
    expect(screen.value).toBe(false);
    await settled();
    sent[1].ok();
    await second;
    expect(sent.map((s) => s.to)).toEqual([true, false]);
    expect(screen.value).toBe(false);
  });

  it('reports one failure for two quick taps offline', async () => {
    const { screen, sent, tap } = heart();
    const failed = vi.fn();
    const first = tap().catch(failed);
    await settled();
    const second = tap().catch(failed);
    sent[0].fail();
    await first;
    await settled();
    sent[1].fail();
    await second;
    expect(failed).toHaveBeenCalledTimes(1);
    expect(screen.value).toBe(false);
  });

  it('goes back to what the server has, not to what was last on screen', async () => {
    const { screen, sent, tap } = heart();
    const first = tap();
    await settled();
    const second = tap();
    sent[0].ok();
    await first;
    await settled();
    sent[1].fail();
    await expect(second).rejects.toThrow();
    expect(screen.value).toBe(true);
  });

  it('skips a tap that was overtaken before it was sent', async () => {
    const { sent, tap } = heart();
    void tap();
    await settled();
    void tap();
    void tap();
    sent[0].ok();
    await settled();
    expect(sent.map((s) => s.to)).toEqual([true, true]);
  });
});
