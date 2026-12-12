import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ platform: { OS: 'ios' }, share: vi.fn() }));
vi.mock('react-native', () => ({
  Platform: mocks.platform,
  Share: { share: mocks.share, dismissedAction: 'dismissedAction' },
}));

vi.mock('@/lib/legal', () => ({ LEGAL_BASE_URL: 'https://pinch-app.io' }));

import { appShareMessage, appShareUrl, shareApp } from '@/lib/shareApp';

afterEach(() => {
  mocks.share.mockReset();
});

describe('appShareUrl', () => {
  it('links to the landing page with UTM tags for the sharing platform', () => {
    const url = new URL(appShareUrl('ios'));
    expect(url.origin + url.pathname).toBe('https://pinch-app.io/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'pinch_app',
      utm_medium: 'share',
      utm_campaign: 'share_pinch',
      utm_content: 'ios',
    });
  });
});

describe('appShareMessage', () => {
  it('puts the link on its own line', () => {
    expect(appShareMessage(' Try Pinch: ', 'https://pinch-app.io/')).toBe(
      'Try Pinch:\nhttps://pinch-app.io/',
    );
  });

  it('falls back to the link alone', () => {
    expect(appShareMessage('  ', 'https://pinch-app.io/')).toBe('https://pinch-app.io/');
  });
});

describe('shareApp', () => {
  it('opens the share sheet with the link beside the text on iOS', async () => {
    mocks.platform.OS = 'ios';
    mocks.share.mockResolvedValue({ action: 'sharedAction' });

    await expect(shareApp({ title: 'Pinch', message: ' Try it: ' })).resolves.toBe('shared');
    expect(mocks.share).toHaveBeenCalledWith({ title: 'Pinch', message: 'Try it:', url: appShareUrl('ios') });
  });

  it('puts the link in the text on Android, which ignores `url`', async () => {
    mocks.platform.OS = 'android';
    mocks.share.mockResolvedValue({ action: 'sharedAction' });

    await expect(shareApp({ title: 'Pinch', message: 'Try it:' })).resolves.toBe('shared');
    expect(mocks.share).toHaveBeenCalledWith({ title: 'Pinch', message: `Try it:\n${appShareUrl('android')}` });
  });

  it('reports a closed share sheet as dismissed', async () => {
    mocks.share.mockResolvedValue({ action: 'dismissedAction' });
    await expect(shareApp({ title: 'Pinch', message: 'Try it:' })).resolves.toBe('dismissed');
  });
});
