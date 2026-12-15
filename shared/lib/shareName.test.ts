import { describe, expect, it } from 'vitest';

import { cleanShareName, SHARE_NAME_MAX } from './shareName';

describe('cleanShareName', () => {
  it('keeps real names in every app language', () => {
    for (const name of ['Dana', 'José', 'Zoë', 'Анна-Мария', 'دانا', 'נעמה', 'Mary Ann', 'Nguyễn', 'दाना']) {
      expect(cleanShareName(name)).toBe(name);
    }
    expect(cleanShareName("D'Arcy")).toBe('D’Arcy');
    expect(cleanShareName("ג'ורג'")).toBe('ג’ורג’');
    expect(cleanShareName('  dana \n  k ')).toBe('dana k');
  });

  it('leaves no way to write a link, a handle, a number or markup', () => {
    for (const bad of ['https://evil.test/x', '@dana', 'dana@x.test', '054-1234567', '<script>alert(1)</script>', '"onload="x', '{{name}}', 'a&amp;b']) {
      expect(cleanShareName(bad) ?? '').not.toMatch(/[<>@/:.&"=\d{}()]/);
    }
    expect(cleanShareName('054-1234567')).toBeNull();
    expect(cleanShareName('🍪')).toBeNull();
    expect(cleanShareName('𝓓𝓪𝓷𝓪 🍪')).toBe('Dana');
  });

  it('drops characters that hide or turn the text around them', () => {
    expect(cleanShareName('\u202EDana\u2066')).toBe('Dana');
    expect(cleanShareName('\u200B\u200D\u0007')).toBeNull();
    expect(cleanShareName(`D${'\u0301'.repeat(60)}ana`)!.length).toBeLessThan(10);
  });

  it('is short, and cleaning twice changes nothing', () => {
    const long = cleanShareName('Dana '.repeat(40))!;
    expect([...long].length).toBeLessThanOrEqual(SHARE_NAME_MAX);
    for (const name of [long, 'D’Arcy', 'Dana b', 'ג’ורג’']) expect(cleanShareName(name)).toBe(name);
  });

  it('is nothing for anything else', () => {
    for (const value of [null, undefined, '', '   ', 5, {}, ['Dana'], '-’-']) expect(cleanShareName(value)).toBeNull();
  });
});
