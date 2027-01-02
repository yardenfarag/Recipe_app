/** The chips over the Library and the Hub say when the list is filtered (PIN-262). React Native Testing Library v14: render is async. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { HubChips, LibraryChips } from '@/components/HomeToolbar';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('@/components/text-input', () => ({ TextInput: () => null }));
// @expo/vector-icons ships untranspiled JSX in .js, which Vitest can't parse; icons aren't under test.
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));

beforeAll(async () => {
  await initI18n();
});

const lit = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.selected;
const clear = () => screen.queryByRole('button', { name: 'Clear filters' });

describe('LibraryChips', () => {
  const chips = (narrowed: boolean) => {
    const calls = { onClearFilters: vi.fn(), onShowAll: vi.fn() };
    return render(
      <LibraryChips
        favoritesOnly={false}
        narrowed={narrowed}
        {...calls}
        onShowFavorites={vi.fn()}
        collections={[]}
        selectedCollectionId={null}
        onSelectCollection={vi.fn()}
        onManageCollection={vi.fn()}
        onCreateCollection={vi.fn()}
      />,
    ).then(() => calls);
  };

  it('with filters on, All isn’t lit and both All and Clear filters clear them', async () => {
    const { onClearFilters, onShowAll } = await chips(true);
    expect(lit('All')).toBe(false);
    await fireEvent.press(clear()!);
    expect(onClearFilters).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'All' }));
    expect(onShowAll).toHaveBeenCalledTimes(1);
    expect(onClearFilters).toHaveBeenCalledTimes(2);
  });

  it('without filters, All is lit and a tap clears nothing', async () => {
    const { onClearFilters } = await chips(false);
    expect(lit('All')).toBe(true);
    expect(clear()).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'All' }));
    expect(onClearFilters).not.toHaveBeenCalled();
  });
});

describe('HubChips', () => {
  it.each([
    ['a tag or a source', { narrowed: true, quick: [] }, true],
    ['two quick filters', { narrowed: false, quick: ['under30', 'veggie'] as const }, true],
    ['one that has its own chip', { narrowed: false, quick: ['under30'] as const }, false],
  ])('%s', async (_name, { narrowed, quick }, offered) => {
    await render(<HubChips sort="popular" quick={[...quick]} narrowed={narrowed} onClearFilters={vi.fn()} onPick={vi.fn()} />);
    expect(clear() !== null).toBe(offered);
  });
});
