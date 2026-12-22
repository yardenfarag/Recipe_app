/**
 * Where an ask stopped, on the phone (PIN-246), with the real English and Hebrew strings.
 * React Native Testing Library v14: render is async, always await it.
 */
import { render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AskedRecipeNote } from '@/components/ask/AskedRecipeNote';
import { AskFlow } from '@/components/ask/AskFlow';
import { getThemePackColors } from '@shared/constants/themes';
import type { AskStop } from '@shared/lib/askPinch';
import { changeAppLanguage, initI18n } from '@/i18n/config';

vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn(), WebBrowserPresentationStyle: { AUTOMATIC: 'automatic' } }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useRtl', () => ({
  useRtl: () => ({ rtl: false, writingDirection: 'ltr', textAlign: 'left', chevronForward: 'chevron-forward', chevronBack: 'chevron-back' }),
}));
// @expo/vector-icons ships untranspiled JSX in .js, which Vitest can't parse; icons aren't under test.
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: ({ name }: { name: string }) => <Text testID={`icon-${name}`} /> };
});
vi.mock('react-native-safe-area-context', async () => {
  const { View } = await import('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

type Flow = ComponentProps<typeof AskFlow>['flow'];

const stopped = (stop: AskStop) => ({ state: { phase: 'stopped', stop }, retry: vi.fn() }) as unknown as Flow;

describe('AskFlow, stopped', () => {
  beforeAll(async () => {
    await initI18n();
  });

  afterEach(async () => {
    await changeAppLanguage('en');
  });

  it("names what couldn't be left out, says it was free, and offers no Try again", async () => {
    await render(<AskFlow flow={stopped({ kind: 'cantLeaveOut', problem: 'asked_without', ingredients: ['peanuts', 'peanut oil'] })} />);
    expect(screen.getByText("I couldn't make this without peanuts, peanut oil. Want to try a different dish?")).toBeTruthy();
    expect(screen.getByText('No credit was used.')).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('says why for a baby and for a pet, in Hebrew too', async () => {
    await changeAppLanguage('he');
    await render(<AskFlow flow={stopped({ kind: 'cantLeaveOut', problem: 'baby_food', ingredients: ['דבש'] })} />);
    expect(screen.getByText('לא הצלחנו להכין את זה לתינוק מתחת לגיל שנה בלי דבש. רוצים לנסות מנה אחרת?')).toBeTruthy();
    await changeAppLanguage('en');
    await render(<AskFlow flow={stopped({ kind: 'cantLeaveOut', problem: 'pet_food', ingredients: ['onion'] })} />);
    expect(screen.getByText("I couldn't make this treat safe without onion. Want to try a different one?")).toBeTruthy();
  });

  it('keeps Try again for a failure that may pass the next time', async () => {
    await render(<AskFlow flow={stopped({ kind: 'failed' })} />);
    expect(screen.getByText('Try again')).toBeTruthy();
  });
});

describe('AskedRecipeNote', () => {
  it('with sources, says to check the labels: the ask may have named an allergy no banner knows of', async () => {
    await render(<AskedRecipeNote sources={[{ site: 'example.co.il', url: 'https://example.co.il/pad-thai' }]} />);
    expect(screen.getByText('Pinch can miss ingredients. Always check the ingredients and product labels yourself.')).toBeTruthy();
  });
});
