import { afterEach, describe, expect, it, vi } from 'vitest';

import { ensurePhotoPermission } from './photoPermission';

const mocks = vi.hoisted(() => ({
  os: 'ios' as string,
  camera: vi.fn(async () => ({ granted: true, canAskAgain: true })),
  library: vi.fn(async () => ({ granted: true, canAskAgain: true })),
  openSettings: vi.fn(async () => undefined),
  askConfirm: vi.fn(async (_options: { confirmLabel?: string; cancelLabel?: string }) => false),
  showNotice: vi.fn(async () => undefined),
  logTap: vi.fn(),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: mocks.camera,
  requestMediaLibraryPermissionsAsync: mocks.library,
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mocks.os;
    },
  },
  Linking: { openSettings: mocks.openSettings },
}));
vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/lib/dialog', () => ({ askConfirm: mocks.askConfirm, showNotice: mocks.showNotice }));
vi.mock('@/lib/interactionLog', () => ({ logTap: mocks.logTap }));

afterEach(() => {
  vi.clearAllMocks();
  mocks.os = 'ios';
});

describe('ensurePhotoPermission', () => {
  it('goes ahead quietly when access is allowed', async () => {
    await expect(ensurePhotoPermission('camera', 'pantry_scan')).resolves.toBe(true);
    expect(mocks.camera).toHaveBeenCalledTimes(1);
    expect(mocks.askConfirm).not.toHaveBeenCalled();
    expect(mocks.logTap).not.toHaveBeenCalled();
  });

  it('logs a refusal and opens Settings when asked to', async () => {
    mocks.camera.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    mocks.askConfirm.mockResolvedValueOnce(true);

    await expect(ensurePhotoPermission('camera', 'pantry_scan')).resolves.toBe(false);

    expect(mocks.askConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: 'settings.openSettings', cancelLabel: 'common.notNow' }),
    );
    expect(mocks.openSettings).toHaveBeenCalledTimes(1);
    expect(mocks.logTap.mock.calls).toEqual([
      ['pantry_scan.permission_denied', { source: 'camera', can_ask_again: false }],
      ['pantry_scan.permission_alert.open_settings', { source: 'camera' }],
    ]);
  });

  it('stays put on Not now', async () => {
    mocks.library.mockResolvedValueOnce({ granted: false, canAskAgain: false });

    await expect(ensurePhotoPermission('library', 'snap.photo')).resolves.toBe(false);

    expect(mocks.openSettings).not.toHaveBeenCalled();
    expect(mocks.logTap).toHaveBeenLastCalledWith('snap.photo.permission_alert.not_now', { source: 'library' });
  });

  it('shows a plain notice on the web, which has no Settings page to open', async () => {
    mocks.os = 'web';
    mocks.library.mockResolvedValueOnce({ granted: false, canAskAgain: true });

    await expect(ensurePhotoPermission('library', 'settings.avatar')).resolves.toBe(false);

    expect(mocks.showNotice).toHaveBeenCalledTimes(1);
    expect(mocks.askConfirm).not.toHaveBeenCalled();
    expect(mocks.openSettings).not.toHaveBeenCalled();
  });
});
