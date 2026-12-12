/** `askConfirm()` and `showNotice()`: the system alert, with the real English strings. */
import { Alert, type AlertButton } from 'react-native';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { initI18n } from '@/i18n/config';
import { askConfirm, showNotice } from '@/lib/dialog';

beforeAll(() => {
  initI18n('en');
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The buttons of the one system alert that was shown. */
function alertButtons(alert: { mock: { calls: unknown[][] } }): AlertButton[] {
  expect(alert.mock.calls).toHaveLength(1);
  return alert.mock.calls[0][2] as AlertButton[];
}

describe('askConfirm', () => {
  it('asks in the system alert and answers true on the confirm button', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const answer = askConfirm({
      title: 'Delete account?',
      message: "It can't be undone.",
      confirmLabel: 'Delete',
      destructive: true,
    });

    expect(alert).toHaveBeenCalledWith('Delete account?', "It can't be undone.", expect.any(Array));
    const [cancel, confirm] = alertButtons(alert);
    expect(cancel).toMatchObject({ text: 'Cancel', style: 'cancel' });
    expect(confirm).toMatchObject({ text: 'Delete', style: 'destructive' });

    confirm.onPress?.();
    await expect(answer).resolves.toBe(true);
  });

  it('answers false on the cancel button, with the label it was given', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const answer = askConfirm({ title: 'Reminders?', message: 'A couple a week.', cancelLabel: 'Not now' });
    const [cancel, confirm] = alertButtons(alert);
    expect(cancel.text).toBe('Not now');
    expect(confirm).toMatchObject({ text: 'Continue', style: 'default' });

    cancel.onPress?.();
    await expect(answer).resolves.toBe(false);
  });
});

describe('showNotice', () => {
  it('shows a system alert with one OK button', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const closed = showNotice({ title: 'Account deleted', message: 'Thanks for cooking with Pinch.' });
    const buttons = alertButtons(alert);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].text).toBe('OK');

    buttons[0].onPress?.();
    await expect(closed).resolves.toBeUndefined();
  });
});
