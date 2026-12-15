/**
 * The step before sharing your own version (PIN-238), and the note a friend reads, with the real English strings.
 * React Native Testing Library v14: render is async, always await it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ShareVersionSheet } from '@/components/recipe/ShareVersionSheet';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { createRecipeShare, getShareVersion } from '@shared/lib/supabase/recipeShare';

vi.mock('@shared/lib/supabase/recipeShare', () => ({ createRecipeShare: vi.fn(), getShareVersion: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'x@y.test', user_metadata: { full_name: 'Dana Cohen' } } }),
}));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/lib/a11y', () => ({ announce: vi.fn() }));
// The sheet itself isn't under test: what is in it, and when it says it has gone.
const sheet = vi.hoisted(() => ({ onDismiss: () => undefined as void }));
vi.mock('@/components/SheetModal', () => ({
  SheetModal: ({ visible, children, onDismiss }: { visible: boolean; children: React.ReactNode; onDismiss: () => void }) => {
    sheet.onDismiss = onDismiss;
    return visible ? children : null;
  },
}));
vi.mock('@/components/ui/Skeleton', () => ({ Skeleton: () => null, SkeletonGroup: () => null }));
vi.mock('@/components/ui/tokens', async (original) => ({
  ...(await original<typeof import('@/components/ui/tokens')>()),
  KitIcon: () => null,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

const realPlatform = Platform.OS;
const swaps = [
  { from: 'Heavy cream', to: 'Coconut milk' },
  { from: 'Peanuts', to: null },
];
const url = 'https://pinch-app.io/s/t';

async function open() {
  const props = { onClose: vi.fn(), onSend: vi.fn(), onNothingToShow: vi.fn() };
  const { rerender } = await render(<ShareVersionSheet visible recipeId="r1" {...props} />);
  await act(async () => {});
  const close = () => rerender(<ShareVersionSheet visible={false} recipeId="r1" {...props} />);
  return { ...props, close };
}

/** Text on the screen, without the invisible marks that keep a name in its own direction. */
const shows = (text: string) =>
  screen.queryAllByText(text, { normalizer: (content) => content.replace(/[\u2068\u2069]/g, '') }).length > 0;
const press = (element: Parameters<typeof fireEvent.press>[0]) => act(async () => void fireEvent.press(element));
const nameSwitch = () => screen.getByRole('switch', { name: 'Add my first name' });
const share = () => press(screen.getByRole('button', { name: 'Share' }));

beforeAll(() => {
  initI18n('en');
});
beforeEach(() => {
  vi.mocked(getShareVersion).mockReset().mockResolvedValue({ status: 'ok', version: { swaps, choice: null } });
  vi.mocked(createRecipeShare).mockReset().mockResolvedValue({ status: 'ok', token: 't', url, reused: false });
});
afterEach(() => {
  Platform.OS = realPlatform;
});

describe('ShareVersionSheet', () => {
  it('shows what the link will say, with the name off, and shares just that', async () => {
    const { onSend, onClose } = await open();
    expect(nameSwitch().props.accessibilityState.checked).toBe(false);
    expect(shows('A cook’s own version')).toBe(true);
    expect(shows('coconut milk instead of heavy cream')).toBe(true);
    expect(shows('no peanuts')).toBe(true);
    expect(JSON.stringify(screen.toJSON())).not.toContain('Dana');
    await share();
    expect(createRecipeShare).toHaveBeenCalledWith('r1', { swaps: true, name: null });
    expect(onClose).toHaveBeenCalledOnce();
    await act(async () => sheet.onDismiss());
    expect(onSend).toHaveBeenCalledWith(url);
  });

  it('on iOS, opens the share sheet only once this one has gone (PIN-207)', async () => {
    Platform.OS = 'ios';
    const { onSend, onClose } = await open();
    await share();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => sheet.onDismiss());
    expect(onSend).toHaveBeenCalledWith(url);
  });

  it('adds the name as it will be drawn, and asks for one that is empty', async () => {
    await open();
    await press(nameSwitch());
    expect(shows('Dana’s version')).toBe(true);
    const field = screen.getByLabelText('First name');
    await act(async () => void fireEvent.changeText(field, '12'));
    await share();
    expect(shows('Add a name, or turn this off.')).toBe(true);
    expect(createRecipeShare).not.toHaveBeenCalled();
    await act(async () => void fireEvent.changeText(field, ' dee <3 '));
    expect(shows('dee’s version')).toBe(true);
    await share();
    expect(createRecipeShare).toHaveBeenCalledWith('r1', { swaps: true, name: 'dee' });
  });

  it('can leave out the list, and starts from what the live link shows', async () => {
    vi.mocked(getShareVersion).mockResolvedValue({ status: 'ok', version: { swaps, choice: { swaps: true, name: 'Dee' } } });
    await open();
    expect(shows('Dee’s version')).toBe(true);
    await press(screen.getByRole('switch', { name: 'Show what I changed' }));
    expect(shows('no peanuts')).toBe(false);
    expect(shows('This recipe was changed from the original.')).toBe(true);
    await share();
    expect(createRecipeShare).toHaveBeenCalledWith('r1', { swaps: false, name: 'Dee' });
  });

  it('stays open and says why when there is no link', async () => {
    vi.mocked(createRecipeShare).mockResolvedValue({ status: 'failed', message: 'offline' });
    const { onClose, onSend } = await open();
    await share();
    expect(JSON.stringify(screen.toJSON())).toContain('Couldn’t share');
    expect(onClose).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('opens nothing when it was closed while the link was being made', async () => {
    let made = (_: Awaited<ReturnType<typeof createRecipeShare>>) => {};
    vi.mocked(createRecipeShare).mockReturnValue(new Promise((resolve) => (made = resolve)));
    const { onClose, onSend, close } = await open();
    await share();
    await close();
    await act(async () => made({ status: 'ok', token: 't', url, reused: false }));
    await act(async () => sheet.onDismiss());
    expect(onClose).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('gets out of the way when the server has nothing to show', async () => {
    vi.mocked(getShareVersion).mockResolvedValue({ status: 'ok', version: null });
    const { onClose, onNothingToShow } = await open();
    await act(async () => sheet.onDismiss());
    expect(onClose).toHaveBeenCalledOnce();
    expect(onNothingToShow).toHaveBeenCalledOnce();
  });

  it('tries again when it could not load', async () => {
    vi.mocked(getShareVersion).mockResolvedValueOnce({ status: 'failed', message: 'offline' });
    await open();
    await press(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => {});
    expect(shows('no peanuts')).toBe(true);
  });
});
