/**
 * The Snap wait when the recipe is translated on it too (PIN-252): a fourth step with its two languages, and the
 * translation's own countdown. React Native Testing Library v14: render is async, always await it.
 */
import { render, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { importSteps, type ImportStage } from '@shared/lib/snapProgress';

import { TimedWait } from '@/components/TimedWait';

vi.mock('react-i18next', async () => {
  const { default: en } = await import('@shared/i18n/locales/en');
  const find = (key: string) => key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], en);
  const t = (key: string, options?: { count?: number; defaultValue?: string }) => {
    const text = find(key) ?? find(`${key}_other`) ?? options?.defaultValue ?? key;
    return String(text).replace('{{count}}', String(options?.count ?? ''));
  };
  return { useTranslation: () => ({ t }) };
});
vi.mock('react-native-reanimated', async () => {
  const { View } = await import('react-native');
  const entering: Record<string, () => unknown> = {};
  for (const step of ['duration', 'delay', 'springify', 'damping']) entering[step] = () => entering;
  const easing = () => easing;
  return {
    default: { View, createAnimatedComponent: (component: unknown) => component },
    Easing: { out: easing, inOut: easing, exp: easing, quad: easing, sin: easing, poly: easing },
    FadeIn: entering,
    FadeInDown: entering,
    FadeOut: entering,
    interpolate: () => 1,
    useAnimatedProps: () => ({}),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    withDelay: (_delay: number, value: number) => value,
    withRepeat: (value: number) => value,
    withSequence: (...values: number[]) => values[values.length - 1],
    withTiming: (value: number) => value,
  };
});
vi.mock('react-native-svg', async () => {
  const { View } = await import('react-native');
  const nothing = () => null;
  return { default: View, Circle: nothing, Path: nothing };
});
vi.mock('@/components/CookieMark', () => ({ CookieMark: () => null }));
// The kit's tiles import expo-image and expo-linear-gradient, which need native modules.
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {}, scheme: 'light', packId: 'mist' }) }));
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false, textAlign: 'left', writingDirection: 'ltr' }) }));
vi.mock('@/hooks/useTypography', () => ({
  useTypography: () => ({ font: () => ({}), variant: () => ({}), tracking: () => 0, rtl: false, caps: true }),
}));
vi.mock('@/lib/a11y', () => ({ announce: vi.fn() }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));

const translation = { from: 'en', to: 'he' };
const wait = (stage: ImportStage, translates: boolean) => (
  <TimedWait
    kind="web"
    lines={[]}
    steps={{
      stage,
      list: importSteps(stage, 'https://example.com/soup', false, false, translates),
      translation: translates ? translation : undefined,
    }}
  />
);

describe('TimedWait, an import that is translated on the same wait', () => {
  it('has three steps and a few seconds left in the finishing touches when nothing is translated', async () => {
    await render(wait('finishing', false));
    expect(screen.queryByText('Translating the recipe')).toBeNull();
    expect(screen.queryByTestId('snap-translation')).toBeNull();
    expect(screen.getByText('A few seconds left')).toBeTruthy();
  });

  it('adds the translating step with its two languages, and counts down for the translation', async () => {
    await render(wait('finishing', true));
    expect(screen.getByText('Translating the recipe')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByText('Hebrew')).toBeTruthy();
    expect(screen.getByText('About 15 seconds left')).toBeTruthy();
    // The screen reader hears the step under way.
    expect(screen.getByRole('progressbar').props.accessibilityLabel).toBe('Adding the finishing touches');
  });

  it('says it is translating once that is all that is left', async () => {
    await render(wait('translating', true));
    expect(screen.getByRole('progressbar').props.accessibilityLabel).toBe('Translating the recipe');
  });
});
