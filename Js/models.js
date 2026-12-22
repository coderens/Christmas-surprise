'use strict';

// Each build owns its buffers. Yield between petals so the tree keeps moving.
function* buildParticleModel(kind) {
  const { TAU, clamp, smooth, bez } = CardMath;
  let _s = 20261218;
  function rand() {
    _s = (_s * 1664525 + 1013904223) >>> 0;
    return _s / 4294967296;
  }

  const rnd = (a, b) => a + rand() * (b - a);
  const mix3 = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
  const norm = v => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const LIGHT = norm([-0.35, 0.55, 0.78]);
  const cap = c => [Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2])];

  // Contiguous vertices keep the entire arrangement in three small buffers.
  function vertices(n) {
    return { values: new Float32Array(11 * n), count: 0 };
  }

  const heart = kind === 'heart';
  const points = vertices(heart ? 52000 : 315000);
  const lines = vertices(heart ? 1 : 99000);
  const links = vertices(heart ? 1 : 7200);
  const sparks = vertices(heart ? 7000 : 9000);
  const surf = [];
  let flower = null;

  function put(arr, p, c, v, seed, flag) {
    if (flower) {
      // Keep each cup attached to its own stem while its petals open.
      if (flag) p = add(p, v);
      const q = sub(p, flower.c);
      const axis = flower.axis;
      const h = dot(q, axis);
      const amount = .37 + .53 * smooth(.38, 1.02, h / flower.L);
      const along = h * (amount + .07);
      v = [
        along * axis[0] - amount * q[0],
        along * axis[1] - amount * q[1],
        along * axis[2] - amount * q[2]
      ];
      flag = -1 - flower.delay;
    }

    if (arr.count * 11 >= arr.values.length) {
      const larger = new Float32Array(arr.values.length * 2);
      larger.set(arr.values);
      arr.values = larger;
    }

    const i = arr.count++ * 11;
    const b = arr.values;
    b[i] = p[0];     b[i + 1] = p[1]; b[i + 2] = p[2];
    b[i + 3] = c[0]; b[i + 4] = c[1]; b[i + 5] = c[2];
    b[i + 6] = v[0]; b[i + 7] = v[1]; b[i + 8] = v[2];
    b[i + 9] = seed; b[i + 10] = flag;
  }

  function frame(center, axis) {
    const Z = norm(axis);
    let X = cross([0, 1, 0], Z);
    if (Math.hypot(...X) < 1e-3) X = [1, 0, 0];
    X = norm(X);
    const Y = cross(Z, X);
    return {
      pt: p => [0, 1, 2].map(i => center[i] + X[i] * p[0] + Y[i] * p[1] + Z[i] * p[2]),
      dir: p => [0, 1, 2].map(i => X[i] * p[0] + Y[i] * p[1] + Z[i] * p[2])
    };
  }

  function addConnections(count = 5000) {
    const bins = new Map();
    const bh = 0.022;
    surf.forEach((p, i) => {
      const k = Math.floor(p[1] / bh);
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(i);
    });

    let made = 0;
    let guard = 0;
    while (made < count && guard++ < 200000) {
      const a = surf[(rand() * surf.length) | 0];
      const row = bins.get(Math.floor(a[1] / bh) + ((rand() * 3) | 0) - 1);
      if (!row) continue;
      const b = surf[row[(rand() * row.length) | 0]];
      const dx = Math.abs(a[0] - b[0]);
      if (dx < 0.24 || dx > 1.4) continue;
      const z = Math.min(a[2], b[2]) - rnd(0.22, 0.54);
      const g = rnd(0.3, 0.85);
      const col = [g * .72, g * .45, g];
      put(links, [a[0], a[1], z], col, [0, 0, 0], rand(), 0);
      put(links, [b[0], b[1], z], col, [0, 0, 0], rand(), 0);
      made++;
    }
  }

  const { sin, cos, abs, pow, PI, sqrt } = Math;
  const zero = [0, 0, 0];
  function mul(c, x) { return c.map(v => v * x); }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function strand(at, n, col, flicker = 0.36) {
    let prev = at(0);
    const r = rand();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p = at(t);
      const c = mul(col, 1 - rand() * flicker);
      put(lines, prev, c, zero, r, 0);
      put(lines, p, c, zero, r, 0);
      prev = p;
    }
  }

  // Each stem narrows toward the cut and bends through the same binding.
  function stem(f, i) {
    const dir = norm(f.a);
    const th = i * 2.4;
    const waist = [.085 * cos(th), -1.76, -.10 + .085 * sin(th)];
    const d = sub(f.c, waist);
    const neck = sub(f.c, mul(dir, .62));
    const low = add(waist, [.24 * d[0], .81, .21 * d[2]]);
    const at = t => t < 0 ? add(waist, mul(sub(low, waist), t)) : bez(waist, low, neck, f.c, t);
    const end = rnd(-.99, -.69);

    for (let j = 0; j < 3500; j++) {
      const t = rnd(-.25, 1);
      const a = rnd(0, TAU);
      const c = at(t < 0 ? -4 * t * end : t);
      const ny = sin(a);
      const nx = cos(a);
      const r = (.034 - .006 * cos(PI * t)) * rnd(.93, 1.02);
      const p = add(c, [nx * r, 0, ny * r]);
      const light = .56 - .27 * nx + .19 * ny + .06 * sin(a * 8);
      let col = mix3([.038, .114, .118], [.56, .84, .49], clamp(light));
      put(points, p, mul(col, rnd(.65, 1.07)), zero, rand(), 0);
      if (j % 40 === 0) surf.push(p);
    }
    strand(t => add(at(end + (1 - end) * t), [-.019, 0, .025]), 54, [.51, .79, .53], .45);
  }

  // A folded, tapered leaf with a curling tip and lengthwise veins.
  function leaf(base, ctrl1, ctrl2, tip, width, roll, curve) {
    function pos(u, v) {
      const center = bez(base, ctrl1, ctrl2, tip, u);
      const tangent = norm(sub(bez(base, ctrl1, ctrl2, tip, u + .001), center));
      const side = norm(cross(tangent, [0, 0, 1]));
      const front = norm(cross(side, tangent));
      const r = width * pow(Math.max(0, sin(PI * pow(u, .81))), .93);
      const ang = roll + curve * u;
      const x = r * v;
      const z = r * (.37 * abs(v) + .10 * v * v + .065 * sin(4 * u + 2 * v));
      return add(center, add(mul(side, x * cos(ang) - z * sin(ang)), mul(front, x * sin(ang) + z * cos(ang))));
    }

    for (let i = 0; i < 8750; i++) {
      const u = rand();
      const v = rnd(-1, 1);
      const w = abs(v);
      const p = pos(u, v);
      let h = (.49 + .28 * sin(4 * u + roll + v * .8) + .12 * sin(13 * v + u) + .07 * sin(38 * v)) * (v < 0 ? .71 : 1);
      let col = mix3([.025, .122, .119], [.33, .69, .455], clamp(h));
      col = mix3(col, [.62, .87, .54], .35 * smooth(.94, 1, w) + .46 * (1 - smooth(.0, .055, w)) + .13 * u);
      put(points, p, mul(col, (.6 + .4 * u) * rnd(.74, 1.28)), zero, rand(), 0);
      if (i % 35 === 0) surf.push(p);
    }

    for (const v of [-1, -.6, 0, .55, 1]) {
      strand(t => pos(t, v), 66, abs(v) === 1 ? [.42, .77, .55] : [.34, .58, .37]);
    }
  }

  // Petals are arranged in two overlapping whorls of three. The seed
  // anchors the hue, venation, rolling lip and fine flecks of a single petal.
  function* tulip(f) {
    const { c, a, L, open, tone, base } = f;
    const fr = frame(c, a);
    const colors = [
      [[.23, .035, .51], [.65, .28, 1], [.89, .79, 1]],
      [[.33, .056, .57], [.77, .39, 1], [.94, .85, 1]],
      [[.19, .032, .47], [.57, .23, .99], [.84, .73, 1]],
      [[.29, .10, .58], [.73, .51, 1], [.95, .90, 1]]
    ][tone];

    for (let k = 0; k < 6; k++) {
      const outer = k < 3;
      const az = base + k * TAU / 3 + (outer ? 0 : PI / 3) + rnd(-.09, .09);
      const rise = rnd(.965, 1.048) * (outer ? .95 : 1.018);
      const twist = rnd(-.28, .28);
      const curl = rnd(-.025, .048);
      const bias = rnd(-.075, .075);
      const phase = rnd(0, TAU);
      const widthScale = rnd(.96, 1.04);
      const spread = clamp(open + rnd(-.12, .13));

      function petal(u, v) {
        const edge = v * v;
        const sinU = Math.max(0, sin(PI * u));
        const high = smooth(.56, 1, u);
        const shoulder = pow(sinU, .59);
        const arc = (1.30 + .14 * sinU - .27 * high) * widthScale;
        const theta = az + v * arc + twist * u + .06 * sin(phase + 5 * u) * u;
        const wrap = outer ? 1 : .83;
        const radius = wrap * (
          (.33 + .112 * spread) * pow(sin(PI * pow(u, .84) * .935), .65) +
          (.042 + .15 * spread) * u * u +
          .050 * (1 - u) +
          (.018 + .115 * spread + curl) * pow(u, 8)
        );
        const flute = (.009 * sin(v * 12 + u * 2 + phase) + .004 * cos(v * 24 + u * 2) + .003 * sin(v * 41 + phase)) * shoulder;
        const r = L * (radius * (1 - .24 * edge) + flute + .010 * sin(phase + v * 8) * high + .044 * v * u);
        const z = L * (
          rise * u -
          (.107 * edge + .155 * edge * edge) * u * u +
          high * (bias * v + .015 * sin(phase + 6 * v) + .006 * sin(phase + 11 * v)) +
          .048 * edge * (1 - u)
        );
        return fr.pt([cos(theta) * r, sin(theta) * r, z]);
      }

      const n = Math.round((outer ? 5150 : 3670) * L * L * (L < .45 ? .68 : 1));
      for (let i = 0; i < n; i++) {
        const u = pow(rand(), .8);
        const v = rnd(-1, 1);
        const av = abs(v);
        const p = petal(u, v);
        const normal = norm(cross(sub(petal(u, v + .003), p), sub(petal(u + .003, v), p)));
        const light = .5 + .5 * dot(normal, LIGHT);
        const veins = .04 * cos(v * 36 + sin(u * 4 + phase)) + .027 * sin(v * 87 + phase + u * 2) + .046 * cos(v * 11 + u + phase);
        const shoulder = smooth(0, .72, u);
        const lip = Math.max(smooth(.84, 1, u), smooth(.83, 1, av));
        let tint = mix3(colors[0], colors[1], clamp(.11 + .7 * shoulder + .15 * light + veins));
        tint = mix3(tint, colors[2], clamp(.47 * smooth(.63, 1, u) + .46 * lip + .12 * light + veins));
        const sh = (outer ? 1 : .80) * (.45 + .70 * light + .17 * lip) * (.74 + .26 * shoulder) * rnd(.82, 1.15);
        tint = mul(tint, sh);
        if (rand() < .055) tint = mix3(tint, colors[2], rnd(.35, .83));
        put(points, p, cap(tint), zero, rand(), 0);
        if (i % 21 === 0) surf.push(p);
      }

      for (const v of [-1, 1]) strand(u => petal(u, v), 46, mul(colors[2], .83), .18);
      strand(u => petal(1, 2 * u - 1), 64, mix3(colors[2], [.98, .95, 1], .43), .13);
      for (let j = 0; j < 8; j++) {
        const v = rnd(-.95, .95);
        strand(u => petal(.08 + .92 * u, v), 29, mul(colors[2], .59), .42);
      }

      // Light-catching particles along each rim.
      for (let i = 0; i < 106; i++) {
        const u = rand() < .69 ? 1 : rnd(.39, 1);
        const v = u === 1 ? rnd(-1, 1) : (rand() > .5 ? 1 : -1);
        const p = petal(u, v);
        const vec = mul(norm(add(norm(sub(p, c)), [rnd(-1.5, 1.5), rnd(-1.5, .8), rnd(-1.5, 1.5)])), L * rnd(.008, .043));
        const seed = rand();
        put(lines, p, colors[2], vec, seed, 0);
        put(lines, p, colors[1], vec, seed, 1);
      }
      yield;
    }

    for (let j = 0; j < 6; j++) {
      const angle = base + j * TAU / 6;
      for (let i = 0; i < 112; i++) {
        const u = rand();
        const w = L * (.064 * u + rnd(-.01, .01));
        put(points, fr.pt([cos(angle) * w, sin(angle) * w, L * (.08 + .39 * u)]), u > .86 ? [.98, .74, .4] : [.77, .57, .94], zero, rand(), 0);
      }
    }
  }

  function bow() {
    // Ribbon loops and loose ends are strips of silk with a rolling edge.
    const knot = [0, -1.76, .062];
    const violet = [.32, .13, .64];
    const lavender = [.87, .78, 1];
    const edge = [.94, .88, 1];

    function silk(a, b, c, d, width, tilt, twist, light, n) {
      const at = t => bez(a, b, c, d, t);
      function pos(t, v) {
        const p = at(t);
        const angle = tilt + t * twist;
        const dir = norm(cross(sub(at(t + .001), p), [0, 0, 1]));
        const w = width * (.62 + .38 * sin(PI * t));
        const q = add(p, mul(dir, v * w * cos(angle)));
        q[2] += v * w * sin(angle) + .12 * w * sin(v * 5);
        return add(knot, q);
      }

      for (let i = 0; i < n; i++) {
        const t = rand();
        const v = rnd(-1, 1);
        const p = pos(t, v);
        const glint = pow(.5 + .5 * cos(tilt * 2 + twist * 2 * t + v * .52), 3);
        const col = mix3(violet, lavender, clamp(.19 + .66 * glint + .14 * v + .31 * pow(abs(v), 10)));
        put(points, p, mul(col, light * rnd(.71, 1.13)), zero, rand(), 0);
      }

      for (const v of [-1, 1]) strand(t => pos(t, v), 42, mul(edge, light));
    }

    silk(zero, [-.39, -.10, .13], [-.33, -.48, .07], [-.65, -.58, .14], .073, .1, 3.8, 1, 1750);
    silk(zero, [.16, -.34, .15], [.54, -.34, .18], [.44, -.77, .24], .075, .9, 3.3, 1, 1750);
    silk(zero, [-.29, .35, .07], [-.74, .35, .02], [-.63, .08, .04], .073, -1, 2.3, .97, 1800);
    silk([-.63, .08, .04], [-.57, -.11, .08], [-.27, -.03, .12], zero, .07, 1.3, -2.3, .78, 1560);
    silk(zero, [.21, .23, .12], [.72, .38, .06], [.62, .1, .09], .073, .5, -2.1, 1, 1800);
    silk([.62, .1, .09], [.56, -.06, .15], [.18, -.04, .13], zero, .075, -1.6, 2.25, .83, 1560);

    for (let i = 0; i < 1300; i++) {
      const u = rnd(-1, 1);
      const v = rnd(0, TAU);
      const r = sqrt(1 - u * u);
      const p = add(knot, [.119 * r * cos(v), .086 * u, .079 * r * sin(v) + .062]);
      put(points, p, mix3(violet, lavender, clamp(.58 + .33 * u - .25 * cos(v) + .1 * sin(v * 6))), zero, rand(), 0);
    }
  }

  function* buildBouquet() {
    const flowers = [
      { c: [-.15, 1.17, -.29], a: [-.13, 1, .27], L: 1.14, open: .44, tone: 0, base: 1.5 },
      { c: [.70, .94, -.44],   a: [.26, 1, .08],  L: 1.01, open: .06, tone: 3, base: .15 },
      { c: [-1.01, .61, -.24], a: [-.37, 1, .24], L: 1.07, open: .59, tone: 1, base: 2.7 },
      { c: [1.21, .22, -.09],  a: [.48, 1, .34],  L: .96,  open: .46, tone: 0, base: 2.5 },
      { c: [.12, .25, .46],    a: [.14, 1, .52],  L: 1.09, open: .76, tone: 1, base: 2.6 },
      { c: [-.58, -.16, .53],  a: [-.30, 1, .49], L: 1.02, open: .61, tone: 3, base: .63 },
      { c: [.67, -.43, .52],   a: [.39, 1, .51],  L: .98,  open: .54, tone: 2, base: 1.84 }
    ];

    for (const [i, f] of flowers.entries()) {
      stem(f);
      yield;
    }
    for (const [i, f] of flowers.entries()) {
      flower = {
        c: f.c,
        axis: norm(f.a),
        L: f.L,
        delay: [.075, .14, .034, .089, 0, .053, .12][i]
      };
      yield* tulip(f);
    }
    flower = null;

    const foot = [0, -1.75, -.13];
    leaf(foot, [-.65, -.51, -.48], [-.36, 1.35, -.47], [-.98, 2.04, -.55], .173, .66, -1.27);
    yield;
    leaf(foot, [.68, -.89, -.6],   [1.14, .80, -.65],  [1.59, 1.73, -.51], .17,  .13, 1.7);
    yield;
    leaf(foot, [-1.14, -.72, -.39],[-1.67, .04, -.32], [-1.82, 1.03, -.21], .22,  .48, -1.48);
    yield;
    leaf(foot, [1.04, -.60, -.12], [1.83, -.66, .10],  [1.98, .30, .16],   .18,  -.6, 1.62);
    yield;
    leaf(foot, [-.33, -.80, .08],  [-1.45, -.86, .18], [-1.71, .13, .41],  .26,  -.42, 1.89);
    yield;
    leaf(foot, [.44, -.90, .13],   [.20, -.32, .10],   [-.21, .72, .26],   .155, -.88, 1.32);
    yield;
    leaf(foot, [-.58, -1.36, .06], [-1.04, -1.03, .28],[-1.52, -1.34, .44],.14,  .23, 1.72);
    yield;
    leaf(foot, [.20, -1.39, .12],  [.93, -.64, .48],   [1.50, -.77, .66],  .151, -.21, -1.25);
    yield;

    bow();
    addConnections(3500);
  }

  function buildHeart() {
    for (let i = 0; i < 45500; i++) {
      const a = rand() * TAU;
      const b = rand() * TAU;
      const r = 2.04;
      const rr = rand() ** 2.5;
      const d = 1 + rnd(-.1, .15) * rr - (rand() < .14 ? rand() * .5 : 0);
      const x = r * d * sin(a) ** 3;
      const y = r * d * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)) / 16;
      const p = [x + .055, y + .17, rnd(-.16, .16) + rr * sin(b) * .39];
      const hue = mix3([.53, .095, .99], [.91, .75, 1], rand() ** 2);
      const color = mul(hue, rnd(.42, 1.25));
      put(points, p, color, zero, rand(), 0);
      if (i % 9 === 0) put(sparks, p, hue, zero, rand(), 0);
    }
  }

  if (heart) {
    buildHeart();
  } else {
    yield* buildBouquet();
    // Pick luminous petal points for the soft glow pass.
    const p = points.values;
    for (let i = 0; i < points.count * 11; i += 11) {
      if (p[i + 9] > .94 && p[i + 5] > .82 && p[i + 3] > .56) {
        if (sparks.count * 11 === sparks.values.length) break;
        sparks.values.set(p.subarray(i, i + 11), sparks.count++ * 11);
      }
    }
  }
  return { points, lines, links, sparks };
}
