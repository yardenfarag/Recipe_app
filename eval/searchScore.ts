// Scoring for the PIN-116 search eval. Pure, so it is unit-tested in searchScore_test.ts.

export const TOP = 10;

/** Share of the relevant recipes in the first `top`, out of the most that could fit there. Null: nothing to find. */
export function recallAt(ranked: string[], relevant: string[], top = TOP): number | null {
  if (relevant.length === 0) return null;
  const wanted = new Set(relevant);
  return ranked.slice(0, top).filter((slug) => wanted.has(slug)).length / Math.min(top, wanted.size);
}

/** 1 when the first result is right, 1/2 when the second is the first right one… 0 when none is. */
export function reciprocalRank(ranked: string[], relevant: string[]): number | null {
  if (relevant.length === 0) return null;
  const at = ranked.findIndex((slug) => relevant.includes(slug));
  return at === -1 ? 0 : 1 / (at + 1);
}

/** Merges rankings by place (reciprocal rank fusion): being high in either list counts, scores don't have to match. */
export function fuse(rankings: string[][], k = 60): string[] {
  const score = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((slug, i) => score.set(slug, (score.get(slug) ?? 0) + 1 / (k + i + 1)));
  }
  return [...score].sort((a, b) => b[1] - a[1]).map(([slug]) => slug);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return dot / (Math.sqrt(aa * bb) || 1);
}

export const mean = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((sum, v) => sum + v, 0) / known.length;
};

/** The range the average difference falls in 95 times of 100 when the searches are drawn again. Same seed every run. */
export function differenceRange(a: number[], b: number[], draws = 4000): [number, number] {
  let seed = 116;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const means = Array.from({ length: draws }, () => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 1) {
      const pick = Math.floor(random() * a.length);
      sum += a[pick] - b[pick];
    }
    return sum / a.length;
  }).sort((x, y) => x - y);
  return [means[Math.floor(draws * 0.025)], means[Math.floor(draws * 0.975)]];
}
