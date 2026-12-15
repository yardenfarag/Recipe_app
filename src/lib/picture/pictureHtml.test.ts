import { describe, expect, it } from 'vitest';

import type { MenuPicture } from '@shared/lib/picture/drawPicture';

import { PICTURE_FONTS, pictureHtml, readPictureMessage } from './pictureHtml';

const menu = (title: string): MenuPicture => ({
  title,
  date: 'Friday, December 18',
  courses: [{ name: 'Mains', dishes: ['Lemon chicken'] }],
  photos: [],
  direction: 'ltr',
  fonts: PICTURE_FONTS,
  colors: { background: 'white', title: 'black', text: 'black', quiet: 'gray', line: 'gray' },
  logo: { path: 'M0 0', size: 24, chips: [] },
});

describe('the page that draws a menu', () => {
  it('keeps a typed name inside the data', () => {
    const html = pictureHtml(menu('</script><script>alert(1)</script>\u2028'));
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html).toContain('\\u003c/script>');
    // Its own script ends once.
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  it('is a script that parses', () => {
    const script = /<script>([\s\S]*)<\/script>/.exec(pictureHtml(menu('Dinner')))?.[1] ?? '';
    expect(() => new Function(script)).not.toThrow();
  });

  it('reads the answer, and takes anything else as a failure', () => {
    expect(readPictureMessage('{"ok":true,"base64":"AAAA","width":1200,"height":1500}')).toEqual({ ok: true, base64: 'AAAA', width: 1200, height: 1500 });
    expect(readPictureMessage('{"ok":false}')).toEqual({ ok: false });
    expect(readPictureMessage('{"ok":true}')).toEqual({ ok: false });
    expect(readPictureMessage('hello')).toEqual({ ok: false });
  });
});
