import type { Picture } from '@shared/lib/picture/drawPicture';

import { PICTURE_SCRIPT } from './pictureScript.generated';

/** The page runs as if it came from the site, so it may load the site's fonts (landing/fonts). */
export const PICTURE_ORIGIN = 'https://pinch-app.io/';

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F,U+A720-A7FF';
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const HEBREW = 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F';

const FACES = [
  ['Inter', 'inter-latin', LATIN],
  ['Inter', 'inter-latin-ext', LATIN_EXT],
  ['Inter', 'inter-cyrillic', CYRILLIC],
  ['Space Grotesk', 'space-grotesk-latin', LATIN],
  ['Space Grotesk', 'space-grotesk-latin-ext', LATIN_EXT],
  ['Heebo', 'heebo-hebrew', HEBREW],
  ['Rubik', 'rubik-hebrew', HEBREW],
] as const;

/**
 * The same stacks as the web app's. The Hebrew faces hold Hebrew letters only, so they come first; Arabic falls to
 * the phone's own font.
 */
export const PICTURE_FONTS: Picture['fonts'] = {
  display: 'Rubik, "Space Grotesk", Inter, system-ui, sans-serif',
  body: 'Heebo, Inter, system-ui, sans-serif',
};

/** How long to wait for the fonts: without a connection the phone's own font is used. */
const FONT_WAIT_MS = 6000;

/** A dish is mostly photo, so as a JPEG it is a tenth of the size. A menu is mostly text. */
export function pictureType(picture: Picture): 'image/jpeg' | 'image/png' {
  return 'dish' in picture ? 'image/jpeg' : 'image/png';
}

/** What the page sends back. */
export type PictureMessage = { ok: true; base64: string; width: number; height: number } | { ok: false };

/** A page that draws one picture and sends it back (see src/components/PictureMaker.tsx). */
export function pictureHtml(picture: Picture): string {
  // "<" can only mean something in the page's HTML, so it is written as an escape in the data.
  const data = JSON.stringify(picture).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
  const faces = FACES.map(
    ([family, file, range]) =>
      `@font-face{font-family:"${family}";font-weight:300 700;src:url(/fonts/${file}-wght-normal.woff2) format("woff2");unicode-range:${range}}`,
  ).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${faces}</style></head><body><script>
${PICTURE_SCRIPT}
(function () {
  var spec = ${data};
  function send(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  var needed = pinchPicture.pictureFonts(spec);
  var fonts = Promise.all(needed.fonts.map(function (font) {
    return document.fonts.load(font, needed.text).catch(function () {});
  }));
  var waited = new Promise(function (done) { setTimeout(done, ${FONT_WAIT_MS}); });
  Promise.race([fonts, waited])
    .then(function () { return pinchPicture.drawPicture(spec); })
    .then(function (canvas) {
      var picture = canvas.toDataURL('${pictureType(picture)}', 0.9);
      send({ ok: true, base64: picture.slice(picture.indexOf(',') + 1), width: canvas.width, height: canvas.height });
    })
    .catch(function () { send({ ok: false }); });
})();
</script></body></html>`;
}

/** Reads the page's answer. Anything else counts as a failure. */
export function readPictureMessage(data: string): PictureMessage {
  try {
    const message = JSON.parse(data) as Partial<{ ok: boolean; base64: string; width: number; height: number }>;
    if (message.ok && message.base64 && message.width && message.height) {
      return { ok: true, base64: message.base64, width: message.width, height: message.height };
    }
  } catch {
    // Not ours.
  }
  return { ok: false };
}
