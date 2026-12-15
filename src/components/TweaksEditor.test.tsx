/**
 * "What you always change" in onboarding and Settings, with the real Hebrew strings: one saved in English shows in the
 * app's language. React Native Testing Library v14: render is async, always await it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { TweaksEditor } from '@/components/TweaksEditor';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { EMPTY_KITCHEN_PROFILE } from '@shared/lib/kitchenProfile';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'he' }) }));
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: () => <Text /> };
});

describe('TweaksEditor', () => {
  beforeAll(() => {
    initI18n('he');
  });

  const profile = { ...EMPTY_KITCHEN_PROFILE, tweaks: [{ kind: 'less' as const, food: 'garlic' }, { kind: 'more' as const, food: 'lemon' }] };

  it('shows a saved one as its chip, switches it, and lists what was learned', async () => {
    const onChange = vi.fn();
    await render(<TweaksEditor profile={profile} onChange={onChange} title="t" hint="h" trackPrefix="settings.kitchen" />);
    expect(screen.getByRole('button', { name: 'פחות שום' }).props.accessibilityState).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByRole('button', { name: 'יותר שום' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...profile, tweaks: [{ kind: 'more', food: 'lemon' }, { kind: 'more', food: 'שום' }] });

    await fireEvent.press(screen.getByLabelText('לשכוח את ״יותר lemon״'));
    expect(onChange).toHaveBeenLastCalledWith({ ...profile, tweaks: [{ kind: 'less', food: 'garlic' }] });
  });
});
