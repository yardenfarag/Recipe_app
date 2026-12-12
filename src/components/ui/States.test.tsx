/** The empty and failed tiles of the phone kit (PIN-197). */
import { fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { Button } from './Button';
import { EmptyState, ErrorState } from './States';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {}, scheme: 'light', packId: 'mist' }) }));
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false, textAlign: 'left', writingDirection: 'ltr' }) }));
vi.mock('@/hooks/useTypography', () => ({
  useTypography: () => ({ font: () => ({}), variant: () => ({}), tracking: () => 0, rtl: false, caps: true }),
}));
vi.mock('@/lib/interactionLog', () => ({ logTap: vi.fn() }));
vi.mock('@/lib/a11y', () => ({ announce: vi.fn(), CHROME_MAX_FONT_SCALE: 1.3 }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

describe('EmptyState', () => {
  it('shows what the place is for, its button and the second option', async () => {
    const onPress = vi.fn();
    const view = await render(
      <EmptyState
        icon="basket-outline"
        title="List is empty"
        body="Add what you need."
        action={
          <Button trackId="x" onPress={onPress}>
            Add from recipes
          </Button>
        }
        second={
          <Button variant="link" trackId="y">
            From the plan
          </Button>
        }
      />,
    );
    expect(view.getByText('Add what you need.')).toBeTruthy();
    expect(view.getByText('From the plan')).toBeTruthy();
    await fireEvent.press(view.getByText('Add from recipes'));
    expect(onPress).toHaveBeenCalledOnce();
  });
});

describe('ErrorState', () => {
  it('always offers to try again', async () => {
    const onRetry = vi.fn();
    const view = await render(<ErrorState trackId="x" onRetry={onRetry} />);
    expect(view.getByText('web.errorTitle')).toBeTruthy();
    await fireEvent.press(view.getByText('common.tryAgainAction'));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
