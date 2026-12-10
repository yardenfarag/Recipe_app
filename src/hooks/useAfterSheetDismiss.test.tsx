/**
 * A change behind a sheet waits until the sheet has gone on iOS (PIN-207), and runs at once elsewhere.
 * React Native Testing Library v14: renderHook is async, always await it.
 */
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AFTER_DISMISS_FALLBACK_MS, useAfterSheetDismiss } from './useAfterSheetDismiss';

const realPlatform = Platform.OS;

/** Renders the hook on `os`; fake timers start after the render. */
async function sheetOn(os: typeof Platform.OS) {
  Platform.OS = os;
  const rendered = await renderHook(() => useAfterSheetDismiss());
  vi.useFakeTimers();
  return rendered;
}

afterEach(() => {
  Platform.OS = realPlatform;
  vi.useRealTimers();
});

describe('useAfterSheetDismiss', () => {
  it('on iOS, holds the change until the sheet says it has gone', async () => {
    const change = vi.fn();
    const { result } = await sheetOn('ios');

    await act(async () => result.current.run(change));
    expect(change).not.toHaveBeenCalled();

    await act(async () => result.current.onDismiss());
    expect(change).toHaveBeenCalledTimes(1);

    // The fallback was cancelled, and a late onDismiss doesn't run it again.
    await act(async () => vi.advanceTimersByTime(AFTER_DISMISS_FALLBACK_MS));
    await act(async () => result.current.onDismiss());
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('on iOS, runs the change after the fallback if the sheet never reports back', async () => {
    const change = vi.fn();
    const { result } = await sheetOn('ios');

    await act(async () => result.current.run(change));
    await act(async () => vi.advanceTimersByTime(AFTER_DISMISS_FALLBACK_MS - 1));
    expect(change).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('on iOS, runs held changes in order, each once', async () => {
    const order: string[] = [];
    const { result } = await sheetOn('ios');

    await act(async () => {
      result.current.run(() => order.push('first'));
      result.current.run(() => order.push('second'));
    });
    await act(async () => result.current.onDismiss());
    await act(async () => vi.advanceTimersByTime(AFTER_DISMISS_FALLBACK_MS));
    expect(order).toEqual(['first', 'second']);
  });

  it('on iOS, runs a held change if the sheet goes away with its component', async () => {
    const change = vi.fn();
    const { result, unmount } = await sheetOn('ios');

    await act(async () => result.current.run(change));
    await unmount();
    expect(change).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(AFTER_DISMISS_FALLBACK_MS));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it.each(['android', 'web'] as const)('on %s, runs the change at once', async (os) => {
    const change = vi.fn();
    const { result } = await sheetOn(os);

    await act(async () => result.current.run(change));
    expect(change).toHaveBeenCalledTimes(1);
  });
});
