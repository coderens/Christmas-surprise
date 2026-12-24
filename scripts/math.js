export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
export function bezier(a, b, c, d, t) {
  const m = 1 - t;
  return [0, 1, 2].map(
    j => m * m * m * a[j] + 3 * m * m * t * b[j] + 3 * m * t * t * c[j] + t * t * t * d[j]
  );
}

export const mix = (a, b, t) => a + (b - a) * t;

// Each scene gets its own repeatable sequence so its details stay stable on replay.
export function createRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
