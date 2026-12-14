"use client";

import { useEffect, useState } from "react";

import { drawMenuPicture, type MenuPicture } from "@shared/lib/picture/menuPicture";

type Picture = { key: string; blob: Blob; url: string };

/** The page's own fonts, loaded before drawing: a canvas would silently use another one. */
export function pageFonts(): MenuPicture["fonts"] {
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

async function draw(spec: MenuPicture): Promise<Blob> {
  const sample = [spec.title, spec.date, ...spec.courses.flatMap((course) => [course.name, ...course.dishes])].join(" ");
  await Promise.all([
    document.fonts.load(`700 42px ${spec.fonts.display}`, sample),
    document.fonts.load(`500 25px ${spec.fonts.body}`, sample),
    document.fonts.load(`600 16px ${spec.fonts.body}`, sample),
  ]).catch(() => undefined);
  const canvas = await drawMenuPicture(spec);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"));
}

/** Draws the menu when `spec` is there, and again when it changes. Null while there is nothing to draw yet. */
export function usePictureOfMenu(spec: MenuPicture | null): { picture: Picture | null; failed: boolean; retry: () => void } {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = spec ? JSON.stringify(spec) : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let url: string | null = null;
    draw(JSON.parse(key) as MenuPicture).then(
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
