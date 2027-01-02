/**
 * The "AI image" mark on a picture Pinch drew. React Native Testing Library v14: render is async.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { RecipeImage } from '@/components/RecipeImage';
import { getThemePackColors } from '@shared/constants/themes';
import { forgetMissingCopies } from '@shared/lib/coverSizes';
import { initI18n } from '@/i18n/config';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));

// The kit's tokens read the reading direction, which would pull in the Supabase client.
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false }) }));

// @expo/vector-icons ships untranspiled JSX in .js, which Vitest can't parse; icons aren't under test.
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: ({ name }: { name: string }) => <Text testID={`icon-${name}`} /> };
});

vi.mock('expo-image', async () => {
  const { View } = await import('react-native');
  type Props = { style: unknown; source: { uri: string }; onError: () => void };
  // `onLayout` stands for the photo failing to load.
  const Image = (props: Props) => <View testID="photo" style={props.style as never} accessibilityHint={props.source.uri} onLayout={props.onError} />;
  return { Image };
});

beforeAll(async () => {
  await initI18n();
});

const scaleOf = () => {
  // A photo is decorative (hidden from screen readers), so the query has to look past that.
  const photo = screen.getByTestId('photo', { includeHiddenElements: true });
  const style = StyleSheet.flatten(photo.props.style) as { transform?: Record<string, number>[] };
  return style.transform?.find((entry) => 'scaleX' in entry)?.scaleX;
};

describe('which photo it loads (PIN-258)', () => {
  const PHOTO = 'https://p.supabase.co/storage/v1/object/public/recipe-thumbnails/web/abc.jpg';
  const photo = () => screen.queryByTestId('photo', { includeHiddenElements: true });
  const from = () => photo()?.props.accessibilityHint;
  const fails = () => fireEvent(photo()!, 'layout');
  afterEach(forgetMissingCopies);

  it('a copy its own size, then the photo itself, then the placeholder', async () => {
    await render(<RecipeImage uri={PHOTO} variant="compact" size="card" />);
    expect(from()).toBe(`${PHOTO}.card.jpg`);
    await fails();
    expect(from()).toBe(PHOTO);
    await fails();
    expect(photo()).toBeNull();
    expect(screen.getByTestId('icon-restaurant', { includeHiddenElements: true })).toBeTruthy();
  });

  it('the full photo on top of a page, and without a connection the copy the card left on the phone', async () => {
    await render(<RecipeImage uri={PHOTO} variant="hero" />);
    expect(from()).toBe(PHOTO);
    await fails();
    expect(from()).toBe(`${PHOTO}.card.jpg`);
  });

  it('a row copy in a row, and another site’s photo as it is', async () => {
    const { rerender } = await render(<RecipeImage uri={PHOTO} />);
    expect(from()).toBe(`${PHOTO}.row.jpg`);
    await rerender(<RecipeImage uri="https://example.com/soup.jpg" />);
    expect(from()).toBe('https://example.com/soup.jpg');
  });
});

describe('RecipeImage', () => {
  it('marks a drawn picture, says so to screen readers, and shows it whole', async () => {
    await render(<RecipeImage uri="https://example.com/ai/soup.jpg" aiGenerated />);
    expect(screen.getByTestId('ai-image-mark')).toBeTruthy();
    expect(screen.getByLabelText('AI image')).toBeTruthy();
    expect(scaleOf()).toBe(1);
  });

  it('adds the mark to a label the picture already has', async () => {
    await render(<RecipeImage uri="https://example.com/ai/soup.jpg" aiGenerated accessibilityLabel="Leek soup" />);
    expect(screen.getByLabelText('Leek soup, AI image')).toBeTruthy();
  });

  it('leaves a photo unmarked, decorative and whole', async () => {
    await render(<RecipeImage uri="https://example.com/soup.jpg" />);
    expect(screen.queryByTestId('ai-image-mark', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByLabelText('AI image')).toBeNull();
    expect(scaleOf()).toBe(1);
  });

  it.each([
    // A Short is 9:16 in the middle of a 16:9 cover, so the zoom fills the frame with it.
    ['a tall card', 0.8, 0.8 / (9 / 16)],
    // At least enough for the black above and below an old 4:3 cover.
    ['a very tall frame', 0.5, 4 / 3],
    ['a wide frame', 16 / 9, 2],
  ])('zooms a YouTube cover past its bars in %s', async (_frame, ratio, zoom) => {
    await render(<RecipeImage uri="https://i.ytimg.com/vi/abc/maxresdefault.jpg" ratio={ratio} />);
    expect(scaleOf()).toBeCloseTo(zoom);
  });

  it('shows the cook’s own photo whole', async () => {
    await render(<RecipeImage uri="https://example.com/mine.jpg" whole />);
    expect(scaleOf()).toBe(1);
  });
});
