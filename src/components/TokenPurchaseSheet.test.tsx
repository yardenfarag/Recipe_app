/**
 * The credits sheet: out of credits it says so, when the free ones come back, and what can be bought; from Settings it is
 * only the shop. React Native Testing Library v14: render is async, always await it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { TokenPurchaseSheet } from '@/components/TokenPurchaseSheet';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { formatResetDate, nextFreeReset } from '@shared/lib/freeCreditsReset';

const h = vi.hoisted(() => ({ buy: vi.fn(), pack: { id: 'pinch_credits_10', credits: 10, price: '$1.99' } }));
vi.mock('@/lib/purchases', () => ({
  BEST_VALUE_PACK_ID: 'pinch_credits_100',
  loadCreditPacks: async () => [h.pack],
  packIsPurchasable: () => true,
  purchaseCreditPack: h.buy,
  purchasesEnabled: () => true,
}));
vi.mock('@/lib/analytics', () => ({ capturePaywallViewed: vi.fn() }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ refresh: vi.fn() }) }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/components/SheetModal', async () => {
  const { Text } = await import('react-native');
  return {
    SheetModal: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <>
        <Text>{title}</Text>
        {children}
      </>
    ),
  };
});
vi.mock('@/components/ui/tokens', async (original) => ({
  ...(await original<typeof import('@/components/ui/tokens')>()),
  KitIcon: () => null,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

async function open(outOfCredits: boolean) {
  await render(<TokenPurchaseSheet visible onClose={() => {}} outOfCredits={outOfCredits} />);
  await act(async () => {});
}

describe('TokenPurchaseSheet', () => {
  beforeAll(() => {
    initI18n('en');
  });
  beforeEach(() => {
    h.buy.mockReset().mockResolvedValue('cancelled');
  });

  it('out of credits: says so, when the free ones come back, and sells a pack right there', async () => {
    await open(true);
    expect(screen.getByText('You’re out of credits')).toBeTruthy();
    const date = formatResetDate(nextFreeReset(), 'en');
    expect(screen.getByText(`Buy a pack to keep going, or wait for your 10 free credits on ${date}.`)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /10 recipe credits/ }));
    expect(h.buy).toHaveBeenCalledWith(h.pack);
  });

  it('from Settings it is only the shop', async () => {
    await open(false);
    expect(screen.getByText('Buy recipe credits')).toBeTruthy();
    expect(screen.queryByText('You’re out of credits')).toBeNull();
  });
});
