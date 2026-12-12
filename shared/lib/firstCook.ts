/**
 * The first-cook celebration (PIN-193), shared by the phone app and the web app: the cookie pops in and a few crumbs
 * fly out and settle around it. They stay there, so with reduced motion the picture is the same, only still.
 */
export type Crumb = {
  /** Where it settles, from the cookie's centre, in points. */
  x: number;
  y: number;
  size: number;
  tone: 'primary' | 'accent';
  /** Milliseconds after the cookie starts. */
  delay: number;
};

export const FIRST_COOK = {
  /** The square the cookie and its crumbs need. */
  stage: 200,
  cookie: 96,
  pop: 420,
  /** How long one crumb flies. */
  crumb: 700,
  crumbsFrom: 160,
  /** Cookie and crumbs, from start to still. */
  total: 1000,
} as const;

export const CRUMBS: readonly Crumb[] = [
  { x: 0, y: -86, size: 10, tone: 'accent', delay: 160 },
  { x: 50, y: -70, size: 7, tone: 'primary', delay: 190 },
  { x: 80, y: -32, size: 11, tone: 'primary', delay: 170 },
  { x: 88, y: 16, size: 7, tone: 'accent', delay: 220 },
  { x: 62, y: 62, size: 10, tone: 'accent', delay: 180 },
  { x: 16, y: 86, size: 7, tone: 'primary', delay: 230 },
  { x: -36, y: 78, size: 11, tone: 'primary', delay: 170 },
  { x: -76, y: 44, size: 7, tone: 'accent', delay: 210 },
  { x: -88, y: -6, size: 10, tone: 'accent', delay: 180 },
  { x: -66, y: -54, size: 8, tone: 'primary', delay: 200 },
];
