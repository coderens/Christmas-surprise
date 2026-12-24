import { TAU, bezier, clamp, smooth, createRandom } from '../math.js';

export const FLOATS_PER_VERTEX = 11;

// Static vertex layout for the tulips and heart.
// Each vertex stores position, color, bud offset, shimmer seed and bloom phase.
function vertexBuffer(capacity) {
  const values = new Float32Array(FLOATS_PER_VERTEX * capacity);
  const buffer = { values, count: 0 };
  buffer.add = (p, c, delta, seed, phase) => {
    const index = buffer.count++;
    if (index >= capacity) throw new Error('Model exceeded its vertex budget');
    const i = index * FLOATS_PER_VERTEX;
    values[i] = p[0];
    values[i + 1] = p[1];
    values[i + 2] = p[2];
    values[i + 3] = c[0];
    values[i + 4] = c[1];
    values[i + 5] = c[2];
    values[i + 6] = delta[0];
    values[i + 7] = delta[1];
    values[i + 8] = delta[2];
    values[i + 9] = seed;
    values[i + 10] = phase;
  };
  return buffer;
}

export function* buildParticleModel(kind, software = false) {
  const { sin, cos, abs, PI } = Math;
  let rand = createRandom(20261218);
  const rnd = (a, b) => a + rand() * (b - a);
  const zero = [0, 0, 0];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
  const mix3 = (a, b, t) => add(a, mul(sub(b, a), t));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  const heart = kind === 'heart';
  const points = vertexBuffer(heart ? 45500 : software ? 121000 : 220000);
  const sparks = vertexBuffer(heart ? 5100 : 5000);
  if (heart) {
    for (let i = 0; i < 45500; i++) {
      const a = rand() * TAU;
      const b = rand() * TAU;
      const r = 2.04;
      const rr = rand() ** 2.5;
      const d = 1 + rnd(-0.1, 0.15) * rr - (rand() < 0.14 ? rand() * 0.5 : 0);
      const x = r * d * sin(a) ** 3;
      const y = (r * d * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a))) / 16;
      const p = [x + 0.055, y + 0.17, rnd(-0.16, 0.16) + rr * sin(b) * 0.39];
      const hue = mix3([0.53, 0.095, 0.99], [0.91, 0.75, 1], rand() ** 2);
      const color = mul(hue, rnd(0.42, 1.25));
      points.add(p, color, zero, rand(), 0);
      if (i % 9 === 0) sparks.add(p, hue, zero, rand(), 0);
    }
    return { points, sparks };
  }

  // Positions are the bases of the cups. Staggering them in depth leaves
  // room for the petals to open even when seen from the side.
  const tulips = [
    {
      root: [0.265, 1.73, -0.62],
      tilt: [0.145, 1, 0.16],
      length: 1.0,
      width: 0.44,
      turn: 0.32,
      tint: 0.14,
      start: 0.12,
    },
    {
      root: [-0.535, 1.19, 0.04],
      tilt: [-0.23, 1, 0.24],
      length: 1.21,
      width: 0.53,
      turn: -0.62,
      tint: 0.05,
      start: 0.04,
    },
    {
      root: [0.69, 0.7, 0.09],
      tilt: [0.32, 1, 0.31],
      length: 1.16,
      width: 0.52,
      turn: 0.54,
      tint: 0.01,
      start: 0.08,
    },
    {
      root: [-0.125, -0.05, 0.35],
      tilt: [0.05, 1, 0.19],
      length: 1.05,
      width: 0.45,
      turn: 0.66,
      tint: 0.025,
      start: 0.18,
    },
    {
      root: [-0.755, -0.29, 0.67],
      tilt: [-0.38, 1, 0.33],
      length: 1.04,
      width: 0.51,
      turn: -0.47,
      tint: 0.11,
      start: 0,
    },
  ];
  const density = software ? 0.55 : 1;
  const light = unit([-0.5, 0.56, 0.78]);
  const rows = new Map();

  function record(p) {
    const row = Math.floor(p[1] * 80);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(p);
  }

  // Follow a cubic centerline from the cut stem to its matching flower.
  function stem({ root, tilt }, i) {
    const base = [0.052 * cos(i * 2.4), -1.96, 0.052 * sin(i * 2.4)];
    const bend = [root[0] * 0.38, -1.31, root[2] * 0.42];
    const neck = sub(root, mul(unit(tilt), 0.61));
    const cut = 0.51 + rand() * 0.12;
    const count = 5950 * density;
    for (let j = 0; j < count; j++) {
      const t = ((j + rand()) / count) * 1.19 - 0.19;
      const a = j * 2.39996 + rand() * 0.65;
      const center =
        t < 0 ? add(base, mul(sub(bend, base), (t * cut) / 0.125)) : bezier(base, bend, neck, root, t);
      const r = (0.036 + 0.006 * t) * rnd(0.94, 1.02);
      const p = add(center, [r * cos(a), 0, r * sin(a)]);
      const sheen = 0.48 - 0.29 * cos(a) + 0.23 * sin(a) + 0.07 * cos(a * 7);
      const color = mix3([0.026, 0.155, 0.07], [0.51, 0.99, 0.43], clamp(sheen));
      points.add(p, mul(color, rnd(0.5, 1.18)), zero, rand(), 0);
      if (j % 16 === 0) record(p);
    }
  }

  // One narrow folded blade. The two sides catch different amounts of light.
  function leaf(bend, control, tip, width, roll) {
    const origin = [0, -2.1, 0.01];
    const at = t => bezier(origin, bend, control, tip, t);
    for (let j = 0; j < 4760 * density; j++) {
      const t = (j * 0.754877666 + rand() * 0.009) % 1,
        v = rnd(-1, 1),
        s = sin(t * PI);
      const p = at(t),
        tangent = unit(sub(at(t + 0.001), p));
      const side = unit(cross(tangent, [0, 0, 1]));
      const angle = roll * (1 - 1.7 * t);
      const w = width * s ** 0.77;
      const fold = 0.45 * abs(v);
      const dx = w * (v * cos(angle) - fold * sin(angle));
      const dz = w * (v * sin(angle) + fold * cos(angle));
      const xyz = add(p, add(mul(side, dx), mul(cross(side, tangent), dz)));
      const highlight = 0.35 * abs(v) ** 12 + 0.42 * (1 - abs(v)) ** 18;
      const shade = 0.29 + 0.12 * sin(4 * t + roll) + 0.21 * v + 0.08 * sin(v * 22 + roll) + highlight;
      const color = mix3([0.02, 0.155, 0.07], [0.51, 1, 0.39], clamp(shade));
      points.add(xyz, mul(color, rnd(0.43, 1.32)), zero, rand(), 0);
    }
  }

  // Deep violet at the folds, pale lilac at the edges facing the light.
  function violet(value) {
    const shadow = [0.148, 0.032, 0.29],
      iris = [0.685, 0.422, 0.995],
      pearl = [1, 0.965, 1];
    return value < 0.56
      ? mix3(shadow, iris, clamp(value / 0.56))
      : mix3(iris, pearl, clamp((value - 0.56) / 0.46));
  }

  function petal(flower, index, up, right, front) {
    const { root, length, width, turn, tint, start } = flower;
    const outer = index < 3;
    const azimuth = turn + (index * TAU) / 3 + (outer ? 0 : PI / 3) + rnd(-0.07, 0.07);
    const twist = rnd(-0.33, 0.33),
      phase = rand() * TAU;
    const rise = length * (outer ? 0.936 : 1.01) * rnd(0.965, 1.042);
    const reach = length * width * (outer ? 1 : 0.805);
    const opening = rnd(0.57, 0.78);
    const lean = rnd(-0.07, 0.07);
    const delay = -1 - start - (outer ? 0 : 0.07);

    // u runs from the stem to the lip. v wraps a petal around the cup.
    // Compute a second, closed position about the same axis for the shader.
    const count = (outer ? 5680 : 2870) * length * length * density;
    for (let j = 0; j < count; j++) {
      const rim = rand() < 0.039;
      // Distribute dots over each petal without leaving random bald patches.
      const u = rim ? 1 : ((j * 0.754877666 + rand() * 0.009) % 1) ** 0.82;
      const v = 2 * ((j * 0.569840291 + rand() * 0.009) % 1) - 1;
      const edge = v * v,
        top = smooth(0.59, 1, u);
      const arc = 1.27 + 0.17 * sin(PI * u) - 0.36 * top;
      const theta = azimuth + arc * v + twist * u + 0.044 * sin(4 * u + phase);
      const radial = add(mul(right, sin(theta)), mul(front, cos(theta)));
      const ripple = 0.009 * sin(phase + v * 13 + u * 4) + 0.003 * cos(v * 26 + u);
      const dome = sin(PI * 0.88 * u ** 0.77) ** 0.68;
      const flare = (opening - 0.51) * u ** 6;
      const radius =
        reach * ((dome + flare + 0.039 * (1 - u)) * (1 - 0.22 * edge) + ripple + 0.055 * v * u);
      const h =
        rise *
        (u -
          (0.155 * edge + 0.17 * edge * edge) * u * u +
          top * (lean * v + 0.012 * sin(phase + v * 6) + 0.005 * sin(phase + v * 14)));
      const p = add(root, add(mul(up, h), mul(radial, radius)));
      const closed = add(mul(radial, -radius * (0.36 + 0.61 * top)), mul(up, 0.08 * h));
      const facing = dot(radial, light);
      const lip = Math.max(smooth(0.89, 1, u), smooth(0.91, 1, abs(v)));
      const fibre = 0.041 * sin(v * 48 + phase + u) + 0.023 * sin(v * 112 + phase + 2 * u);
      const depth = smooth(0.03, 0.68, u);
      const fold = smooth(0.5, 0.96, abs(v)) * (1 - lip);
      const sheen = (0.5 + 0.5 * cos(4.1 * v + phase + 0.7 * u)) ** 2;
      const shade =
        0.15 +
        0.32 * depth +
        0.22 * facing +
        0.22 * sheen -
        0.19 * fold +
        0.41 * lip +
        0.11 * top +
        fibre +
        tint -
        (outer ? 0 : 0.25);
      const grain = 0.59 + 0.54 * rand() ** 0.65;
      const color = mul(violet(shade), grain * (0.67 + 0.33 * depth));
      const seed = rand();
      if (rim && rand() < 0.62) {
        // Glints just beyond the rim give the silhouette a soft, dusty edge.
        const dust = rand() ** 4 * 0.119;
        for (let k = 0; k < 3; k++) p[k] += dust * rnd(-1, 1);
      }
      points.add(p, color, closed, seed, delay);
      if (seed > 0.966 && shade > 0.6) sparks.add(p, [0.84, 0.67, 1], closed, seed, delay);
      if (j % 32 === 0) record(p);
    }
  }

  for (const [i, flower] of tulips.entries()) {
    // Keep the same petal silhouettes regardless of the rendering budget.
    rand = createRandom(2705 + i * 231);
    stem(flower, i);
    const up = unit(flower.tilt);
    const right = unit(cross(up, [0, 0, 1]));
    const front = cross(right, up);
    for (let k = 0; k < 6; k++) {
      yield;
      rand = createRandom(1054 + i * 3093 + k * 547);
      petal(flower, k, up, right, front);
    }
  }

  const blades = [
    [[-0.16, -1.28, -0.18], [-0.58, -1.24, -0.15], [-0.55, -0.55, -0.27], 0.105, 0.7],
    [[0.21, -1.47, -0.28], [0.69, -1.01, -0.14], [0.81, -0.45, 0.09], 0.131, -0.77],
    [[-0.25, -1.52, 0.14], [-0.86, -1.73, 0.16], [-0.94, -1.06, 0.24], 0.145, -0.34],
    [[0.3, -1.33, 0.19], [0.78, -1.57, 0.38], [1.06, -1.13, 0.42], 0.107, 0.45],
    [[0.03, -1.58, 0.11], [0.31, -1.07, 0.31], [0.18, -0.66, 0.36], 0.093, -0.83],
    [[0.24, -2.03, 0.09], [0.44, -2.27, 0.09], [0.49, -2.57, 0.16], 0.077, 0.5],
  ];
  for (const blade of blades) {
    yield;
    leaf(...blade);
  }

  // Pair a sparse set of grains at the same height for fine filaments of light.
  const threads = vertexBuffer(rows.size * 10);
  for (const row of rows.values()) {
    if (row.length < 2) continue;
    for (let i = 0; i < 5; i++) {
      const a = row[Math.floor(rand() * row.length)];
      const b = row[Math.floor(rand() * row.length)];
      const gap = abs(a[0] - b[0]);
      if (gap < 0.34 || gap > 1.38) continue;
      const color = mul([0.68, 0.55, 1], rnd(0.25, 0.93));
      const seed = rand();
      threads.add([a[0], a[1], a[2] - 0.09], color, zero, seed, 0);
      threads.add([b[0], b[1], b[2] - 0.09], color, zero, seed, 0);
    }
  }
  return { points, sparks, threads };
}
