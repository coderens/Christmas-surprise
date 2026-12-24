import { TAU, clamp, smooth, createRandom } from './math.js';

// The tree and the gift tray share one rotation and animation clock.
export function createTree(screen, drawGifts, motion) {
  const { sin, cos, sqrt, PI } = Math;
  const pen = screen.getContext('2d', { alpha: false });
  const unit = createRandom(261225);
  const between = (a, b) => a + (b - a) * unit();

  const palette = [
    ['#033426', '#03573a', '#097344', '#0e9750', '#26b962', '#54df82', '#a1f598'],
    ['#8e081e', '#b7041e', '#d90921', '#f6172b', '#ff3845', '#ff6764', '#ffb199'],
    ['#5e2c05', '#94520a', '#cb7811', '#f7ac30', '#ffce55', '#ffe699', '#fff4ca'],
    ['#411074', '#7024c5', '#9744fc', '#b469ff', '#cb94ff', '#e7c6ff', '#faf4ff'],
    ['#252836', '#373a4f', '#505869', '#687083', '#8a94a4', '#b5bfd2', '#e3edfa'],
    ['#1b3d1d', '#386126', '#538931', '#86ad45', '#a8ce5f', '#d5f78b', '#f7f6b6'],
    ['#391913', '#612d1c', '#8a4224', '#ac6139', '#e38651', '#fab378', '#fbcea0'],
  ];

  const letters = '.:+*xovO0X#%$@8=^~';
  const atlas = document.createElement('canvas');
  const ink = atlas.getContext('2d');
  const gw = 16;
  const gh = 25;
  const n = letters.length;

  atlas.width = gw * n;
  atlas.height = gh * palette.length * 7;
  ink.font = 'bold 24px monospace';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  palette.flat().forEach((color, j) => {
    ink.fillStyle = color;
    for (let i = 0; i < n; i++) {
      ink.fillText(letters[i], (i + 0.5) * gw, (j + 0.49) * gh);
    }
  });

  const glyph = (family, tone, letter) =>
    1 + letter + n * (family * 7 + Math.max(0, Math.min(6, tone | 0)));
  let W, H, cols, rows, cw, ch, grid, depth, snow, off, lights, petalGlow, sw, sh;

  function setSize() {
    const d = Math.min(2.5, Math.max(1.5, devicePixelRatio || 1));
    const w = screen.clientWidth;
    const h = screen.clientHeight;
    if (!w || !h) return;
    W = screen.width = Math.round(w * d);
    H = screen.height = Math.round(h * d);
    cols = Math.round(Math.max(129, Math.min(174, w / 4.4))) | 1;
    rows = Math.round((cols * h) / w / 1.47) | 1;
    cw = W / cols;
    ch = H / rows;
    grid = new Uint16Array(cols * rows);
    depth = new Float32Array(cols * rows);
    pen.imageSmoothingEnabled = true;
    pen.imageSmoothingQuality = 'low';
    sw = W * 0.322;
    sh = H * 0.614;
    off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const g = off.getContext('2d');

    // Snow disk, viewed slightly from above. Gaps between glyphs keep it airy.
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const dx = (i + 0.5 - cols * 0.5) / (cols * 0.478);
        const dy = (j + 0.5 - rows * 0.823) / (rows * 0.15);
        const d = dx * dx + dy * dy;
        if (d > 1 + between(-0.009, 0.009) || unit() < 0.025) continue;
        const val = 1.4 + 3.1 * d + 0.7 * dy + between(-1.45, 1.4);
        stamp(g, i, j, glyph(4, val, Math.floor(between(1, 14))));
      }
    }
    snow = Array.from({ length: 260 }, () => ({ x: unit(), y: unit(), s: unit(), a: unit() * TAU }));
    lights = makeHalo();
    petalGlow = makeHalo(true);
  }

  function stamp(context, x, y, id) {
    const i = id - 1;
    context.drawImage(
      atlas,
      (i % n) * gw,
      Math.floor(i / n) * gh,
      gw,
      gh,
      (x - 0.09) * cw,
      (y - 0.055) * ch,
      1.18 * cw,
      1.11 * ch
    );
  }

  function makeHalo(isPetal = false) {
    const a = document.createElement('canvas');
    a.width = a.height = 80;
    const g = a.getContext('2d');
    const r = g.createRadialGradient(40, 40, 0, 40, 40, 40);
    const colors = isPetal
      ? ['#c07affaf', '#a944ff92', '#8622f535', '#7921ef00']
      : ['#fff5c0', '#ffdd91a9', '#ffaf442f', '#ff960000'];
    [0, 0.11, 0.4, 1].forEach((s, i) => r.addColorStop(s, colors[i]));
    g.fillStyle = r;
    g.fillRect(0, 0, 80, 80);
    return a;
  }

  // Cone-shaped tiers, densely sampled at the edges. The red ribbon and
  // the tulips share the same radial profile and rotate with the needles.
  const tiers = [
    [0, 1, 0.44],
    [0.195, 0.855, 0.425],
    [0.389, 0.688, 0.379],
    [0.573, 0.504, 0.313],
    [0.745, 0.342, 0.255],
  ];
  const radiusAt = h =>
    Math.max(...tiers.map(([y, r, len]) => (h >= y && h < y + len ? r * (1 - (h - y) / len) : 0)));
  const points = [];
  const bulbs = [];
  const blooms = [];
  const vertex = (a, r, y, palette, shade, letter, layer = 0) => {
    points.push({ x: sin(a) * r, z: cos(a) * r, y, f: palette, shade, letter, layer });
  };

  for (const [bottom, r, len] of tiers) {
    for (let i = 0; i < r * 13800; i++) {
      const a = unit() * TAU;
      const u = 1 - sqrt(unit());
      const scallop = sin(13 * a + bottom * 2) * 0.009 + sin(31 * a) * 0.007 + cos(41 * a) * 0.006;
      const y = bottom + u * len + (scallop + between(-0.014, 0.014)) * (1 - u);
      const rad = r * (1 - u) * (1 + 0.024 * sin(17 * a + 4 * u) + between(-0.042, 0.043));
      const shade = 3.6 - 2.35 * smooth(0, 0.5, u) + between(-1.48, 1.42) + 0.38 * sin(a * 8 + u * 9);
      vertex(a, rad, y, 0, shade, between(3, 15) | 0);
    }
  }

  for (let i = 0; i < 1300; i++) {
    vertex(TAU * unit(), 0.112, between(-0.134, 0.06), 6, between(1, 4), 6 + (i % 9));
  }

  for (let i = 0; i < 8800; i++) {
    const s = i / 8800;
    const a = s * 4.16 * TAU + 0.45;
    const h = 0.042 + s * 0.836;
    const r = Math.max(radiusAt(h) + 0.029, 0.99 - h * 0.93);
    vertex(a, r + between(0, 0.02), h + between(-0.011, 0.011), 1, between(2.6, 4.85), 8 + (i % 7), 1);
    if (i % 112 === 0)
      bulbs.push({ x: sin(a) * (r + 0.02), z: cos(a) * (r + 0.02), y: h + 0.012, k: unit() * 6 });
  }

  // Two whorls of purple petals and folded green leaves, arranged around
  // the circumference instead of a single row facing the camera.
  for (const [h, count, start] of [
    [0.085, 11, 0.26],
    [0.273, 9, -0.16],
    [0.465, 7, 0.24],
    [0.645, 5, -0.11],
    [0.805, 3, 0.24],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (TAU * i) / count + start + between(-0.085, 0.085);
      const y = h + between(-0.018, 0.018);
      const r = radiusAt(y) + 0.095;
      blooms.push({
        x: r * sin(a),
        y,
        z: r * cos(a),
        s: between(0.92, 1.08),
        tilt: between(-0.22, 0.22),
        type: i % 3,
      });
    }
  }

  const tulipRows = [
    ' 6   6   6 ',
    ' 65 656 56 ',
    ' 456565654 ',
    ' 355505543 ',
    ' 345565543 ',
    ' 234655432 ',
    '  2355432  ',
    '  1244321  ',
    'L   232   L',
    ' LL  L  LL ',
    '  Ll L lL  ',
    '   lLLLl   ',
    '     l     ',
  ];

  const petals = [];
  tulipRows.forEach((line, j) =>
    [...line].forEach((v, i) => {
      if (v === ' ') return;
      const leaf = v === 'L' || v === 'l';
      const tone = leaf ? (v === 'L' ? 3 : 1) : Number(v);
      petals.push([i - 5, j - 6, leaf, tone, 8 + Math.floor(unit() * 7)]);
    })
  );

  const star = [];
  for (let j = 0; j < 10; j++) {
    const a = (j * PI) / 5;
    const b = a + PI / 5;
    const ra = j % 2 ? 0.46 : 1;
    const rb = j % 2 ? 1 : 0.46;
    for (let k = 0; k < 185; k++) {
      const v = unit();
      const s = k < 28 ? 1 : sqrt(unit());
      const x = s * (ra * sin(a) * (1 - v) + rb * sin(b) * v);
      const y = s * (ra * cos(a) * (1 - v) + rb * cos(b) * v);
      star.push({
        x,
        y,
        z: (unit() < 0.5 ? 1 : -1) * (0.085 + 0.18 * (1 - s)),
        id: glyph(2, (j % 2 === 0 ? 3.7 : 5.2) + between(-0.65, 1), 9 + (k % 6)),
      });
    }
  }

  function write(x, y, z, id) {
    const i = x | 0;
    const j = y | 0;
    const q = j * cols + i;
    if (i < 0 || i >= cols || j < 0 || j >= rows || z < depth[q]) return;
    depth[q] = z;
    grid[q] = id;
  }

  function draw(time, rot, progress) {
    if (!W) return;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, W, H);
    pen.drawImage(off, 0, 0);

    for (const f of snow) {
      const x = (f.x + 0.012 * sin(time * 0.5 + f.a)) * W;
      const y = ((f.y + time * (0.012 + 0.021 * f.s)) % 1) * H;
      const r = Math.max(1.1, ((0.29 + f.s * f.s * 1.24) * W) / 660);
      pen.globalAlpha = (0.26 + 0.52 * f.s) * (0.8 + 0.2 * sin(time * 1.2 + f.a));
      pen.fillStyle = f.s > 0.82 ? '#faf7ff' : '#bdd0e3';
      pen.fillRect(x, y, r * 1.3, r * 1.3);
    }

    pen.globalAlpha = 1;
    grid.fill(0);
    depth.fill(-10);

    const ca = cos(rot);
    const sa = sin(rot);
    const X = cols * 0.5;
    const Y = rows * 0.753;
    const rx = sw / cw;
    const ry = sh / ch;
    const tilt = rows * 0.103;
    const growing = progress < 1;
    const limit = progress * 1.32 - 0.04;

    for (const p of points) {
      const edge = limit - p.y;
      if (growing && edge < 0) continue;
      const s = growing ? Math.min(1, 0.06 + edge * 5.4) : 1;
      const x = (p.x * ca + p.z * sa) * s;
      const z = (p.z * ca - p.x * sa) * s;
      const value = p.shade - x * 1.25 + z * 0.43;
      write(X + x * rx, Y - p.y * ry + z * tilt, z, glyph(p.f, value, p.letter));
    }

    const highlights = [];
    const petalLight = [];

    for (const bulb of bulbs) {
      if (limit < bulb.y + 0.17) continue;
      const x = bulb.x * ca + bulb.z * sa;
      const z = bulb.z * ca - bulb.x * sa;
      if (z < 0) continue;
      const dx = X + x * rx;
      const dy = Y - bulb.y * ry + z * tilt;
      const spark = 0.6 + 0.4 * cos(bulb.k + time * 2.2);
      write(dx, dy, z + 0.08, glyph(2, 3 + spark * 3.85, 3));
      highlights.push([dx, dy, spark, z + 0.08]);
    }

    for (const bud of blooms) {
      if (limit < bud.y + 0.08) continue;
      const x = bud.x * ca + bud.z * sa;
      const z = bud.z * ca - bud.x * sa;
      if (z < -0.08) continue;
      const scale = bud.s * Math.min(1, (limit - bud.y - 0.08) * 7) * (0.86 + 0.11 * z);
      const tx = X + x * rx;
      const ty = Y - bud.y * ry + tilt * z;
      const tiltAngle = bud.tilt + 0.28 * x;
      const r = (scale * cols) / 151;
      petalLight.push([tx, ty - 2 * r, z, r]);
      for (const [i, j, green, c, chId] of petals) {
        const px = tx + (i - tiltAngle * j) * r;
        const py = ty + (j + tiltAngle * i * 0.55) * r * 0.92;
        const id = glyph(green ? 5 : 3, c + (green ? 0 : bud.type === 2 ? -0.4 : bud.type * 0.45), chId);
        const zz = z + 0.1 - 0.002 * j;
        write(px, py, zz, id);
        if (r > 0.88) write(px + 0.45, py, zz, id);
        if (r > 0.98) write(px, py + 0.28, zz, id);
      }
    }

    const open = smooth(0.79, 1, progress);
    const spin = 0.58 * sin(rot * 1.5 + 0.13);
    if (open > 0) {
      for (const p of star) {
        const x = p.x * cos(spin) + p.z * sin(spin);
        const z = p.z * cos(spin) - p.x * sin(spin);
        write(
          X + x * rows * 0.098 * open,
          Y - ry - (0.835 + p.y - 0.15 * z) * rows * 0.062 * open,
          z * 0.092 + 0.1,
          p.id
        );
      }
    }

    for (let p = 0; p < grid.length; p++) {
      if (grid[p]) stamp(pen, p % cols, (p / cols) | 0, grid[p]);
    }

    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = 0.64;
    for (const [x, y, z, s] of petalLight) {
      if (depth[(y | 0) * cols + (x | 0)] > z + 0.15) continue;
      const r = 8.6 * s * cw;
      pen.drawImage(petalGlow, x * cw - r, y * ch - r, 2 * r, 2 * r);
    }

    for (const [x, y, s, z] of highlights) {
      if (depth[(y | 0) * cols + (x | 0)] > z + 0.01) continue;
      const r = (0.011 + s * 0.014) * W;
      pen.globalAlpha = s * 0.75;
      pen.drawImage(lights, x * cw - r, y * ch - r, 2 * r, 2 * r);
    }

    pen.globalAlpha = 0.48 * open;
    const r = W * 0.115;
    pen.drawImage(lights, W * 0.5 - r, (Y - ry) * ch - H * 0.052 - r, r * 2, r * 2);
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = 'source-over';
  }

  let elapsed = 0;
  let clock = 0;
  let angle = 0;
  let drag = null;
  let lastTime = 0;

  function frame(now, force = false) {
    if (document.hidden || (!force && motion.matches)) return;
    if (!force && now - lastTime < 36) return;
    const dt = lastTime ? clamp((now - lastTime) * 0.001, 0, 0.12) : 0;
    lastTime = now;
    if (!motion.matches) {
      clock += dt;
      elapsed += dt;
      if (!drag) angle += dt * 0.28;
    }
    const progress = motion.matches ? 1 : clamp(elapsed / 2.7);
    draw(clock, angle, progress);
    drawGifts(angle, progress);
  }

  screen.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    screen.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, ang: angle, shift: 0 };
  });

  screen.addEventListener('pointermove', e => {
    if (!drag) return;
    const d = e.clientX - drag.x;
    drag.shift = Math.max(drag.shift, Math.hypot(d, e.clientY - drag.y));
    angle = drag.ang + (d * 5) / screen.clientWidth;
    frame(performance.now(), true);
  });

  screen.addEventListener('pointerup', () => {
    if (drag && drag.shift < 5 && !motion.matches) {
      elapsed = 0;
      angle = 0;
    }
    drag = null;
  });

  screen.addEventListener('lostpointercapture', () => (drag = null));

  function refresh() {
    if (!screen.clientWidth) return;
    setSize();
    frame(performance.now(), true);
  }

  addEventListener('resize', refresh);
  motion.addEventListener('change', refresh);
  return { frame, refresh };
}
