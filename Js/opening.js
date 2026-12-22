'use strict';

// Draw the unfolding box in front of the selected gift. The clock belongs
// to this overlay only. Removing the overlay never starts the gift a second time.
function createOpening(screen, gifts, motion) {
  const { TAU, clamp, smooth, bez } = CardMath;
  const { sin, cos, abs, pow, sqrt, PI } = Math;
  const card = screen.firstElementChild;
  const pen = card.getContext('2d');
  const easeOut = u => 1 - (1 - clamp(u)) ** 3;
  const mix = (a, b, t) => a + (b - a) * t;

  let seed = 98557;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  const cols = 157;
  const rows = 87;
  const cx = 78;
  const cy = 43;
  const sx = 25;
  const sy = 15;
  const depth = new Float32Array(cols * rows);
  const ink = new Uint16Array(cols * rows);
  const speck = Float32Array.from(depth, random);
  const glyphs = '.:+*ox%#8@MW=~-▉';
  const colors = [
    ...gifts.map(gift => gift.paper),
    ...gifts.map(gift => gift.ribbon),
    [196, 167, 251], [235, 219, 255], [184, 117, 255], [255, 249, 237],
    [68, 42, 107], [138, 57, 243], [135, 219, 255], [255, 207, 121], [142, 255, 209]
  ];

  const sheet = document.createElement('canvas');
  const type = sheet.getContext('2d');
  const gw = 16;
  const gh = 26;
  const n = glyphs.length;
  const hues = 16;

  // Preprint levels of the same characters for shading around folds and seams.
  function print() {
    sheet.width = 2 * n * gw;
    sheet.height = colors.length * hues / 2 * gh;
    type.textBaseline = 'middle';
    type.textAlign = 'center';
    type.font = 'bold 25px monospace';
    colors.forEach((color, index) => {
      for (let l = 0; l < hues; l++) {
        const v = l / 12;
        type.fillStyle = 'rgb(' + color.map(c => Math.round(Math.min(255, c * v + Math.max(0, v - 1) * 310))).join(',') + ')';
        for (let k = 0; k < n; k++) {
          type.fillText(glyphs[k], (k + n * (l % 2) + .5) * gw, (Math.floor((index * hues + l) / 2) + .49) * gh);
        }
      }
    });
  }

  const light = document.createElement('canvas');
  light.width = light.height = 192;
  const lp = light.getContext('2d');
  const glow = lp.createRadialGradient(96, 96, 0, 96, 96, 96);
  glow.addColorStop(0, '#c289ff');
  glow.addColorStop(.32, '#a04aff80');
  glow.addColorStop(1, '#7012e800');
  lp.fillStyle = glow;
  lp.fillRect(0, 0, 192, 192);

  const stars = Array.from({ length: 134 }, () => ({ x: random(), y: random(), size: random(), phase: random() * TAU }));
  const shower = Array.from({ length: 810 }, () => {
    const a = random() * TAU;
    const v = .55 + random() * 2.55;
    return {
      x: 2 * random() - 1,
      z: 2 * random() - 1,
      vx: v * cos(a),
      vz: v * sin(a),
      vy: 3.1 + random() * 3.98,
      lag: random() * .135,
      spin: random() * TAU,
      color: [0, 3, 4, 6, 8, 9, 11, 12, 13, 14][Math.floor(random() * 10)],
      ch: 2 + Math.floor(random() * 8)
    };
  });

  let printed = false;
  let w, h, ratio, scale, X, Y;
  let boxColor, ribbonColor, source;
  let job = null;
  let lastFrame = 0, elapsed = 0;
  let withTeddy, openingDuration;

  function size() {
    w = screen.clientWidth;
    h = screen.clientHeight;
    ratio = Math.min(2.5, devicePixelRatio || 1, 2400 / Math.max(w, h));
    card.width = Math.round(w * ratio);
    card.height = Math.round(h * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function stamp(x, y, id, sw, sh) {
    id--;
    pen.drawImage(sheet, id % (2 * n) * gw, Math.floor(id / (2 * n)) * gh, gw, gh, x - sw / 2, y - sh / 2, sw, sh);
  }

  function halo(x, y, r, a) {
    pen.globalAlpha = a;
    pen.drawImage(light, X + scale * (x - r), Y - scale * (y + r), scale * r * 2, scale * r * 2);
    pen.globalAlpha = 1;
  }

  function code(c, l, k) {
    return 1 + (c * hues + clamp(Math.round(l), 1, 15)) * n + k;
  }

  function set(i, d, c, l, k) {
    if (depth[i] > d) return;
    depth[i] = d;
    const a = speck[i];
    ink[i] = code(c, l + (a - .5) * 1.45, k == null ? clamp(Math.floor(3 + l * .37 + a * 3.8), 2, 11) : k);
  }

  // Invert the projected basis of a panel, so sloping faces have no gaps.
  function panel(a, b, c, side, exposed, bright) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2];
    const det = dx * ey - dy * ex;
    if (abs(det) < .007) return;
    const left = Math.max(0, Math.floor(cx + sx * (a[0] + Math.min(0, dx) + Math.min(0, ex))));
    const right = Math.min(cols - 1, Math.ceil(cx + sx * (a[0] + Math.max(0, dx) + Math.max(0, ex))));
    const top = Math.max(0, Math.floor(cy - sy * (a[1] + Math.max(0, dy) + Math.max(0, ey))));
    const end = Math.min(rows - 1, Math.ceil(cy - sy * (a[1] + Math.min(0, dy) + Math.min(0, ey))));

    for (let j = top; j <= end; j++) {
      for (let i = left; i <= right; i++) {
        const x = (i - cx) / sx - a[0];
        const y = (cy - j) / sy - a[1];
        const s = (x * ey - y * ex) / det;
        const t = (y * dx - x * dy) / det;
        if (s < -.006 || s > 1.006 || t < -.006 || t > 1.006) continue;
        const p = j * cols + i;
        const z = a[2] + dz * s + ez * t;
        if (depth[p] > z) continue;
        const f = abs(s - .5);
        const g = abs(t - .5);
        const stripe = side === 4 ? Math.min(f, g) : f;
        const edge = Math.max(f, g) > .481;
        const silk = stripe < .102;
        const base = silk ? 11.3 + 1.6 * cos(stripe * 55) : 8.8 + bright + 1.35 * t + .8 * sin(s * PI);
        const l = (base + (edge ? 2.4 : 0) + (silk && stripe > .086 ? 1.2 : 0)) * (1 - .31 * exposed);
        set(p, z, silk ? ribbonColor : boxColor, l, edge ? 9 : silk ? 8 : 6 + (speck[p] * 4 | 0));
      }
    }
  }

  function parcel(t, fall) {
    const rot = .49 + .31 * easeOut(t / .82) + .034 * sin(3 * t) * (1 - fall);
    const pitch = .415 - .081 * fall;
    const cr = cos(rot), sr = sin(rot), cp = cos(pitch), sp = sin(pitch);
    const y0 = -1.26 - .19 * fall;
    const height = 1.78;

    function project(x, y, z) {
      const d = z * cr - x * sr;
      return [x * cr + z * sr, y * cp - d * sp, d * cp + y * sp];
    }

    panel(project(-1, y0, -1), project(1, y0, -1), project(-1, y0, 1), 5, 1, -3);
    for (let q = 0; q < 4; q++) {
      const nx = [0, 1, 0, -1][q];
      const nz = [1, 0, -1, 0][q];
      const a = smooth(1.34 + .036 * q, 2.04 + .036 * q, t);
      const b = Math.max(0, t - 2.04 - .036 * q);
      const theta = a * PI / 2 - .115 * abs(sin(15 * b)) * Math.exp(-b * 5.5);
      function corner(s, k) {
        const r = 1 + k * sin(theta) * height;
        return project(nx * r + nz * s, y0 + k * cos(theta) * height, nz * r - nx * s);
      }
      panel(corner(-1, 0), corner(1, 0), corner(-1, 1), q, a, [-1.8, -2, -2, .55][q]);
    }

    if (t < 1.345) {
      const cap = y0 + height + .005;
      panel(project(-1, cap, -1), project(1, cap, -1), project(-1, cap, 1), 4, 0, 1.8);
    }
  }

  // Both ribbon loops tighten, then the free ends pull away from the knot.
  function bow(t) {
    if (t > 1.32) return;
    const pull = smooth(.52, 1.16, t);
    const fly = smooth(.87, 1.31, t);
    const stretch = smooth(.39, .9, t);
    const base = .51 + .09 * sin(PI * pull);

    function strip(a, b, c, d, width, shade) {
      let last = a;
      for (let j = 1; j <= 100; j++) {
        const f = j * .01;
        const pt = bez(a, b, c, d, f);
        const vx = pt[0] - last[0];
        const vy = pt[1] - last[1];
        const len = Math.hypot(vx, vy) || 1;
        const radius = width * (.7 + .3 * sin(f * PI)) * (1 - .73 * fly);
        for (let k = -6; k <= 6; k++) {
          const u = k / 6;
          const r = u * radius;
          const x = Math.round(cx + sx * (pt[0] + vy / len * r));
          const y = Math.round(cy - sy * (pt[1] - vx / len * r));
          if (x >= 0 && x < cols && y >= 0 && y < rows) {
            set(x + y * cols, pt[2], ribbonColor, shade + 1.7 * cos(f * TAU + u) + abs(u), 8);
          }
        }
        last = pt;
      }
    }

    for (const s of [-1, 1]) {
      const at = (x, y, z) => [s * (x + fly * 3.28), base + y + .13 * fly, z];
      const loop = (x, y, z) => at(x * (1 - .91 * pull), y * (1 - .85 * pull), z);
      const far = .96 + stretch * 1.44;
      strip(
        at(0, 0, 1),
        at(far * .43, -.19 + .22 * stretch, 1),
        at(far * .86, -.24 + .6 * stretch, 1),
        at(far, -.58 + .82 * stretch + .16 * sin(t * 11) * stretch, 1),
        .116,
        10.1
      );
      if (pull < .99) {
        strip(loop(0, 0, 1.12), loop(.27, .83, 1.13), loop(1.28, 1.43, 1.16), loop(1.19, .63, 1.21), .168, 12);
        strip(loop(1.19, .63, 1.21), loop(1.08, .17, 1.23), loop(.47, .23, 1.29), loop(0, 0, 1.34), .17, 10.8);
      }
    }
    if (pull < .98) ellipsoid(0, base + .06, 1.6, .26 * (1 - pull), .21 * (1 - pull), .11, ribbonColor, 1);
  }

  // Depth-tested ellipsoids give the plush a rounded silhouette and soft pile.
  function ellipsoid(x, y, z, rx, ry, rz, color, lightness = 0, angle = 0) {
    const m = Math.max(rx, ry);
    const ca = cos(angle);
    const sa = sin(angle);
    const left = Math.max(0, Math.floor(cx + (x - m) * sx));
    const right = Math.min(cols - 1, cx + (x + m) * sx);
    const top = Math.max(0, Math.floor(cy - (y + m) * sy));
    const end = Math.min(rows - 1, cy - (y - m) * sy);

    for (let j = top; j <= end; j++) {
      for (let i = left; i <= right; i++) {
        const dx = (i - cx) / sx - x;
        const dy = (cy - j) / sy - y;
        const u = (dx * ca + dy * sa) / rx;
        const v = (dy * ca - dx * sa) / ry;
        const r = 1 - u * u - v * v;
        if (r < 0) continue;
        const k = j * cols + i;
        const q = sqrt(r);
        const lit = 6.6 + lightness + 4.8 * q + 1.32 * v - 1.36 * u + .55 * sin(9 * u + 3 * v) + 1.7 * (r < .09);
        set(k, z + q * rz, color, lit, color === 10 ? 9 : null);
      }
    }
  }

  const stitching = [
    '11110 01110 11111 10001',
    '10001 10001 00100 11001',
    '10001 10001 00100 11001',
    '11110 11111 00100 10101',
    '10100 10001 00100 10011',
    '10010 10001 00100 10011',
    '10001 10001 11111 10001'
  ];

  function teddy(t) {
    if (t < 1.59) return;
    const s = smooth(1.59, 2.39, t);
    const b = Math.max(0, t - 2.31);
    const spring = .094 * sin(b * 9) * Math.exp(-b * 3.85);
    const k = .19 + .81 * s + spring;
    const Y0 = -1.27 + 1.27 * k + .022 * sin(4 * b);
    const body = (x, y, z, rx, ry, rz, c, l, a) => ellipsoid(x * k, Y0 + y * k, z, rx * k, ry * k, rz, c, l, a);
    body(0, -.45, .46, 1.07, 1.07, .42, 6, -1);

    const tilt = .09 * sin(3 * b - .32);
    const bob = .033 * cos(4.6 * b);
    const head = (x, y, z, rx, ry, rz, c, l = 0, angle = 0) => {
      const v = y - 1.09;
      body(x * cos(tilt) - v * sin(tilt), 1.09 + v * cos(tilt) + x * sin(tilt) + bob, z, rx, ry, rz, c, l, angle + tilt);
    };

    for (const d of [-1, 1]) {
      head(d * .845, 1.72, .64, .395, .395, .25, 6, -.25);
      head(d * .848, 1.71, .88, .243, .235, .12, 7, -.7);
      head(d * .84, 1.7, .995, .184, .173, .038, 8, -.6);
    }
    head(0, 1.055, 1, 1.105, .919, .56, 6, .07);

    for (const d of [-1, 1]) {
      const blink = 1 - .81 * Math.exp(-((b - .7) ** 2) / .00195);
      head(d * .393, 1.164, 1.61, .108, .124 * blink, .07, 10, -6);
      if (blink > .62) head(d * .393 - .022, 1.206, 1.7, .043, .042, .02, 9, 2);
      head(d * .622, .92, 1.59, .154, .074, .03, 8, .3);
      body(d * .881, -.975, 1.2, .51, .551, .34, 6, .1, d * .26);
      body(d * .935, -1, 1.52, .346, .381, .11, 7, 0, d * .26);
      body(d * .955, -1.09, 1.64, .182, .158, .03, 8, -.4);
      for (let i = -1; i <= 1; i++) body(d * .898 + i * .117, -.837 - i * i * .044, 1.65, .051, .064, .03, 8, 0);
      body(d * 1.048, -.188, 1.33, .355, .601, .24, 6, -.52, d * .38);
    }

    head(0, .838, 1.6, .438, .316, .18, 9, .04);
    head(0, .949, 1.81, .152, .099, .08, 10, -4.45);
    head(-.044, .985, 1.92, .042, .027, .01, 7, 1);
    head(0, .804, 1.83, .026, .083, .03, 10, -4.7);

    for (const d of [-1, 1]) {
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        head(d * .196 * u, .755 - .062 * sin(u * PI) + .035 * u, 1.84, .033, .032, .02, 10, -3.8);
      }
    }

    // A padded heart with the recipient's name in tiny cream stitches.
    const beat = k * (1 + .034 * sin(6 * b));
    const mx = .99 * beat;
    const my = .965 * beat;
    const heartY = Y0 - .24 * k;

    for (let j = 0; j < rows; j++) {
      const v = ((cy - j) / sy - heartY) / my;
      if (abs(v) > 1.1) continue;
      for (let i = 0; i < cols; i++) {
        const u = (i - cx) / sx / mx;
        const ax = abs(u);
        if (ax > 1.03) continue;
        const q = 1 - u * u - (v * 1.17 - .68 * pow(ax, .46) + .275) ** 2;
        if (q < 0) continue;
        const l = 7.9 + 4.22 * sqrt(q) + 2 * v - u;
        const underText = abs(i - cx) < 14 && abs(v - .078) < .34;
        set(i + j * cols, 1.93 + .31 * q, 11, underText ? l * .73 : q < .098 ? 13.1 : l);
      }
    }

    if (s > .9) {
      for (let j = 0; j < 7; j++) {
        for (let i = 0; i < 23; i++) {
          if (stitching[j][i] === '1') {
            const row = cy - Math.round((heartY + .078) * sy) + j - 3;
            set(row * cols + cx + i - 11, 2.34, 9, 15, n - 1);
          }
        }
      }
    }

    for (const d of [-1, 1]) {
      body(d * 1.028, -.196, 2.27, .244, .341, .147, 6, .56, -d * .28);
    }
  }

  function confetti(t, front, opacity) {
    const age = t - 1.34;
    if (age < 0) return;
    const size = scale / sx;
    for (const p of shower) {
      const u = Math.max(0, age - p.lag);
      const z = p.z + p.vz * u;
      if ((z > .89) !== front) continue;
      const x = p.x + p.vx * (u - .16 * u * u) + .105 * sin(7 * u + p.spin) * u;
      const y = .452 - .395 * p.z + p.vy * u - 3.76 * u * u + .09 * sin(p.spin + 6 * u) * u;
      const bright = .5 + .5 * cos(p.spin + u * 9);
      const radius = size * (.76 + .48 * bright);
      pen.globalAlpha = opacity * (front ? .98 : .81) * (1 - .55 * smooth(.73, 1.6, u));
      stamp(X + scale * x, Y - scale * y, code(p.color, 10 + bright * 4, p.ch), radius, radius * 1.52);
    }
    pen.globalAlpha = 1;
  }

  function paint(t) {
    const approach = easeOut(t / .41);
    const fall = smooth(1.27, 2.12, t);
    const dissolve = smooth(openingDuration - .51, openingDuration, t);
    const span = Math.min(w / 5.96, h / 5.22, 167);
    scale = mix(source.width / 3.9, span * (1.18 - .18 * fall), approach);
    X = mix(source.left + source.width / 2, w * .5, approach);
    Y = mix(source.top + source.height / 2, h * .5, approach);

    screen.style.opacity = String(smooth(0, .18, t));

    pen.clearRect(0, 0, w, h);
    pen.globalAlpha = 1 - smooth(job.revealAt, job.revealAt + .22, t);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, w, h);
    pen.globalAlpha = 1;
    const size = Math.min(w, h, 860);
    for (const p of stars) {
      const r = (.002 + .005 * p.size) * size;
      pen.globalAlpha = (.27 + .32 * p.size + .18 * sin(t * 2 + p.phase)) * (1 - dissolve);
      stamp(p.x * w, ((p.y + .014 * t) % 1) * h, code(p.size < .57 ? 7 : 9, 12, p.size > .84 ? 3 : 0), r, r * 1.6);
    }

    pen.globalAlpha = 1;
    depth.fill(-100);
    ink.fill(0);
    parcel(t, fall);
    bow(t);
    if (withTeddy) teddy(t);
    halo(0, 0, 2.48, (.15 + .2 * Math.exp(-((t - 1.64) ** 2) * 11)) * (1 - dissolve));
    confetti(t, false, 1 - dissolve);

    const width = scale / sx * 1.076;
    const height = scale / sy * 1.038;
    for (let i = 0; i < ink.length; i++) {
      if (ink[i]) {
        const a = speck[i];
        const out = clamp(dissolve * 1.62 - a * .62);
        const x = (i % cols - cx) / sx;
        const y = (cy - Math.floor(i / cols)) / sy;
        if (out > 0) pen.globalAlpha = 1 - out;
        stamp(
          X + scale * (x + out * (.38 * x + sin(83 * a) * .43)),
          Y - scale * (y + out * (.7 + cos(56 * a) * .88)),
          ink[i],
          width,
          height
        );
        if (out > 0) pen.globalAlpha = 1;
      }
    }

    confetti(t, true, 1 - dissolve);
    halo(0, -.24, 1.49, fall * (1 - dissolve) * (.12 + .04 * sin(6 * t)));
  }

  // The bouquet starts behind the falling panels. Skip, normal completion,
  // and resize all use this same one-way transition.
  function reveal() {
    if (job.revealed) return;
    job.revealed = true;
    job.onReveal();
  }

  function finish(cancel = false) {
    if (!job) return;
    const { onFinish, onCancel } = job;
    screen.hidden = true;
    card.width = card.height = 1;
    if (!cancel) reveal();
    job = null;
    if (cancel) onCancel();
    else onFinish();
  }

  const poses = [.48, .89, 1.26, 1.79, 2.29, 2.83, 3.44];
  function frame(now) {
    if (!job || document.hidden) return;
    if (!lastFrame) lastFrame = now;
    const dt = now - lastFrame;
    if (dt < 16) return;
    lastFrame = now;
    const target = elapsed + dt / 1000;
    const nextPose = poses.find(pose => pose > elapsed + .08) ?? Infinity;
    elapsed = target > nextPose + .16 ? nextPose : target;
    if (elapsed >= openingDuration || motion.matches) {
      finish();
      return;
    }
    if (elapsed >= job.revealAt) reveal();
    paint(elapsed);
  }

  function start(index, bounds, callbacks) {
    if (job) return;
    const gift = gifts[index];
    withTeddy = gift.name === 'letter';
    openingDuration = withTeddy ? 4.09 : 2.52;
    const revealAt = gift.name === 'flowers' ? 1.43 : openingDuration;
    job = { ...callbacks, revealAt, revealed: false };
    if (!pen || motion.matches) {
      finish();
      return;
    }

    if (!printed) {
      print();
      printed = true;
    }
    boxColor = index;
    ribbonColor = index + gifts.length;
    source = bounds;
    screen.hidden = false;
    screen.focus({ preventScroll: true });
    size();
    elapsed = .047;
    lastFrame = performance.now();
    paint(elapsed);
  }

  screen.addEventListener('click', () => finish());
  document.addEventListener('visibilitychange', () => { lastFrame = 0; });
  window.addEventListener('resize', () => {
    if (!job) return;
    size();
    paint(elapsed);
  });
  return { start, frame, cancel: () => finish(true) };
}
