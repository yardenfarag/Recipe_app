/**
 * The recipe shown while an import's last checks run: its ingredients keep to the room the tile has left.
 * React Native Testing Library v14: render is async, always await it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SnapExtractingView } from '@/components/SnapExtractingView';

vi.mock('react-native-reanimated', async () => {
  const { View } = await import('react-native');
  const entering: Record<string, () => unknown> = {};
  for (const step of ['duration', 'delay']) entering[step] = () => entering;
  return { default: { View }, FadeIn: entering, useReducedMotion: () => false };
});
vi.mock('@/components/TimedWait', () => ({ TimedWait: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {}, scheme: 'light', packId: 'mist' }) }));
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false, textAlign: 'left', writingDirection: 'ltr' }) }));
vi.mock('@/hooks/useTypography', () => ({
  useTypography: () => ({ font: () => ({}), variant: () => ({}), tracking: () => 0, rtl: false, caps: true }),
}));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));

const INGREDIENTS = ['chicken thighs', 'basmati rice', 'lemon', 'garlic', 'chicken stock', 'olive oil'];
/** Two to a row; a row is 34 high and 8 from the next. */
const ROW = 34;
const GAP = 8;

/** The wrapper around an ingredient: the one that is laid out, and hidden when it would be cut through. */
const chip = (name: string) => screen.getByText(name, { includeHiddenElements: true }).parent!.parent!;
const opacity = (name: string) => (chip(name).props.style as { opacity: number }).opacity;

/** Lays the ingredients out two to a row, in a list this tall. */
const layOut = (height: number) =>
  act(async () => {
    fireEvent(screen.getByTestId('draft-ingredients'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height } } });
    INGREDIENTS.forEach((name, index) => {
      const y = Math.floor(index / 2) * (ROW + GAP);
      fireEvent(chip(name), 'layout', { nativeEvent: { layout: { x: 0, y, width: 140, height: ROW } } });
    });
  });

const open = () =>
  render(
    <SnapExtractingView
      intent="extract"
      url="https://www.tiktok.com/@cook/video/7312345678901234567"
      progress={{ stage: 'finishing', draft: { title: 'Lemon chicken and rice', ingredients: INGREDIENTS } }}
    />,
  );

describe('SnapExtractingView, the recipe before it opens', () => {
  it('shows every ingredient when there is room for all the rows', async () => {
    await open();
    await layOut(3 * ROW + 2 * GAP);
    expect(screen.getByText('Lemon chicken and rice')).toBeTruthy();
    expect(INGREDIENTS.map(opacity)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('hides the ingredients of a row that would be cut through, and of the rows after it', async () => {
    await open();
    // Room for one row and half of the next.
    await layOut(ROW + GAP + ROW / 2);
    expect(INGREDIENTS.map(opacity)).toEqual([1, 1, 0, 0, 0, 0]);
  });

  it('shows no more than twelve', async () => {
    const many = Array.from({ length: 20 }, (_, index) => `ingredient ${index + 1}`);
    await render(<SnapExtractingView intent="extract" url={null} progress={{ stage: 'finishing', draft: { title: 'Stew', ingredients: many } }} />);
    expect(screen.getByText('ingredient 12')).toBeTruthy();
    expect(screen.queryByText('ingredient 13')).toBeNull();
  });
});
