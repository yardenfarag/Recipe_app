"use client";

import { useEffect, useState } from "react";

import { drawPicture, pictureFonts, type Picture as PictureSpec } from "@shared/lib/picture/drawPicture";

type Picture = { key: string; blob: Blob; url: string };

/** The page's own fonts, loaded before drawing: a canvas would silently use another one. */
export function pageFonts(): PictureSpec["fonts"] {
  const root = getComputedStyle(document.documentElement);
  const family = (name: string) => root.getPropertyValue(name).trim() || "sans-serif";
  // The variables point at other variables, which a canvas can't follow: ask an element that uses them.
  const probe = document.createElement("span");
  probe.style.fontFamily = family("--font-display");
  document.body.append(probe);
  const display = getComputedStyle(probe).fontFamily;
  probe.remove();
  return { display, body: getComputedStyle(document.body).fontFamily };
}

async function draw(spec: PictureSpec): Promise<Blob> {
  const { fonts, text } = pictureFonts(spec);
  await Promise.all(fonts.map((font) => document.fonts.load(font, text))).catch(() => undefined);
  const canvas = await drawPicture(spec);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"));
}

/** Draws the picture when `spec` is there, and again when it changes. Null while there is nothing to draw yet. */
export function usePicture(spec: PictureSpec | null): { picture: Picture | null; failed: boolean; retry: () => void } {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = spec ? JSON.stringify(spec) : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let url: string | null = null;
    draw(JSON.parse(key) as PictureSpec).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPicture({ key, blob, url });
        setFailedKey(null);
      },
      () => !cancelled && setFailedKey(key),
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, key]);

  return {
    picture: picture?.key === key ? picture : null,
    failed: key != null && failedKey === key,
    retry: () => {
      setFailedKey(null);
      setAttempt((n) => n + 1);
    },
  };
}

/** A browser that can hand a picture to another app (a phone's). */
export function canSendPicture(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "picture.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/** True when the picture went to the clipboard. */
export async function copyPicture(blob: Blob): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadPicture(url: string, name: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}
