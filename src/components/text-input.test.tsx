import { render, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { TextInput } from './text-input';

vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {} }) }));
vi.mock('@/hooks/useRtl', () => ({ useRtl: () => ({ rtl: false, textAlign: 'left', writingDirection: 'ltr' }) }));
vi.mock('@/hooks/useTypography', () => ({ useTypography: () => ({ font: () => ({}), variant: () => ({}) }) }));
vi.mock('@/components/ui/Text', () => ({ Text: () => null }));
vi.mock('@/components/ui/tokens', () => ({ HAIRLINE: 1, Radii: { inner: 16 } }));

describe('TextInput', () => {
  it('keeps a long value on one line, and lets a multiline field wrap', async () => {
    await render(
      <>
        <TextInput testID="single" value="https://www.instagram.com/reel/a-very-long-link" />
        <TextInput testID="multi" multiline value="Many words" />
      </>,
    );
    expect(screen.getByTestId('single').props.lineBreakModeIOS).toBe('tail');
    expect(screen.getByTestId('multi').props.lineBreakModeIOS).toBeUndefined();
  });
});
