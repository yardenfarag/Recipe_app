/**
 * Ask Pinch's questions on the phone (PIN-65), with the real English and Hebrew strings.
 * React Native Testing Library v14: render and fireEvent are async, always await them.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AskQuestions } from '@/components/ask/AskQuestions';
import { getThemePackColors } from '@shared/constants/themes';
import { changeAppLanguage, initI18n } from '@/i18n/config';

const rtlState = vi.hoisted(() => ({ rtl: false }));

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: rtlState.rtl ? 'he' : 'en' }) }));
vi.mock('@/hooks/useRtl', () => ({
  useRtl: () => ({
    rtl: rtlState.rtl,
    writingDirection: rtlState.rtl ? 'rtl' : 'ltr',
    textAlign: rtlState.rtl ? 'right' : 'left',
    chevronForward: rtlState.rtl ? 'chevron-back' : 'chevron-forward',
    chevronBack: rtlState.rtl ? 'chevron-forward' : 'chevron-back',
  }),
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

const QUESTIONS = [
  { question: 'Meat or dairy?', options: ['Meat', 'Dairy'] },
  { question: 'Quick or slow?', options: ['Quick', 'Slow'] },
];

describe('AskQuestions', () => {
  beforeAll(async () => {
    await initI18n();
  });

  afterEach(async () => {
    rtlState.rtl = false;
    await changeAppLanguage('en');
    vi.clearAllMocks();
  });

  it('asks one at a time and sends every answer after the last', async () => {
    const onDone = vi.fn();
    await render(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Dairy'));
    expect(screen.getByText('Quick or slow?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Quick'));
    expect(onDone).toHaveBeenCalledWith([
      { question: 'Meat or dairy?', answer: 'Dairy', other: false },
      { question: 'Quick or slow?', answer: 'Quick', other: false },
    ], false);
  });

  it('skips one, goes back, and takes its own words under Other', async () => {
    const onDone = vi.fn();
    await render(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    await fireEvent.press(screen.getByText('Skip'));
    await fireEvent.press(screen.getByText('Back'));
    await fireEvent.press(screen.getByLabelText('Other…'));
    await fireEvent.changeText(screen.getByLabelText('Type your own answer'), 'Fish');
    await fireEvent(screen.getByLabelText('Type your own answer'), 'submitEditing');
    await fireEvent.press(screen.getByLabelText('Slow'));
    expect(onDone).toHaveBeenCalledWith([
      { question: 'Meat or dairy?', answer: 'Fish', other: true },
      { question: 'Quick or slow?', answer: 'Slow', other: false },
    ], false);
  });

  it('Surprise me keeps the answers given before it', async () => {
    const onDone = vi.fn();
    await render(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    await fireEvent.press(screen.getByLabelText('Dairy'));
    await fireEvent.press(screen.getByText('Surprise me'));
    expect(onDone).toHaveBeenCalledWith([{ question: 'Meat or dairy?', answer: 'Dairy', other: false }], true);
  });

  it('in Hebrew, Surprise me ends the questions', async () => {
    rtlState.rtl = true;
    await changeAppLanguage('he');
    const onDone = vi.fn();
    await render(<AskQuestions questions={[{ question: 'בשרי או חלבי?', options: ['בשרי', 'חלבי'] }]} skipLabel="תפתיעו אותי" onDone={onDone} />);
    expect(screen.getByText('שאלה 1 מתוך 1')).toBeTruthy();
    await fireEvent.press(screen.getByText('תפתיעו אותי'));
    expect(onDone).toHaveBeenCalledWith([], true);
  });
});
