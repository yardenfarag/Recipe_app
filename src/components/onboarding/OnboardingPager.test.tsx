/**
 * The way through the first-run questions, with the real English strings: the "fit" step is there for everyone, back
 * and forward. The steps' own controls aren't under test.
 * React Native Testing Library v14: render is async, always await it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { OnboardingPager } from '@/components/onboarding/OnboardingPager';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from '@shared/lib/kitchenProfile';

const state = vi.hoisted(() => ({ profile: null as unknown, persist: vi.fn(), announce: vi.fn(), step: '5' }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => state.step, setItem: async () => {} },
}));
vi.mock('@/hooks/useKitchenProfile', () => ({ useKitchenProfile: () => ({ profile: state.profile, persist: state.persist }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/lib/a11y', () => ({ announce: state.announce }));
vi.mock('@/lib/analytics', () => ({ captureHeardAbout: vi.fn(), HEARD_ABOUT_SOURCES: ['friend'] }));
vi.mock('@/lib/rtlLayout', () => ({ promptRtlReloadIfLayoutMismatch: vi.fn() }));
vi.mock('@/components/AvoidListEditor', () => ({ AvoidListEditor: () => null }));
vi.mock('@/components/LanguagePicker', () => ({ LanguagePicker: () => null }));
vi.mock('@/components/MeasurementToggle', () => ({ MeasurementToggle: () => null }));
vi.mock('@/components/UnitSystemToggle', () => ({ UnitSystemToggle: () => null }));
vi.mock('@/components/ThemePackPicker', () => ({ ThemePackPicker: () => null }));
vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/components/onboarding/OnboardingVision', () => ({ OnboardingVision: () => null }));
vi.mock('@/components/onboarding/FitStep', () => ({ FitStep: () => null }));
vi.mock('expo-image', async () => {
  const { View } = await import('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native');
  return { LinearGradient: (props: object) => <View {...props} /> };
});
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: () => <Text /> };
});

const open = async (profile: KitchenProfile, step = '5') => {
  state.profile = profile;
  state.step = step;
  await render(<OnboardingPager onAccount={vi.fn()} onSignIn={vi.fn()} />);
};

describe('OnboardingPager', () => {
  beforeAll(() => {
    initI18n('en');
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the sample to a cook who eats everything, with a heading that asks nothing, and goes back the same way', async () => {
    await open(EMPTY_KITCHEN_PROFILE);
    await fireEvent.press(await screen.findByText('No allergies or dislikes'));
    expect(screen.getByText('See a recipe become yours')).toBeTruthy();
    expect(state.announce).toHaveBeenLastCalledWith('Step 6 of 7. See a recipe become yours');

    await fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('How did you hear about Pinch?')).toBeTruthy();
    expect(state.announce).toHaveBeenLastCalledWith('Step 7 of 7. How did you hear about Pinch?');

    await fireEvent.press(screen.getByLabelText('Back'));
    expect(screen.getByText('See a recipe become yours')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Back'));
    expect(screen.getByText('Any allergies, or foods you don’t like?')).toBeTruthy();
  });

  it('offers a few things they always change on the avoid step', async () => {
    await open(EMPTY_KITCHEN_PROFILE);
    await fireEvent.press(await screen.findByText('Less salt'));
    expect(state.persist).toHaveBeenCalledWith(expect.objectContaining({ tweaks: [{ kind: 'less', food: 'salt' }] }));
  });

  it('takes a pet as something picked on the avoid step, with none chosen in advance', async () => {
    await open(EMPTY_KITCHEN_PROFILE);
    expect(await screen.findByText('Any pets?')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Dog' }).props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(screen.getByText('Cat'));
    expect(state.persist).toHaveBeenCalledWith(expect.objectContaining({ pets: ['cat'] }));
  });

  it('does not ask a cook who only has a pet whether to fit every recipe', async () => {
    await open({ ...EMPTY_KITCHEN_PROFILE, pets: ['dog'] });
    expect(await screen.findByRole('checkbox', { name: 'Dog', checked: true })).toBeTruthy();
    expect(screen.queryByText('No allergies or dislikes')).toBeNull();
    await fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('See a recipe become yours')).toBeTruthy();
    expect(screen.queryByText('Make every recipe yours?')).toBeNull();
  });

  it('asks a cook with a diet', async () => {
    await open({ ...EMPTY_KITCHEN_PROFILE, diets: ['vegan'] });
    await fireEvent.press(await screen.findByText('No allergies or dislikes'));
    expect(screen.getByText('Make every recipe yours?')).toBeTruthy();
    expect(state.announce).toHaveBeenLastCalledWith('Step 6 of 7. Make every recipe yours?');
  });
});
