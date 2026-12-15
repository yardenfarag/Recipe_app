/**
 * The pictures people send out of Pinch: the menu of an event for its guests (PIN-223), and a dish they cooked
 * (PIN-219). Drawn on a canvas, the same code in both apps: the web calls it, and the phone runs it inside a WebView
 * from src/lib/picture/pictureScript.generated.ts. So this file must stand alone: types may be imported, values may
 * not. Run `npm run picture:script` after changing it.
 */

/** What both pictures need. */
type PictureLook = {
  direction: 'ltr' | 'rtl';
  /** CSS font families, loaded by whoever calls this. */
  fonts: { display: string; body: string };
  colors: { background: string; title: string; text: string; quiet: string; line: string };
  logo: { path: string; size: number; chips: readonly { cx: number; cy: number; r: number }[] };
};

/** Photos on top, then the event's name, its date and the dishes by course. */
export type MenuPicture = PictureLook & {
  title: string;
  /** "Friday 18 December" */
  date: string;
  courses: { name: string; dishes: string[] }[];
  /** Addresses of the dishes' photos, best first. The first three that load are used. */
  photos: string[];
};

/** The cook's own photo, the name of the dish and Pinch. Tall, for Stories and Status. */
export type DishPicture = PictureLook & {
  dish: string;
  photo: string;
  /** Where to find Pinch, for apps that drop the link: "pinch-app.io". */
  site: string;
};

export type Picture = MenuPicture | DishPicture;

/** In points; the picture has twice as many pixels. It grows taller when the menu is long. */
export const PICTURE_WIDTH = 600;
export const PICTURE_HEIGHT = 750;
const SCALE = 2;
const SIDE = 44;

/** 9:16, the shape of a phone's screen: 1080 × 1920 pixels. */
export const DISH_WIDTH = 540;
export const DISH_HEIGHT = 960;

function loadBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not an image'));
    };
    image.src = url;
  });
}

/** Null when a photo can't be used: gone, not an image, slow, or on a site that doesn't let others draw it. */
async function loadPhoto(url: string): Promise<HTMLImageElement | null> {
  const read = async (cache: RequestCache) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 10_000);
    try {
      const response = await fetch(url, { mode: 'cors', cache, signal: stop.signal });
      if (!response.ok) throw new Error(String(response.status));
      return await loadBlob(await response.blob());
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    return await read('default');
  } catch {
    // The browser may hold a copy it loaded for an <img>, which it won't let a canvas read.
    return read('reload').catch(() => null);
  }
}

type Line = { text: string; font: string; color: string; y: number };

/** Breaks a text into lines that fit, at spaces, and inside a word only when it is longer than a line. */
function wrap(context: CanvasRenderingContext2D, text: string, font: string, width: number, most: number): string[] {
  context.font = font;
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (context.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (context.measureText(line).width > width && line.length > 1) {
      let cut = line.length - 1;
      while (cut > 1 && context.measureText(line.slice(0, cut)).width > width) cut -= 1;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  const kept = lines.slice(0, most);
  let last = kept[most - 1];
  while (last.length > 1 && context.measureText(`${last}…`).width > width) last = last.slice(0, -1).trimEnd();
  kept[most - 1] = `${last}…`;
  return kept;
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = width / scale;
  const h = height / scale;
  context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, x, y, width, height);
}

/** The cookie and "Pinch" in one line, centred, with its middle at `middle`. */
function drawLogo(context: CanvasRenderingContext2D, { logo, fonts, colors }: PictureLook, width: number, middle: number, size: number) {
  context.direction = 'ltr';
  const nameFont = `700 ${Math.round(size * 0.86)}px ${fonts.display}`;
  const gap = Math.round(size * 0.36);
  context.font = nameFont;
  const nameWidth = context.measureText('Pinch').width;
  const left = (width - size - gap - nameWidth) / 2;
  context.save();
  context.translate(left, middle - size / 2);
  context.scale(size / logo.size, size / logo.size);
  context.fillStyle = colors.quiet;
  context.fill(new Path2D(logo.path));
  context.fillStyle = colors.background;
  for (const chip of logo.chips) {
    context.beginPath();
    context.arc(chip.cx, chip.cy, chip.r, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.font = nameFont;
  context.fillStyle = colors.quiet;
  context.fillText('Pinch', left + size + gap, middle + 1);
}

async function drawMenuPicture(menu: MenuPicture): Promise<HTMLCanvasElement> {
  const photos: HTMLImageElement[] = [];
  // A few more than needed at once, so one that fails doesn't cost another wait.
  for (const image of await Promise.all(menu.photos.slice(0, 6).map(loadPhoto))) if (image && photos.length < 3) photos.push(image);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  const inner = PICTURE_WIDTH - SIDE * 2;
  const dishCount = menu.courses.reduce((total, course) => total + course.dishes.length, 0);
  // A long menu is set smaller, so it still reads as one card.
  const dishSize = dishCount <= 7 ? 25 : dishCount <= 11 ? 22 : 19;
  const { display, body } = menu.fonts;

  // First pass: where everything goes, so the height is known before drawing.
  const lines: Line[] = [];
  const photoHeight = photos.length > 0 ? 236 : 0;
  let y = photoHeight + (photos.length > 0 ? 34 : 64);
  const put = (texts: string[], font: string, color: string, lineHeight: number) => {
    for (const text of texts) {
      lines.push({ text, font, color, y: y + lineHeight / 2 });
      y += lineHeight;
    }
  };
  const titleFont = `700 42px ${display}`;
  put(wrap(context, menu.title, titleFont, inner, 3), titleFont, menu.colors.title, 48);
  y += 6;
  const dateFont = `500 20px ${body}`;
  put(wrap(context, menu.date, dateFont, inner, 2), dateFont, menu.colors.quiet, 28);
  y += 20;
  const ruleY = y;
  y += 8;
  const courseFont = `600 16px ${body}`;
  const dishFont = `500 ${dishSize}px ${body}`;
  for (const course of menu.courses) {
    y += 16;
    put([course.name], courseFont, menu.colors.quiet, 26);
    for (const dish of course.dishes) {
      put(wrap(context, dish, dishFont, inner, 2), dishFont, menu.colors.text, dishSize * 1.36);
      y += 3;
    }
  }
  const footer = 78;
  const height = Math.ceil(Math.max(PICTURE_HEIGHT, y + footer));
  // A short menu sits in the middle of the room it has.
  const spare = Math.max(0, height - footer - y) / 2;

  canvas.width = PICTURE_WIDTH * SCALE;
  canvas.height = height * SCALE;
  context.scale(SCALE, SCALE);
  context.fillStyle = menu.colors.background;
  context.fillRect(0, 0, PICTURE_WIDTH, height);

  const gap = 4;
  const each = (PICTURE_WIDTH - gap * (photos.length - 1)) / Math.max(1, photos.length);
  photos.forEach((photo, index) => drawCover(context, photo, index * (each + gap), 0, each, photoHeight));

  context.direction = menu.direction;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const line of lines) {
    context.font = line.font;
    context.fillStyle = line.color;
    context.fillText(line.text, PICTURE_WIDTH / 2, line.y + spare);
  }
  context.fillStyle = menu.colors.line;
  context.fillRect(PICTURE_WIDTH / 2 - 28, ruleY + spare, 56, 2);

  drawLogo(context, menu, PICTURE_WIDTH, height - 38, 22);
  return canvas;
}

/** The least and the most of the picture the photo gets. Between them it keeps its own shape, so little is cut off. */
const DISH_PHOTO_MIN = 500;
const DISH_PHOTO_MAX = 690;
/** Room for the logo and the address, kept clear of the buttons Instagram and WhatsApp put at the bottom. */
const DISH_FOOTER = 150;

/** Throws when the photo can't be loaded: without it there is no picture. */
async function drawDishPicture(picture: DishPicture): Promise<HTMLCanvasElement> {
  const photo = await loadPhoto(picture.photo);
  if (!photo) throw new Error('no photo');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');

  // The name first, smaller when it is long; the photo gets the room that is left.
  const inner = DISH_WIDTH - SIDE * 2;
  let size = 46;
  let font = '';
  let lines: string[] = [];
  for (const [next, most] of [[46, 2], [40, 3], [34, 4]]) {
    size = next;
    font = `700 ${size}px ${picture.fonts.display}`;
    lines = wrap(context, picture.dish, font, inner, most);
    if (!lines[lines.length - 1]?.endsWith('…')) break;
  }
  const lineHeight = Math.round(size * 1.16);
  const textHeight = lines.length * lineHeight;
  const room = DISH_HEIGHT - DISH_FOOTER - textHeight - 60;
  const natural = (DISH_WIDTH * photo.naturalHeight) / photo.naturalWidth;
  const photoHeight = Math.round(Math.min(room, DISH_PHOTO_MAX, Math.max(DISH_PHOTO_MIN, natural)));

  canvas.width = DISH_WIDTH * SCALE;
  canvas.height = DISH_HEIGHT * SCALE;
  context.scale(SCALE, SCALE);
  context.fillStyle = picture.colors.background;
  context.fillRect(0, 0, DISH_WIDTH, DISH_HEIGHT);
  drawCover(context, photo, 0, 0, DISH_WIDTH, photoHeight);

  context.direction = picture.direction;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = font;
  context.fillStyle = picture.colors.title;
  // In the middle between the photo and the logo.
  const top = photoHeight + (DISH_HEIGHT - DISH_FOOTER - photoHeight - textHeight) / 2;
  lines.forEach((line, index) => context.fillText(line, DISH_WIDTH / 2, top + lineHeight * (index + 0.5)));

  drawLogo(context, picture, DISH_WIDTH, DISH_HEIGHT - DISH_FOOTER + 30, 30);
  context.textAlign = 'center';
  context.font = `500 17px ${picture.fonts.body}`;
  context.fillText(picture.site, DISH_WIDTH / 2, DISH_HEIGHT - DISH_FOOTER + 66);
  return canvas;
}

export function drawPicture(picture: Picture): Promise<HTMLCanvasElement> {
  return 'dish' in picture ? drawDishPicture(picture) : drawMenuPicture(picture);
}

/** The fonts a picture uses and every word on it, to load before drawing: a canvas silently uses another font. */
export function pictureFonts(picture: Picture): { fonts: string[]; text: string } {
  const { display, body } = picture.fonts;
  const words =
    'dish' in picture
      ? [picture.dish, picture.site]
      : [picture.title, picture.date, ...picture.courses.map((course) => `${course.name} ${course.dishes.join(' ')}`)];
  return { fonts: [`700 42px ${display}`, `500 25px ${body}`, `600 16px ${body}`], text: [...words, 'Pinch'].join(' ') };
}
