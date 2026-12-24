import { TAU, smooth, mix, createRandom } from './math.js';

export function createLetter(onClose, motion) {
  const el = id => document.getElementById(id);
  const dialog = el('mail');
  const reader = el('mail-reader');
  const sheet = el('mail-scene');
  const action = el('replay-mail');
  const actionLabel = action.querySelector('span');
  const close = el('close-mail');
  const canvas = el('mail-canvas');
  const context = canvas.getContext('2d');
  const PI = Math.PI;
  const { cos, sin, abs } = Math;

  const buffer = (w, h) => {
    const a = document.createElement('canvas');
    a.width = w;
    a.height = h;
    return a;
  };

  const rnd = createRandom(12345);

  const timeToRead = 3480;
  let frame = 0;
  let start = 0;
  let ready = false;
  let geometry;
  let particles = [];
  let dust = [];
  let atlas;
  let postcard;
  let tulipPrint;

  const chars = '@%$#8BOoxv+*-=:.';
  // Render the small characters once. Each point keeps its own glyph and colour.
  const glyphWidth = 22;
  const glyphHeight = 36;
  const columns = 64;

  function print(points, ink, w, h, cellW, cellH) {
    const art = buffer(w * 2, h * 2);
    const pen = art.getContext('2d');
    pen.scale(2, 2);
    pen.imageSmoothingEnabled = true;
    pen.imageSmoothingQuality = 'high';

    for (const p of points) {
      p.u = (ink.count % columns) * glyphWidth;
      p.v = Math.floor(ink.count++ / columns) * glyphHeight;
      ink.ctx.fillStyle = p.color;
      ink.ctx.fillText(p.char, p.u + glyphWidth / 2, p.v + glyphHeight / 2);
    }

    // Finish the atlas before sampling it, so the browser can reuse one texture.
    for (const p of points) {
      pen.drawImage(
        atlas,
        p.u,
        p.v,
        glyphWidth,
        glyphHeight,
        p.x - cellW / 2,
        p.y - cellH / 2,
        cellW,
        cellH
      );
    }
    return art;
  }

  // A folded envelope printed in tiny lavender characters, with a contrasting inscription.
  function makeEnvelope() {
    const points = [];
    const marks = {
      F: ['11111', '10000', '11110', '10000', '10000', '10000', '10000'],
      O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
      R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
      Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
      U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    };
    const words = Array.from({ length: 7 }, (_, line) =>
      [...'FOR YOU'].map(ch => marks[ch]?.[line] || '00').join('0')
    );

    for (let j = 0; j < 33; j++) {
      for (let i = 0; i < 75; i++) {
        const x = i * 6.5 + 4.5;
        const y = j * 10 + 6;
        const dx = (i - 37) / 37;
        const dy = j / 32;
        const ad = abs(dx);
        const flap = (1 - ad) * 0.57;
        const fold = 1 - (1 - ad) * 0.48;
        const edge = i === 0 || i === 74 || j === 0 || j === 32;
        if (ad > 0.967 && (j === 0 || j === 32)) continue;
        const letter = words[j - 23]?.[i - 18];
        const caption = j >= 22 && j <= 30 && i >= 16 && i <= 58;
        const row = j - 12;
        const hx = abs(i - 37);
        const heart =
          row >= 0 &&
          row <= 9 &&
          hx <= [5, 7, 8, 8, 7, 6, 5, 4, 2, 0][row] &&
          !((row === 0 && hx < 3) || (row === 1 && hx < 1));
        const hy = (16 - j) * 0.18;
        if (
          !caption &&
          !heart &&
          !edge &&
          (abs(dy - flap) < 0.022 || (dy > flap && abs(dy - fold) < 0.016 && ad > 0.21))
        )
          continue;

        let light = 0.62 + 0.33 * (1 - dy) + 0.09 * cos(dx * 4.7) + 0.15 * (rnd() - 0.5);
        if (dy < flap) light += 0.065;
        else if (dy < fold) light -= 0.14;
        if (edge || abs(dy - flap) < 0.043) light = 1.12;

        let color =
          'rgb(' + [189 + 26 * dy, 145 + 16 * dx, 255].map(a => Math.round(a * light)).join(',') + ')';
        let char = chars[Math.floor(rnd() * 5 + (light < 0.69 ? 4 : 0))];
        if (edge) char = i === 0 || i === 74 ? '|' : '=';
        if (heart) {
          char = rnd() < 0.28 ? '#' : '@';
          color = 'hsl(' + (260 + Math.floor(rnd() * 19)) + ' 97% ' + (60 + hy * 7 + 11 * rnd()) + '%)';
        }
        if (caption) {
          char = letter === '1' ? '@' : rnd() < 0.5 ? '+' : '-';
          color = letter === '1' ? '#f3e9ff' : '#583593';
        }
        points.push({ x, y, color, char, heart });
      }
    }
    return points;
  }

  // Three cupped tulips. Each layer is sampled into the same characters
  // that travel from the opened envelope to the flowers beside the note.
  function makeTulips() {
    const art = buffer(480, 620);
    const p = art.getContext('2d', { willReadFrequently: true });
    const grad = (a, b, c, d, ...stops) => {
      const g = p.createLinearGradient(a, b, c, d);
      stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
      return g;
    };

    function shape(d, fill, edge, width = 4) {
      const curve = new Path2D(d);
      if (fill) {
        p.fillStyle = fill;
        p.fill(curve);
      }
      if (edge) {
        p.lineWidth = width;
        p.strokeStyle = edge;
        p.stroke(curve);
      }
    }

    const pine = '#073e38';
    const jade = '#147857';
    const leaf = '#40bb86';
    const mint = '#adf2b3';
    p.lineCap = 'round';
    p.lineJoin = 'round';

    // Leaves behind the stems
    shape(
      'M236 543 C236 435 311 345 293 232 C351 311 284 444 236 543Z',
      grad(258, 320, 318, 337, pine, jade, leaf, pine)
    );
    shape('M241 526 Q319 327 294 235', null, leaf, 3);
    shape(
      'M237 533 C218 424 149 396 177 247 C181 350 246 330 237 533Z',
      grad(175, 326, 221, 312, leaf, pine, jade, leaf)
    );
    shape('M233 511 Q186 380 178 259', null, mint, 2.4);

    function stem(path, glint) {
      shape(path, null, grad(205, 218, 255, 610, jade, leaf, jade, pine), 13);
      shape(glint, null, grad(216, 218, 232, 609, leaf, mint, jade), 4);
    }

    stem('M237 187 C259 306 194 355 253 602', 'M234 191 C254 309 190 359 249 601');
    stem('M364 284 C306 338 301 421 209 603', 'M361 284 C302 339 297 419 205 602');
    stem('M109 305 C167 385 204 400 276 597', 'M106 305 C164 385 200 400 272 597');

    // Long folded leaves sweep out and return to the gathered stems.
    shape(
      'M250 557 C169 487 25 480 23 288 C92 364 180 351 250 557Z',
      grad(126, 340, 64, 461, mint, leaf, jade, pine)
    );
    shape(
      'M247 552 C134 427 60 406 23 288 C25 448 149 489 247 552Z',
      grad(102, 366, 44, 459, pine, jade, leaf)
    );
    shape('M230 532 C138 435 64 401 26 296', null, mint, 3.5);
    shape(
      'M222 563 C282 419 413 436 460 254 C441 431 387 471 222 563Z',
      grad(322, 356, 401, 455, leaf, jade, pine, leaf)
    );
    shape(
      'M233 554 C319 436 398 449 459 255 C390 409 287 406 233 554Z',
      grad(334, 384, 380, 434, pine, leaf, jade)
    );
    shape('M244 540 C318 451 424 406 455 272', null, mint, 3.5);
    shape(
      'M243 552 C190 509 166 474 139 410 C186 438 224 449 243 552Z',
      grad(180, 430, 162, 496, pine, leaf, jade)
    );
    shape(
      'M247 551 C277 469 322 406 323 341 C344 416 318 490 247 551Z',
      grad(288, 412, 332, 423, pine, leaf, jade, pine)
    );
    shape('M250 544 Q321 436 324 354', null, mint, 2.8);

    function tulip(x, y, angle, sx, sy, tone, mirror) {
      p.save();
      p.translate(x, y);
      p.rotate(angle);
      p.scale(sx * (mirror ? -1 : 1), sy);
      const [shadow, deep, midTone, gloss, rim] = tone;

      // Rear petals peek above the lip, leaving a distinct scalloped crown.
      shape(
        'M-69 -106 Q-65 -144 -48 -153 Q-20 -143 -4 -127 Q10 -138 45 -161 Q68 -129 67 -90Z',
        grad(0, -177, 0, -95, gloss, deep, shadow),
        deep,
        3
      );
      shape(
        'M-51 -78 C-49 -130 -27 -177 2 -198 C33 -171 46 -120 48 -75Z',
        grad(-52, -143, 45, -157, shadow, midTone, gloss, deep),
        gloss,
        3
      );
      shape(
        'M-51 -114 C-39 -145 -5 -161 17 -156 C54 -160 64 -115 53 -69 L-31 -44Z',
        grad(-5, -169, -1, -66, deep, shadow, deep, midTone)
      );

      // Inner petal and two folded outer petals
      shape(
        'M-2 0 C-69 -11 -71 -115 -9 -165 C56 -118 63 -27 -2 0Z',
        grad(-26, -153, 29, -27, rim, gloss, midTone, deep, shadow),
        gloss,
        3
      );
      shape(
        'M-3 -3 C-18 -94 55 -119 69 -188 C95 -82 76 -16 -3 -3Z',
        grad(17, -160, 73, -47, rim, gloss, midTone, deep),
        deep,
        4
      );
      shape('M68 -179 C52 -113 3 -85 3 -36', null, rim, 5);
      shape('M38 -36 C62 -82 69 -105 68 -136', null, gloss, 2.8);
      shape(
        'M5 0 C-65 -2 -101 -79 -72 -191 C-55 -123 28 -106 33 -16 Q18 -3 5 0Z',
        grad(-66, -162, -13, -4, rim, gloss, midTone, deep, shadow),
        deep,
        3
      );
      shape('M-71 -187 C-53 -117 24 -106 32 -25', null, rim, 5.2);
      shape('M-66 -142 C-48 -93 -14 -80 0 -20 M-58 -97 Q-53 -55 -28 -33', null, gloss, 3);
      shape(
        'M-11 -1 C32 -31 46 -88 75 -111 C80 -60 61 -3 3 1Z',
        grad(60, -110, 47, -3, gloss, midTone, deep, shadow)
      );
      shape('M9 -18 C36 -47 44 -83 74 -110', null, gloss, 3.5);
      shape('M-63 -70 Q-45 -21 -11 -11', null, midTone, 4);
      p.restore();
    }

    const violet = ['#41138a', '#7724d9', '#a954ff', '#ce9eff', '#f1e4ff'];
    const lilac = ['#572397', '#8c41d9', '#bd78ff', '#e1baff', '#faf0ff'];
    const iris = ['#351183', '#601dce', '#9244ff', '#b790ff', '#eadcff'];

    tulip(237, 208, -0.036, 0.935, 0.985, violet, false);
    tulip(111, 320, -0.29, 0.814, 0.948, lilac, true);
    tulip(363, 299, 0.265, 0.805, 0.936, iris, false);

    const rgba = p.getImageData(0, 0, 480, 620).data;
    const points = [];
    for (let y = 5; y < 620; y += 8) {
      for (let x = 3; x < 480; x += 5) {
        let r = 0,
          g = 0,
          b = 0,
          n = 0;
        for (let j = -3; j <= 3; j++) {
          for (let i = -2; i <= 2; i++) {
            const o = 4 * ((y + j) * 480 + x + i);
            if (rgba[o + 3] > 120) {
              r += rgba[o];
              g += rgba[o + 1];
              b += rgba[o + 2];
              n++;
            }
          }
        }
        if (n < 5) continue;
        r /= n;
        g /= n;
        b /= n;
        const value = (Math.max(r, g, b) * 0.46 + r * 0.24 + g * 0.21 + b * 0.09) / 255;
        const factor = (0.98 + 0.33 * rnd()) * (0.7 + (0.3 * n) / 35);
        const color = 'rgb(' + [r, g, b].map(c => Math.round(c * factor)).join(',') + ')';
        points.push({
          x,
          y,
          color,
          char: chars[Math.min(chars.length - 1, Math.max(0, Math.floor(12 - 14 * value + rnd() * 4)))],
        });
      }
    }
    return points;
  }

  function prepare() {
    if (atlas || !context) return;
    const a = makeEnvelope();
    const b = makeTulips();
    atlas = buffer(columns * glyphWidth, Math.ceil((a.length + b.length) / columns) * glyphHeight);
    const ink = { ctx: atlas.getContext('2d'), count: 0 };
    ink.ctx.font = 'bold 32px monospace';
    ink.ctx.textAlign = 'center';
    ink.ctx.textBaseline = 'middle';
    postcard = print(a, ink, 490, 332, 7.4, 11.6);
    tulipPrint = print(b, ink, 480, 620, 6.05, 9.8);

    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const j = i % a.length;
      const k = i % b.length;
      particles.push({
        a: a[j],
        b: b[k],
        uniqueA: i < a.length,
        uniqueB: i < b.length,
        phi: rnd() * TAU,
        s: rnd(),
        power: rnd(),
      });
    }

    for (let i = particles.length - 1; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1));
      const p = particles[i].b;
      particles[i].b = particles[k].b;
      particles[k].b = p;
      const flag = particles[i].uniqueB;
      particles[i].uniqueB = particles[k].uniqueB;
      particles[k].uniqueB = flag;
    }

    dust = Array.from({ length: 180 }, () => ({ u: rnd(), v: rnd(), s: rnd(), a: rnd() * TAU }));
  }

  function measure() {
    const w = sheet.clientWidth;
    const h = sheet.clientHeight;
    const visible = reader.clientHeight;
    const ratio = Math.min(2.5, devicePixelRatio || 1, 2500 / Math.max(w, h));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const box = el('tulip-space').getBoundingClientRect();
    const page = sheet.getBoundingClientRect();
    geometry = {
      w,
      h,
      visible,
      ratio,
      env: Math.min(1.06, (w * 0.82) / 490, ((visible - 105) * 0.75) / 332),
      flowerScale: Math.min(box.width / 480, box.height / 620),
      x: box.left - page.left + box.width / 2,
      y: box.top - page.top + box.height / 2,
    };
  }

  function glow(x, y, r, rgb, opacity) {
    const glow = context.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, 'rgba(' + rgb + ',' + opacity + ')');
    glow.addColorStop(1, 'rgba(' + rgb + ',0)');
    context.fillStyle = glow;
    context.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function paint(ms) {
    const { w, h, visible, ratio, env, flowerScale, x, y } = geometry;
    const clock = ms * 0.001;
    const phase = smooth(1650, 3330, ms);
    const cx = w / 2;
    const cy = visible * 0.506 + 7 * sin(clock * 1.85);
    const bob = motion.matches ? 0 : sin((clock - 3.33) * 1.44) * Math.min(5, 6 * flowerScale);
    const rise = y + bob;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.imageSmoothingQuality = ms >= 3330 || (ms >= 610 && ms < 1650) ? 'high' : 'low';
    context.clearRect(0, 0, w, h);

    const span = Math.min(w, visible, 690);
    glow(
      mix(cx, x, phase),
      mix(cy, rise - flowerScale * 138, phase),
      mix(span * 0.64, flowerScale * 352, phase),
      [108 + 10 * phase, 53 - 7 * phase, 190 + 18 * phase].join(','),
      0.178
    );
    if (phase < 1) glow(cx, cy, env * 322, '105,47,178', 0.105 * (1 - phase));

    for (const d of dust) {
      const px = d.u * w;
      const py = (((d.v * h - clock * (d.s * 9 + 3)) % h) + h) % h;
      const side = phase === 1 && px > x + 210 * flowerScale && py > y - flowerScale * 300 ? 0.15 : 1;
      context.globalAlpha = side * (0.13 + 0.33 * d.s) * (0.6 + 0.4 * cos(d.a + clock * 1.9));
      context.fillStyle = d.s < 0.56 ? '#c19aff' : '#ffcf9e';
      context.fillRect(px + sin(d.a + clock * 0.5) * 4, py, 0.6 + d.s, 0.6 + d.s);
    }
    context.globalAlpha = 1;

    if (ms >= 3330) {
      context.save();
      context.translate(x, rise);
      context.rotate(motion.matches ? 0 : 0.01 * sin((clock - 3.33) * 0.85));
      context.drawImage(
        tulipPrint,
        -240 * flowerScale,
        -310 * flowerScale,
        480 * flowerScale,
        620 * flowerScale
      );
      context.restore();
      return;
    }

    if (ms >= 610 && ms < 1650) {
      context.drawImage(postcard, cx - 245 * env, cy - 166 * env, 490 * env, 332 * env);
      glow(cx, cy + 10 * env, 80 * env, '155,54,255', 0.26 + 0.12 * sin(clock * 10));
      return;
    }

    for (const p of particles) {
      const a = p.a;
      const b = p.b;
      const enter = smooth(35 + 205 * p.s, 440 + 170 * p.s, ms);
      const u = smooth(1650 + 390 * p.s, 2910 + 420 * p.s, ms);
      const burst = sin(PI * u);
      const distance = span * (0.16 + 0.49 * p.power) * burst;
      const angle = p.phi + u * 2.55;
      let ax = cx + (a.x - 245) * env;
      let ay = cy + (a.y - 166) * env;
      if (a.y < 171 && a.y / 332 < 0.576 * (1 - abs(a.x / 245 - 1)) && !a.heart) {
        ay = cy - 166 * env + a.y * env * cos(PI * smooth(1650, 2390, ms));
      }
      const px =
        mix(ax, x + (b.x - 240) * flowerScale, u) +
        cos(angle) * distance +
        cos(p.phi) * (1 - enter) * span * 0.36;
      const py =
        mix(ay, y + (b.y - 310) * flowerScale, u) +
        sin(angle) * distance * 0.84 -
        burst * span * 0.08 +
        (1 - enter) * span * 0.17;
      const glyph = u < 0.34 + 0.3 * p.power ? a : b;
      const width = mix(7.4 * env, 6.05 * flowerScale, u) * (1 - 0.2 * burst);
      const height = mix(11.6 * env, 9.8 * flowerScale, u) * (1 - 0.2 * burst);
      context.globalAlpha = enter * (1 - 0.25 * burst) * mix(p.uniqueA ? 1 : 0, p.uniqueB ? 1 : 0, u);
      context.drawImage(
        atlas,
        glyph.u,
        glyph.v,
        glyphWidth,
        glyphHeight,
        px - width * 0.5,
        py - height * 0.5,
        width,
        height
      );
    }
    context.globalAlpha = 1;
  }

  function read() {
    ready = true;
    dialog.classList.add('reading');
    actionLabel.textContent = 'Replay';
    measure();
  }

  function draw(now) {
    if (!dialog.open || document.hidden || !context) return;
    const elapsed = Math.max(0, now - start);
    if (!ready && elapsed >= timeToRead) read();
    paint(elapsed);
    if (!motion.matches || !ready) frame = requestAnimationFrame(draw);
  }

  function play(skip) {
    cancelAnimationFrame(frame);
    reader.scrollTop = 0;
    dialog.classList.remove('reading');
    ready = false;
    actionLabel.textContent = 'Read now';
    if (!context) {
      read();
      action.hidden = true;
      return;
    }
    prepare();
    measure();
    start = performance.now() - (skip ? timeToRead : 0);
    draw(performance.now());
  }

  close.addEventListener('click', () => dialog.close());
  action.addEventListener('click', () => play(!ready));
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    dialog.classList.remove('reading');
    canvas.width = canvas.height = 1;
    onClose();
  });

  function refresh() {
    if (!dialog.open || document.hidden) return;
    cancelAnimationFrame(frame);
    measure();
    draw(performance.now());
  }

  window.addEventListener('resize', refresh);
  document.addEventListener('visibilitychange', refresh);

  return function showLetter() {
    dialog.showModal();
    play(motion.matches);
  };
}
