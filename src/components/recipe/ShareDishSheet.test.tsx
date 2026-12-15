/**
 * Sending a picture of what they cooked (PIN-219), with the real English strings. The drawing itself runs in a WebView,
 * so here it only answers. React Native Testing Library v14: render is async, always await it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ShareDishSheet } from '@/components/recipe/ShareDishSheet';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';

const h = vi.hoisted(() => ({
  maker: null as null | { spec: Record<string, unknown>; fileName: string; onDone: (picture: unknown) => void },
  started: vi.fn(),
  shared: vi.fn(),
  shareFile: vi.fn(),
  createShare: vi.fn(),
  shareRecipe: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('expo-sharing', () => ({ shareAsync: h.shareFile }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/PictureMaker', () => ({
  PictureMaker: (props: NonNullable<typeof h.maker>) => {
    h.maker = props;
    return null;
  },
}));
vi.mock('@/lib/analytics', () => ({ captureRecipeShareStarted: h.started, captureRecipeShared: h.shared }));
vi.mock('@/lib/shareRecipe', () => ({ shareRecipe: h.shareRecipe }));
vi.mock('@shared/lib/supabase/recipeShare', () => ({ createRecipeShare: h.createShare }));
vi.mock('@shared/lib/toast', () => ({ showToast: h.toast }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/components/SheetModal', () => ({
  SheetModal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
vi.mock('@/components/ui/Skeleton', () => ({ Skeleton: () => null, SkeletonGroup: () => null }));
vi.mock('@/components/ui/tokens', async (original) => ({
  ...(await original<typeof import('@/components/ui/tokens')>()),
  KitIcon: () => null,
}));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

const file = { uri: 'file:///cache/lemon-pasta.jpg', width: 1080, height: 1920 };
const open = async (visible = true) => {
  await render(<ShareDishSheet visible={visible} onClose={vi.fn()} recipeId="r1" dish="Lemon Pasta" photo="https://x/mine.jpg" />);
  await act(async () => {});
};
const drawn = (picture: unknown = file) => act(async () => h.maker!.onDone(picture));
const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));

beforeAll(() => {
  initI18n('en');
});
beforeEach(() => {
  h.maker = null;
  for (const mock of Object.values(h)) if (typeof mock === 'function') mock.mockReset();
  h.createShare.mockResolvedValue({ status: 'ok', url: 'https://pinch-app.io/s/t' });
  h.shareRecipe.mockResolvedValue('shared');
});

describe('ShareDishSheet', () => {
  it('makes nothing until it is opened', async () => {
    await open(false);
    expect(h.maker).toBeNull();
    expect(h.started).not.toHaveBeenCalled();
  });

  it('sends the picture as a file, once it is drawn', async () => {
    await open();
    expect(h.started).toHaveBeenCalledWith('photo');
    expect(h.maker).toMatchObject({ spec: { dish: 'Lemon Pasta', photo: 'https://x/mine.jpg' }, fileName: expect.stringMatching(/\.jpg$/) });
    await press('Send the picture');
    expect(h.shareFile).not.toHaveBeenCalled();

    await drawn();
    await press('Send the picture');
    expect(h.shareFile).toHaveBeenCalledWith(file.uri, expect.objectContaining({ mimeType: 'image/jpeg' }));
    expect(h.shared).toHaveBeenCalledWith({ kind: 'photo', outcome: 'shared' });
  });

  it('can be tried again when the picture could not be made, and the link works meanwhile', async () => {
    await open();
    await drawn(null);
    expect(screen.queryByRole('button', { name: 'Send the picture' })).toBeNull();
    await press('Send the recipe link');
    expect(h.createShare).toHaveBeenCalledWith('r1');
    expect(h.shareRecipe).toHaveBeenCalledWith({ title: 'Lemon Pasta', url: 'https://pinch-app.io/s/t' });
    expect(h.shared).toHaveBeenCalledWith({ kind: 'link', outcome: 'shared' });

    await press('Try again');
    await drawn();
    expect(screen.getByRole('button', { name: 'Send the picture' })).toBeTruthy();
  });

  it('says so when there is no link, and does not count a share sheet that was put away', async () => {
    await open();
    h.shareRecipe.mockResolvedValue('dismissed');
    await press('Send the recipe link');
    expect(h.shared).not.toHaveBeenCalled();
    h.createShare.mockResolvedValue({ status: 'failed', message: 'no' });
    await press('Send the recipe link');
    expect(h.toast).toHaveBeenCalledWith(expect.any(String), 'error');
  });
});
