/**
 * The recipe card's words over a photo, and the shade it fades into (src/lib/photoShade.ts). React Native Testing
 * Library v14: render is async.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { RecipeCard, SCRIM_UNDER_MARK, SHADE_UNDER_WORDS } from '@/components/RecipeCard';
import { initI18n } from '@/i18n/config';
import { shadeFromThumbhash } from '@/lib/photoShade';
import { getThemePackColors, ThemePacks } from '@shared/constants/themes';
import type { Recipe } from '@shared/types/recipe';

const native = vi.hoisted(() => ({ loadAsync: vi.fn(), generateThumbhashAsync: vi.fn(), release: vi.fn() }));

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
// @expo/vector-icons ships untranspiled JSX in .js, which Vitest can't parse; icons aren't under test.
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('react-native-reanimated', async () => {
  const { View } = await import('react-native');
  return {
    default: { View },
    Easing: { out: () => undefined, cubic: undefined },
    FadeInDown: { delay: () => ({ springify: () => undefined }) },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    withTiming: (value: number) => value,
  };
});
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native');
  return { LinearGradient: ({ colors }: { colors: string[] }) => <View testID="fade" accessibilityHint={colors.join(' ')} /> };
});
vi.mock('expo-image', async () => {
  const { View } = await import('react-native');
  const Image = ({ onLoad, onError }: { onLoad?: () => void; onError?: () => void }) => <View testID="photo" onLayout={onLoad} onTouchEnd={onError} />;
  return { Image: Object.assign(Image, { loadAsync: native.loadAsync, generateThumbhashAsync: native.generateThumbhashAsync }) };
});

beforeAll(async () => {
  await initI18n();
});

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How words read on a colour laid at `alpha` over a white photo, the worst one for pale words. */
function onWhitePhoto(words: string, over: string, alpha: number) {
  const under = channels(over).map((v) => v * alpha + 255 * (1 - alpha));
  return (luminance(channels(words)) + 0.05) / (luminance(under) + 0.05);
}

/** A ThumbHash of one flat colour (https://evanw.github.io/thumbhash/). */
function thumbhashOf(r: number, g: number, b: number) {
  const six = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 63);
  const header = six((r + g + b) / 3) | (six(0.5 + ((r + g) / 2 - b) / 2) << 6) | (six(0.5 + (r - g) / 2) << 12);
  return btoa(String.fromCharCode(header & 255, (header >> 8) & 255, header >> 16, 0, 0, 0));
}

const RED = thumbhashOf(0.8, 0.2, 0.15);
const HASHES = [RED, thumbhashOf(1, 1, 0), thumbhashOf(0, 1, 0), thumbhashOf(0, 1, 1), thumbhashOf(0, 0, 1), thumbhashOf(1, 1, 1), thumbhashOf(0, 0, 0)];
const shades = HASHES.map((hash) => shadeFromThumbhash(hash)!);

describe('the shade of a photo', () => {
  it('keeps the photo’s hue, dark', () => {
    const [r, g, b] = channels(shades[0]);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    for (const shade of shades) expect(Math.max(...channels(shade))).toBeLessThan(55);
  });

  it('is a plain dark grey for a photo with no colour, and nothing for a broken hash', () => {
    const [r, g, b] = channels(shadeFromThumbhash(thumbhashOf(1, 1, 1))!);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(3);
    expect(shadeFromThumbhash('')).toBeNull();
    expect(shadeFromThumbhash('?!?!')).toBeNull();
  });
});

describe('words on the card', () => {
  it.each(Object.values(ThemePacks).map((pack) => [pack.id, pack.dark] as const))('%s reads at AA on any photo', (_id, dark) => {
    for (const shade of [...shades, dark.background]) {
      expect(onWhitePhoto(dark.text, shade, SHADE_UNDER_WORDS)).toBeGreaterThanOrEqual(4.5);
      expect(onWhitePhoto(dark.textSecondary, shade, 1)).toBeGreaterThanOrEqual(4.5);
    }
    expect(onWhitePhoto(dark.text, dark.background, SCRIM_UNDER_MARK)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the fade', () => {
  const recipeWith = (image_url: string) => ({ id: 'r1', title: 'Soup', image_url, ingredients: [], instructions: [] }) as unknown as Recipe;
  const colours = () => screen.getAllByTestId('fade', { includeHiddenElements: true }).map((fade) => fade.props.accessibilityHint).join(' ');
  const photoLoads = () => fireEvent(screen.getByTestId('photo', { includeHiddenElements: true }), 'layout');

  beforeEach(() => {
    vi.clearAllMocks();
    native.loadAsync.mockResolvedValue({ release: native.release });
    native.generateThumbhashAsync.mockResolvedValue(RED);
  });

  it('takes the photo’s shade once it has loaded, and works it out only once', async () => {
    const recipe = recipeWith('https://example.com/a.jpg?token=1');
    const view = await render(<RecipeCard recipe={recipe} variant="card" onPress={vi.fn()} />);
    expect(colours()).not.toContain(shades[0]);
    expect(native.loadAsync).not.toHaveBeenCalled();
    await photoLoads();
    await waitFor(() => expect(colours()).toContain(shades[0]));
    expect(native.release).toHaveBeenCalledTimes(1);
    await view.unmount();

    await render(<RecipeCard recipe={recipeWith('https://example.com/a.jpg?token=2')} variant="card" onPress={vi.fn()} />);
    expect(colours()).toContain(shades[0]);
    expect(native.loadAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps the theme’s dark colour when the photo can’t be read', async () => {
    native.generateThumbhashAsync.mockRejectedValue(new Error('no'));
    await render(<RecipeCard recipe={recipeWith('https://example.com/b.jpg')} variant="card" onPress={vi.fn()} />);
    await photoLoads();
    await waitFor(() => expect(native.release).toHaveBeenCalled());
    expect(colours()).toContain(ThemePacks.mist.dark.background);
  });
});

describe('a card without a photo (PIN-262)', () => {
  const soup = { id: 'r3', title: 'Soup', estimated_time_minutes: 20, ingredients: [], instructions: [] } as unknown as Recipe;
  const light = ThemePacks.mist.light;
  const colourOf = (text: string) => StyleSheet.flatten(screen.getByText(text, { includeHiddenElements: true }).props.style).color;
  const fades = () => screen.getAllByTestId('fade', { includeHiddenElements: true }).map((fade) => fade.props.accessibilityHint).join(' ');

  it('is in the theme’s own colours', async () => {
    await render(<RecipeCard recipe={soup} variant="card" onPress={vi.fn()} />);
    expect(colourOf('Soup')).toBe(light.text);
    expect(colourOf('20 min')).toBe(light.textSecondary);
    expect(fades()).toContain(light.primarySoft);
  });

  it('is what a photo that can’t be loaded ends up as', async () => {
    await render(<RecipeCard recipe={{ ...soup, image_url: 'https://example.com/gone.jpg' }} variant="card" onPress={vi.fn()} />);
    expect(colourOf('Soup')).toBe(ThemePacks.mist.dark.text);
    await fireEvent(screen.getByTestId('photo', { includeHiddenElements: true }), 'touchEnd');
    expect(colourOf('Soup')).toBe(light.text);
    expect(fades()).toContain(light.primarySoft);
    expect(screen.queryByTestId('photo', { includeHiddenElements: true })).toBeNull();
  });
});

describe('a treat for a pet (PIN-243)', () => {
  const treat = { id: 'r2', title: 'Biscuits', treat_for: ['dog', 'cat'], own_version: true, ingredients: [], instructions: [] } as unknown as Recipe;

  it.each(['card', 'row'] as const)('says for which on the %s, in place of "Your version", and reads it out', async (variant) => {
    await render(<RecipeCard recipe={treat} variant={variant} onPress={vi.fn()} />);
    expect(screen.getByText('For dogs and cats', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Your version', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByLabelText(/^Biscuits, For dogs and cats/)).toBeTruthy();
  });

  it('says nothing about pets on food for people', async () => {
    await render(<RecipeCard recipe={{ ...treat, treat_for: null }} onPress={vi.fn()} />);
    expect(screen.queryByText(/For (dogs|cats)/)).toBeNull();
  });
});
