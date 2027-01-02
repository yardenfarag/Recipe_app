import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image, type ImageRef } from 'expo-image';
import { useEffect, useState } from 'react';

import { recipeImageSource } from '@/lib/recipeImageSource';

/**
 * A dark shade of a photo's own colour, for a recipe card to fade into. The phone works it out once per photo, from
 * the copy it has just shown, and remembers it. Words in the pack's `onScrim` read at AA on every shade
 * (photoShade.test.ts).
 */

export const SHADES_STORAGE_KEY = 'pinch:photo-shades';
const MAX_SAVED = 600;
const LIGHTNESS = 0.13;

const shades = new Map<string, string>();
const working = new Map<string, Promise<string | null>>();
let loading: Promise<void> | null = null;
let saving: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** A signed link to the same photo changes its query each time. */
const keyOf = (uri: string) => uri.split('?')[0];

function loadSaved(): Promise<void> {
  loading ??= AsyncStorage.getItem(SHADES_STORAGE_KEY)
    .then((saved) => {
      for (const [key, shade] of Object.entries(JSON.parse(saved ?? '{}') as Record<string, string>)) {
        if (!shades.has(key)) shades.set(key, shade);
      }
    })
    .catch(() => undefined);
  return loading;
}

function saveSoon() {
  if (saving) return;
  saving = setTimeout(() => {
    saving = null;
    const newest = [...shades].slice(-MAX_SAVED);
    AsyncStorage.setItem(SHADES_STORAGE_KEY, JSON.stringify(Object.fromEntries(newest))).catch(() => undefined);
  }, 1500);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The dark shade for a ThumbHash (https://evanw.github.io/thumbhash/): its first three bytes are the average colour. */
export function shadeFromThumbhash(hash: string): string | null {
  const digits = [...hash.slice(0, 4)].map((char) => BASE64.indexOf(char));
  if (digits.length < 4 || digits.includes(-1)) return null;
  const bits = (digits[0] << 18) | (digits[1] << 12) | (digits[2] << 6) | digits[3];
  const header = (bits >> 16) | (bits & 0xff00) | ((bits & 0xff) << 16);
  const l = (header & 63) / 63;
  const p = ((header >> 6) & 63) / 31.5 - 1;
  const q = ((header >> 12) & 63) / 31.5 - 1;
  const b = l - (2 / 3) * p;
  const r = (3 * l - b + q) / 2;
  const rgb = [r, r - q, b].map((v) => Math.min(1, Math.max(0, v)));

  // The same hue, dark, and a little richer than the average, which mixing makes dull.
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const chroma = max - min;
  // By chroma, not HSL saturation, which gives an almost white photo a strong colour out of rounding.
  const spread = LIGHTNESS * Math.min(0.5, chroma * 1.6);
  return `#${rgb
    .map((v) => LIGHTNESS + (chroma === 0 ? 0 : ((v - min) / chroma) * 2 - 1) * spread)
    .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

async function workOut(uri: string): Promise<string | null> {
  let image: ImageRef | null = null;
  try {
    image = await Image.loadAsync(recipeImageSource(uri), { maxWidth: 100, maxHeight: 180 });
    return shadeFromThumbhash(await Image.generateThumbhashAsync(image));
  } catch {
    return null;
  } finally {
    image?.release();
  }
}

async function shadeOf(uri: string, source: string): Promise<string | null> {
  await loadSaved();
  const key = keyOf(uri);
  const known = shades.get(key);
  if (known) return known;
  let work = working.get(key);
  if (!work) {
    // One at a time, so a page of new photos doesn't hold up scrolling.
    work = queue.then(() => workOut(source)).then((shade) => {
      working.delete(key);
      if (shade) {
        shades.set(key, shade);
        saveSoon();
      }
      return shade;
    });
    working.set(key, work);
    queue = work;
  }
  return work;
}

void loadSaved();

/**
 * The photo's dark shade, or null until it is known. `loadedFrom`: the address the photo on screen came from (a small copy
 * of it, PIN-258), so it is read from the phone. Null until the photo shows.
 */
export function usePhotoShade(uri: string | undefined, loadedFrom: string | null): string | null {
  const [found, setFound] = useState<{ uri: string; shade: string } | null>(null);
  const known = uri ? shades.get(keyOf(uri)) : undefined;

  useEffect(() => {
    if (!uri || known || !loadedFrom) return;
    let cancelled = false;
    void shadeOf(uri, loadedFrom).then((shade) => {
      if (!cancelled && shade) setFound({ uri, shade });
    });
    return () => {
      cancelled = true;
    };
  }, [uri, known, loadedFrom]);

  return known ?? (found && found.uri === uri ? found.shade : null);
}
