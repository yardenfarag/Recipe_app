/** A photo ready for a Pinchat question: the JPEG to send, and a small copy to show in the conversation. */
export type ChatPhoto = {
  /** Base64, no `data:` prefix. */
  base64: string;
  /** A `data:image/jpeg;base64,…` picture about 200 px wide. */
  thumbnail: string;
};

const MAX_SIDE = 1280;
const THUMBNAIL_SIDE = 200;
/** The server takes up to 1.4M characters. */
const MAX_CHARS = 1_300_000;

function draw(bitmap: ImageBitmap, longest: number, quality: number): string | null {
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", quality);
  return url.startsWith("data:image/jpeg;base64,") ? url : null;
}

/**
 * Draws the chosen photo again as a small JPEG. Drawing it leaves behind everything else in the file: where and when
 * it was taken, the camera, the phone (the server strips these too). Null when the browser can't read the file.
 */
export async function prepareChatPhoto(file: Blob): Promise<ChatPhoto | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    for (const [side, quality] of [
      [MAX_SIDE, 0.72],
      [1024, 0.55],
    ] as const) {
      const url = draw(bitmap, side, quality);
      const base64 = url?.split(",")[1] ?? "";
      if (!base64 || base64.length > MAX_CHARS) continue;
      const thumbnail = draw(bitmap, THUMBNAIL_SIDE, 0.6);
      return thumbnail ? { base64, thumbnail } : null;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
