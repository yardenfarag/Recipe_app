/**
 * Pinchat's mark: a speech bubble, open at the top where two sparks sit, with the Pinch cookie inside. "The Pinch AI
 * you talk to". Drawn on a 24×24 grid: the bubble is a line with round ends, the cookie and the sparks are filled.
 * The cookie's chips are holes (fill it with the even-odd rule), so it works on any background. Each app renders it
 * with its own SVG component, and lets the two sparks twinkle.
 */
export const ASSISTANT_MARK = {
  viewBox: '0 0 24 24',
  bubble: 'M11.94 5.84A9 7.4 0 0 0 4.42 18.25L2.7 22.1L7.48 20.01A9 7.4 0 0 0 19.98 12.68',
  cookie:
    'M11 8.16A5.04 5.04 0 0 0 5.96 13.2A5.04 5.04 0 0 0 11 18.24A5.04 5.04 0 0 0 16.04 13.2C16.04 12.92 16.02 12.64 15.97 12.36C15.82 12.08 15.48 12.08 15.48 12.08H14.36V11.52C14.36 10.96 13.8 10.96 13.8 10.96H12.68V10.4C12.68 9.84 12.12 9.84 12.12 9.84H11.56V8.72C11.56 8.16 11 8.16 11 8.16ZM8.7 10.68a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM7.02 12.92a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM9.82 13.48a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM12.62 14.6a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM9.54 16.28a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0Z',
  spark: 'M19.4 4.3C19.68 6.35 20.45 7.12 22.5 7.4C20.45 7.68 19.68 8.45 19.4 10.5C19.12 8.45 18.35 7.68 16.3 7.4C18.35 7.12 19.12 6.35 19.4 4.3Z',
  glint: 'M14.7 1.2C14.87 2.45 15.35 2.93 16.6 3.1C15.35 3.27 14.87 3.75 14.7 5C14.53 3.75 14.05 3.27 12.8 3.1C14.05 2.93 14.53 2.45 14.7 1.2Z',
  strokeWidth: 1.75,
} as const;
