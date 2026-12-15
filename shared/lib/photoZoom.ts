const VIDEO_RATIO = 9 / 16;

/**
 * How far to zoom a recipe's picture in a frame of this shape (`ratio` is its width divided by its height). Only
 * YouTube's covers have bars: a Short sits in a wide picture with dimmed sides, and an old cover has black above and
 * below. The zoom is just enough for the part between the bars to fill the frame. Every other picture is shown as it
 * is: TikTok, Instagram and Facebook covers are tall frames with no bars.
 */
export function photoZoom(url: string, ratio: number): number {
  if (!/^https?:\/\/[^/]*\bytimg\.com\//i.test(url)) return 1;
  return Math.min(2, Math.max(4 / 3, ratio / VIDEO_RATIO));
}
