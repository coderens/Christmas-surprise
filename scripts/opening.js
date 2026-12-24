import { TAU, bezier, clamp, smooth, mix, createRandom } from './math.js';

// Draw the unfolding box in front of the selected gift. The clock belongs
// to this overlay only. Removing the overlay never starts the gift a second time.
export function createOpening(screen, gifts, motion) {
  const { sin, cos, abs, pow, sqrt, PI } = Math;
  const card = screen.firstElementChild;
  const pen = card.getContext('2d');
  const easeOut = u => 1 - (1 - clamp(u)) ** 3;
  const random = createRandom(98557);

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
    [196, 167, 251],
    [235, 219, 255],
    [184, 117, 255],
    [255, 249, 237],
    [68, 42, 107],
    [138, 57, 243],
    [135, 219, 255],
    [255, 207, 121],
    [142, 255, 209],
  ];

  // The plush gets its own colors, separate from the paper and confetti.
  const addInk = rgb => colors.push(rgb) - 1;
  const fur = addInk([206, 128, 74]);
  const honey = addInk([255, 197, 136]);
  const cheek = addInk([255, 133, 162]);
  const cream = addInk([255, 222, 177]);
  const cocoa = addInk([53, 26, 21]);
  const velvet = addInk([151, 74, 246]);
  const trim = addInk([225, 177, 255]);

  const sheet = document.createElement('canvas');
  const type = sheet.getContext('2d');
  const gw = 16;
  const gh = 26;
  const n = glyphs.length;
  const hues = 16;
  const columns = 4;

  // Preprint levels of the same characters for shading around folds and seams.
  function print() {
    sheet.width = columns * n * gw;
    sheet.height = ((colors.length * hues) / columns) * gh;
    type.textBaseline = 'middle';
    type.textAlign = 'center';
    type.font = 'bold 25px monospace';
    colors.forEach((color, index) => {
      for (let l = 0; l < hues; l++) {
        const v = l / 12;
        const highlight = index >= fur ? 94 : 310;
        const shade = color.map(c => Math.round(Math.min(255, c * v + Math.max(0, v - 1) * highlight)));
        // A soft base beneath the characters keeps the eyes and paw pads legible on phones.
        if (index >= fur) {
          const density = index === cocoa ? 0.97 : index === velvet ? 0.42 : 0.28;
          type.fillStyle = 'rgba(' + shade.join(',') + ',' + density + ')';
          type.fillRect(
            n * (l % columns) * gw,
            Math.floor((index * hues + l) / columns) * gh,
            n * gw,
            gh
          );
        }
        type.fillStyle = 'rgb(' + shade.join(',') + ')';
        for (let k = 0; k < n; k++) {
          const left = (k + n * (l % columns)) * gw;
          const top = Math.floor((index * hues + l) / columns) * gh;
          // Solid stitches for the name and eyes even if the font lacks block characters.
          if (k === n - 1) type.fillRect(left, top, gw, gh);
          else type.fillText(glyphs[k], left + 0.5 * gw, top + 0.49 * gh);
        }
      }
    });
  }

  const light = document.createElement('canvas');
  light.width = light.height = 192;
  const lp = light.getContext('2d');
  const glow = lp.createRadialGradient(96, 96, 0, 96, 96, 96);
  glow.addColorStop(0, '#c289ff');
  glow.addColorStop(0.32, '#a04aff80');
  glow.addColorStop(1, '#7012e800');
  lp.fillStyle = glow;
  lp.fillRect(0, 0, 192, 192);

  const stars = Array.from({ length: 134 }, () => ({
    x: random(),
    y: random(),
    size: random(),
    phase: random() * TAU,
  }));
  const shower = Array.from({ length: 810 }, () => {
    const a = random() * TAU;
    const v = 0.55 + random() * 2.55;
    return {
      x: 2 * random() - 1,
      z: 2 * random() - 1,
      vx: v * cos(a),
      vz: v * sin(a),
      vy: 3.1 + random() * 3.98,
      lag: random() * 0.135,
      spin: random() * TAU,
      color: [0, 3, 4, 6, 8, 9, 11, 12, 13, 14][Math.floor(random() * 10)],
      ch: 2 + Math.floor(random() * 8),
    };
  });

  let printed = false;
  let w, h, ratio, scale, X, Y;
  let boxColor, ribbonColor, source;
  let job = null;
  let lastFrame = 0,
    elapsed = 0;
  let withTeddy, openingDuration, paperLight;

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
    pen.drawImage(
      sheet,
      (id % (columns * n)) * gw,
      Math.floor(id / (columns * n)) * gh,
      gw,
      gh,
      x - sw / 2,
      y - sh / 2,
      sw,
      sh
    );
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
    ink[i] = code(
      c,
      l + (a - 0.5) * 1.45,
      k == null ? clamp(Math.floor(3 + l * 0.37 + a * 3.8), 2, 11) : k
    );
  }

  // Invert the projected basis of a panel, so sloping faces have no gaps.
  function panel(a, b, c, side, exposed, bright) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const ex = c[0] - a[0],
      ey = c[1] - a[1],
      ez = c[2] - a[2];
    const det = dx * ey - dy * ex;
    if (abs(det) < 0.007) return;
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
        if (s < -0.006 || s > 1.006 || t < -0.006 || t > 1.006) continue;
        const p = j * cols + i;
        const z = a[2] + dz * s + ez * t;
        if (depth[p] > z) continue;
        const f = abs(s - 0.5);
        const g = abs(t - 0.5);
        const stripe = side === 4 ? Math.min(f, g) : f;
        const edge = Math.max(f, g) > 0.481;
        const silk = stripe < 0.102;
        const base = silk ? 11.3 + 1.6 * cos(stripe * 55) : 8.8 + bright + 1.35 * t + 0.8 * sin(s * PI);
        const l = (base + (edge ? 2.4 : 0) + (silk && stripe > 0.086 ? 1.2 : 0)) * (1 - 0.31 * exposed);
        set(
          p,
          z,
          silk ? ribbonColor : boxColor,
          l * paperLight,
          edge ? 9 : silk ? 8 : 6 + ((speck[p] * 4) | 0)
        );
      }
    }
  }

  function parcel(t, fall) {
    paperLight = withTeddy ? 1 - 0.62 * smooth(2.1, 2.85, t) : 1;
    const rot = 0.49 + 0.31 * easeOut(t / 0.82) + 0.034 * sin(3 * t) * (1 - fall);
    const pitch = 0.415 - 0.081 * fall;
    const cr = cos(rot),
      sr = sin(rot),
      cp = cos(pitch),
      sp = sin(pitch);
    const y0 = -1.26 - 0.19 * fall;
    const height = 1.78;

    function project(x, y, z) {
      const d = z * cr - x * sr;
      return [x * cr + z * sr, y * cp - d * sp, d * cp + y * sp];
    }

    panel(project(-1, y0, -1), project(1, y0, -1), project(-1, y0, 1), 5, 1, -3);
    for (let q = 0; q < 4; q++) {
      const nx = [0, 1, 0, -1][q];
      const nz = [1, 0, -1, 0][q];
      const a = smooth(1.34 + 0.036 * q, 2.04 + 0.036 * q, t);
      const b = Math.max(0, t - 2.04 - 0.036 * q);
      const theta = (a * PI) / 2 - 0.115 * abs(sin(15 * b)) * Math.exp(-b * 5.5);
      function corner(s, k) {
        const r = 1 + k * sin(theta) * height;
        return project(nx * r + nz * s, y0 + k * cos(theta) * height, nz * r - nx * s);
      }
      panel(corner(-1, 0), corner(1, 0), corner(-1, 1), q, a, [-1.8, -2, -2, 0.55][q]);
    }

    if (t < 1.345) {
      const cap = y0 + height + 0.005;
      panel(project(-1, cap, -1), project(1, cap, -1), project(-1, cap, 1), 4, 0, 1.8);
    }
  }

  // Both ribbon loops tighten, then the free ends pull away from the knot.
  function bow(t) {
    if (t > 1.32) return;
    const pull = smooth(0.52, 1.16, t);
    const fly = smooth(0.87, 1.31, t);
    const stretch = smooth(0.39, 0.9, t);
    const base = 0.51 + 0.09 * sin(PI * pull);

    function strip(a, b, c, d, width, shade) {
      let last = a;
      for (let j = 1; j <= 100; j++) {
        const f = j * 0.01;
        const pt = bezier(a, b, c, d, f);
        const vx = pt[0] - last[0];
        const vy = pt[1] - last[1];
        const len = Math.hypot(vx, vy) || 1;
        const radius = width * (0.7 + 0.3 * sin(f * PI)) * (1 - 0.73 * fly);
        for (let k = -6; k <= 6; k++) {
          const u = k / 6;
          const r = u * radius;
          const x = Math.round(cx + sx * (pt[0] + (vy / len) * r));
          const y = Math.round(cy - sy * (pt[1] - (vx / len) * r));
          if (x >= 0 && x < cols && y >= 0 && y < rows) {
            set(x + y * cols, pt[2], ribbonColor, shade + 1.7 * cos(f * TAU + u) + abs(u), 8);
          }
        }
        last = pt;
      }
    }

    for (const s of [-1, 1]) {
      const at = (x, y, z) => [s * (x + fly * 3.28), base + y + 0.13 * fly, z];
      const loop = (x, y, z) => at(x * (1 - 0.91 * pull), y * (1 - 0.85 * pull), z);
      const far = 0.96 + stretch * 1.44;
      strip(
        at(0, 0, 1),
        at(far * 0.43, -0.19 + 0.22 * stretch, 1),
        at(far * 0.86, -0.24 + 0.6 * stretch, 1),
        at(far, -0.58 + 0.82 * stretch + 0.16 * sin(t * 11) * stretch, 1),
        0.116,
        10.1
      );
      if (pull < 0.99) {
        strip(
          loop(0, 0, 1.12),
          loop(0.27, 0.83, 1.13),
          loop(1.28, 1.43, 1.16),
          loop(1.19, 0.63, 1.21),
          0.168,
          12
        );
        strip(
          loop(1.19, 0.63, 1.21),
          loop(1.08, 0.17, 1.23),
          loop(0.47, 0.23, 1.29),
          loop(0, 0, 1.34),
          0.17,
          10.8
        );
      }
    }
    if (pull < 0.98)
      ellipsoid(0, base + 0.06, 1.6, 0.26 * (1 - pull), 0.21 * (1 - pull), 0.11, ribbonColor, 1);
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
        const lit =
          6.6 + lightness + 4.8 * q + 1.32 * v - 1.36 * u + 0.55 * sin(9 * u + 3 * v) + 1.7 * (r < 0.09);
        set(k, z + q * rz, color, lit, color === cocoa || color === 9 ? n - 1 : null);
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
    '10001 10001 11111 10001',
  ];

  function teddy(t) {
    if (t < 1.59) return;
    const s = smooth(1.59, 2.39, t);
    const b = Math.max(0, t - 2.31);
    const spring = 0.094 * sin(b * 9) * Math.exp(-b * 3.85);
    const k = 0.19 + 0.81 * s + spring;
    const Y0 = -1.27 + 1.27 * k + 0.022 * sin(4 * b);
    const body = (x, y, z, rx, ry, rz, c, l, a) =>
      ellipsoid(x * k, Y0 + y * k, z, rx * k, ry * k, rz, c, l, a);
    body(0, -0.45, 0.46, 1.07, 1.07, 0.42, fur, -1);

    const tilt = 0.09 * sin(3 * b - 0.32);
    const bob = 0.033 * cos(4.6 * b);
    const head = (x, y, z, rx, ry, rz, c, l = 0, angle = 0) => {
      const v = y - 1.09;
      body(
        x * cos(tilt) - v * sin(tilt),
        1.09 + v * cos(tilt) + x * sin(tilt) + bob,
        z,
        rx,
        ry,
        rz,
        c,
        l,
        angle + tilt
      );
    };

    for (const d of [-1, 1]) {
      head(d * 0.845, 1.72, 0.64, 0.395, 0.395, 0.25, fur, -0.25);
      head(d * 0.848, 1.71, 0.88, 0.243, 0.235, 0.12, honey, -0.7);
      head(d * 0.84, 1.7, 0.995, 0.184, 0.173, 0.038, cheek, -0.6);
    }
    head(0, 1.055, 1, 1.105, 0.919, 0.56, fur, 0.07);

    for (const d of [-1, 1]) {
      const blink = 1 - 0.81 * Math.exp(-((b - 0.7) ** 2) / 0.00195);
      head(d * 0.393, 1.164, 1.61, 0.127, 0.143 * blink, 0.07, cocoa, -5);
      if (blink > 0.62) head(d * 0.393 - 0.035, 1.21, 1.7, 0.041, 0.047, 0.02, 9, 2);
      head(d * 0.622, 0.92, 1.59, 0.154, 0.074, 0.03, cheek, 0.3);
      body(d * 0.881, -0.975, 1.2, 0.51, 0.551, 0.34, fur, 0.1, d * 0.26);
      body(d * 0.935, -1, 1.52, 0.346, 0.381, 0.11, honey, 0, d * 0.26);
      body(d * 0.955, -1.09, 1.64, 0.182, 0.158, 0.03, cheek, -0.4);
      for (let i = -1; i <= 1; i++)
        body(d * 0.898 + i * 0.117, -0.837 - i * i * 0.044, 1.65, 0.051, 0.064, 0.03, cheek, 0);
      body(d * 1.048, -0.188, 1.33, 0.355, 0.601, 0.24, fur, -0.52, d * 0.38);
    }

    head(0, 0.838, 1.6, 0.438, 0.316, 0.18, cream, 0.6);
    head(0, 0.949, 1.81, 0.152, 0.099, 0.08, cocoa, -4.45);
    head(-0.044, 0.985, 1.92, 0.042, 0.027, 0.01, honey, 1);
    head(0, 0.804, 1.83, 0.026, 0.083, 0.03, cocoa, -4.7);

    for (const d of [-1, 1]) {
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        head(
          d * 0.196 * u,
          0.755 - 0.062 * sin(u * PI) + 0.035 * u,
          1.84,
          0.033,
          0.032,
          0.02,
          cocoa,
          -3.8
        );
      }
    }

    // A padded heart with the recipient's name in tiny cream stitches.
    const beat = k * (1 + 0.034 * sin(6 * b));
    const mx = 0.99 * beat;
    const my = 0.965 * beat;
    const heartY = Y0 - 0.26 * k;

    for (let j = 0; j < rows; j++) {
      const v = ((cy - j) / sy - heartY) / my;
      if (abs(v) > 1.1) continue;
      for (let i = 0; i < cols; i++) {
        const u = (i - cx) / sx / mx;
        const ax = abs(u);
        if (ax > 1.03) continue;
        const q = 1 - u * u - (v * 1.23 - 0.85 * pow(ax, 0.46) + 0.35) ** 2;
        if (q < 0) continue;
        const l = 7.9 + 4.22 * sqrt(q) + 2 * v - u;
        const underText = abs(i - cx) < 14 && abs(v - 0.078) < 0.34;
        const pipedEdge = q < 0.125;
        const tone = pipedEdge ? 12 : underText ? l * 0.65 : l;
        set(i + j * cols, 1.93 + 0.31 * q, pipedEdge ? trim : velvet, tone);
      }
    }

    if (s > 0.9) {
      for (let j = 0; j < 7; j++) {
        for (let i = 0; i < 23; i++) {
          if (stitching[j][i] === '1') {
            const row = cy - Math.round((heartY + 0.078) * sy) + j - 3;
            set(row * cols + cx + i - 11, 2.34, 9, 15, n - 1);
          }
        }
      }
    }

    for (const d of [-1, 1]) {
      body(d * 1.028, -0.196, 2.27, 0.244, 0.341, 0.147, fur, 0.56, -d * 0.28);
    }
  }

  function confetti(t, front, opacity) {
    const age = t - 1.34;
    if (age < 0) return;
    const size = scale / sx;
    for (const p of shower) {
      const u = Math.max(0, age - p.lag);
      const z = p.z + p.vz * u;
      if (z > 0.89 !== front) continue;
      const x = p.x + p.vx * (u - 0.16 * u * u) + 0.105 * sin(7 * u + p.spin) * u;
      const y = 0.452 - 0.395 * p.z + p.vy * u - 3.76 * u * u + 0.09 * sin(p.spin + 6 * u) * u;
      const bright = 0.5 + 0.5 * cos(p.spin + u * 9);
      const radius = size * (0.76 + 0.48 * bright);
      pen.globalAlpha = opacity * (front ? 0.98 : 0.81) * (1 - 0.55 * smooth(0.73, 1.6, u));
      stamp(X + scale * x, Y - scale * y, code(p.color, 10 + bright * 4, p.ch), radius, radius * 1.52);
    }
    pen.globalAlpha = 1;
  }

  function paint(t) {
    const approach = easeOut(t / 0.41);
    const fall = smooth(1.27, 2.12, t);
    const dissolve = smooth(openingDuration - 0.51, openingDuration, t);
    const boxSpan = Math.min(w / 5.96, h / 5.22, 167);
    const plushSpan = Math.min(w / 4.18, h / 5.22, 177);
    const span = withTeddy ? mix(boxSpan, plushSpan, smooth(1.58, 2.58, t)) : boxSpan;
    scale = mix(source.width / 3.9, span * (1.18 - 0.18 * fall), approach);
    X = mix(source.left + source.width / 2, w * 0.5, approach);
    Y = mix(source.top + source.height / 2, h * 0.5, approach);

    screen.style.opacity = String(smooth(0, 0.18, t));

    pen.clearRect(0, 0, w, h);
    pen.globalAlpha = 1 - smooth(job.revealAt, job.revealAt + 0.22, t);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, w, h);
    pen.globalAlpha = 1;
    const size = Math.min(w, h, 860);
    for (const p of stars) {
      const r = (0.002 + 0.005 * p.size) * size;
      pen.globalAlpha = (0.27 + 0.32 * p.size + 0.18 * sin(t * 2 + p.phase)) * (1 - dissolve);
      stamp(
        p.x * w,
        ((p.y + 0.014 * t) % 1) * h,
        code(p.size < 0.57 ? 7 : 9, 12, p.size > 0.84 ? 3 : 0),
        r,
        r * 1.6
      );
    }

    pen.globalAlpha = 1;
    depth.fill(-100);
    ink.fill(0);
    parcel(t, fall);
    bow(t);
    if (withTeddy) teddy(t);
    halo(0, 0, 2.48, (0.15 + 0.2 * Math.exp(-((t - 1.64) ** 2) * 11)) * (1 - dissolve));
    confetti(t, false, 1 - dissolve);

    const width = (scale / sx) * 1.076;
    const height = (scale / sy) * 1.038;
    for (let i = 0; i < ink.length; i++) {
      if (ink[i]) {
        const a = speck[i];
        const out = clamp(dissolve * 1.62 - a * 0.62);
        const x = ((i % cols) - cx) / sx;
        const y = (cy - Math.floor(i / cols)) / sy;
        if (out > 0) pen.globalAlpha = 1 - out;
        stamp(
          X + scale * (x + out * (0.38 * x + sin(83 * a) * 0.43)),
          Y - scale * (y + out * (0.7 + cos(56 * a) * 0.88)),
          ink[i],
          width,
          height
        );
        if (out > 0) pen.globalAlpha = 1;
      }
    }

    confetti(t, true, 1 - dissolve);
    halo(0, -0.24, 1.49, fall * (1 - dissolve) * (0.12 + 0.04 * sin(6 * t)));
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

  const poses = [0.48, 0.89, 1.26, 1.79, 2.29, 2.83, 3.44, 4.25];
  function frame(now) {
    if (!job || document.hidden) return;
    if (!lastFrame) lastFrame = now;
    const dt = now - lastFrame;
    if (dt < 16) return;
    lastFrame = now;
    // Reduced motion keeps the bear visible without the moving box.
    if (job.still) {
      if (now - job.shownAt >= 2600) finish();
      return;
    }
    const target = elapsed + dt / 1000;
    const nextPose = poses.find(pose => pose > elapsed + 0.08) ?? Infinity;
    elapsed = target > nextPose + 0.16 ? nextPose : target;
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
    openingDuration = withTeddy ? 5.04 : 2.52;
    const revealAt = gift.name === 'flowers' ? 1.43 : openingDuration;
    job = { ...callbacks, revealAt, revealed: false, still: withTeddy && motion.matches };
    if (!pen || (motion.matches && !withTeddy)) {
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
    screen.setAttribute(
      'aria-label',
      withTeddy
        ? 'A brown bear holding a purple heart stitched with RAIN. Continue to the letter.'
        : 'Skip gift opening'
    );
    screen.hidden = false;
    screen.focus({ preventScroll: true });
    size();
    elapsed = job.still ? 3.44 : 0.047;
    lastFrame = performance.now();
    job.shownAt = lastFrame;
    paint(elapsed);
  }

  screen.addEventListener('click', () => finish());
  document.addEventListener('visibilitychange', () => {
    lastFrame = 0;
  });
  window.addEventListener('resize', () => {
    if (!job) return;
    size();
    paint(elapsed);
  });
  return { start, frame, cancel: () => finish(true) };
}
