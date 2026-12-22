'use strict';

// Shared, stateless helpers used by the character and particle renderers.
const CardMath = (() => {
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  const smooth = (a, b, x) => {
    x = clamp((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
  function bez(a, b, c, d, t) {
    const m = 1 - t;
    return [0, 1, 2].map(j =>
      m * m * m * a[j] + 3 * m * m * t * b[j] + 3 * m * t * t * c[j] + t * t * t * d[j]
    );
  }

  return { TAU, clamp, smooth, bez };
})();
