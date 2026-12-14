import { describe, expect, it } from 'vitest';

import { keepMixedNumbers } from './bidi';

describe('keepMixedNumbers', () => {
  it('holds a number and its fraction together in Hebrew and Arabic', () => {
    expect(keepMixedNumbers('1½ כוסות + 2 כפות')).toBe('⁦1½⁩ כוסות + 2 כפות');
    expect(keepMixedNumbers('2¾ كوب')).toBe('⁦2¾⁩ كوب');
  });

  it('leaves everything else alone', () => {
    expect(keepMixedNumbers('1½ cups')).toBe('1½ cups');
    expect(keepMixedNumbers('½ כוס')).toBe('½ כוס');
  });
});
