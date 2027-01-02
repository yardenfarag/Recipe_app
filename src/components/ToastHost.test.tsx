/**
 * Where a toast sits: above the recipe page's fixed bar, never over its buttons (PIN-259).
 * React Native Testing Library v14: render is async, always await it.
 */
import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastHost } from '@/components/ToastHost';
import { setToastClearance } from '@/lib/toastClearance';
import { hideToast, showToast } from '@shared/lib/toast';

vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {}, scheme: 'light', packId: 'mist' }) }));
vi.mock('@/components/ui/Text', () => ({ Text: () => null }));
vi.mock('@/components/ui/Pressable', () => ({ Pressable: () => null }));
vi.mock('@/components/ui/tokens', () => ({ MIN_TOUCH: 44, Radii: {} }));
vi.mock('@/lib/a11y', () => ({ announce: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptics: { error: vi.fn() } }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));

const bottom = () => StyleSheet.flatten(screen.root!.props.style).bottom;

describe('ToastHost', () => {
  afterEach(async () => {
    await act(async () => {
      hideToast();
      setToastClearance(0);
    });
  });

  it('moves above a fixed bar, and back down when that screen is left', async () => {
    await render(<ToastHost />);
    await act(async () => showToast('Could not save', 'error'));
    expect(bottom()).toBe(66);
    await act(async () => setToastClearance(114));
    expect(bottom()).toBe(114);
    await act(async () => setToastClearance(0));
    expect(bottom()).toBe(66);
  });
});
