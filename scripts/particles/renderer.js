import { clamp, smooth } from '../math.js';
import { buildParticleModel, FLOATS_PER_VERTEX } from './models.js';
import { vertexShader, fragmentShader } from './shaders.js';

const VERTEX_BYTES = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;

// One drawing surface for the bouquet and the heart. Only show() starts a reveal.
export function createParticles(cv, motion) {
  const { sin, cos, abs, sqrt, pow } = Math;
  const gl = cv.getContext('webgl', { antialias: true, alpha: false });
  const bloomDuration = 3.12;
  const camera = { w: 8.7, y: 0.1, spanY: 3.04, spanX: 2.2 };
  let mode = null;
  let buffers;
  let progress = 0;
  let time = 0;
  let last = 0;
  let paused = false;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const loc = {};
  const U = {};
  if (gl) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragmentShader));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    gl.useProgram(prog);
    for (const n of ['aPos', 'aCol', 'aVec', 'aSF']) {
      loc[n] = gl.getAttribLocation(prog, n);
    }
    for (const n of [
      'uR',
      'uT',
      'uF',
      'uAsp',
      'uPs',
      'uAlpha',
      'uBias',
      'uPass',
      'uCamW',
      'uCamY',
      'uBloom',
      'uFlowers',
    ]) {
      U[n] = gl.getUniformLocation(prog, n);
    }
  }

  function makeBuf(arr) {
    if (!gl) return { data: arr.values, n: arr.count };
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr.values.subarray(0, arr.count * FLOATS_PER_VERTEX), gl.STATIC_DRAW);
    return { b, n: arr.count };
  }

  function bindBuf(o) {
    gl.bindBuffer(gl.ARRAY_BUFFER, o.b);
    [
      ['aPos', 3, 0],
      ['aCol', 3, 12],
      ['aVec', 3, 24],
      ['aSF', 2, 36],
    ].forEach(([n, s, off]) => {
      gl.enableVertexAttribArray(loc[n]);
      gl.vertexAttribPointer(loc[n], s, gl.FLOAT, false, VERTEX_BYTES, off);
    });
  }

  // Generate small batches ahead of time, then keep the uploaded buffers.
  // This avoids a large synchronous model build at the moment the box opens.
  const cache = new Map();
  const bouquet = buildParticleModel('flowers', !gl);

  function upload(kind, model) {
    const prepared = {};
    for (const [name, data] of Object.entries(model)) prepared[name] = makeBuf(data);
    cache.set(kind, prepared);
  }

  function warmBouquet() {
    if (cache.has('flowers')) return;
    const deadline = performance.now() + 7;
    do {
      const batch = bouquet.next();
      if (batch.done) {
        upload('flowers', batch.value);
        return;
      }
    } while (performance.now() < deadline);

    if ('requestIdleCallback' in window) requestIdleCallback(warmBouquet, { timeout: 60 });
    else setTimeout(warmBouquet, 12);
  }

  function getBuffers(kind) {
    if (!cache.has(kind)) {
      const builder = kind === 'flowers' ? bouquet : buildParticleModel(kind);
      let model = builder.next();
      while (!model.done) model = builder.next();
      upload(kind, model.value);
    }
    return cache.get(kind);
  }

  let W,
    H,
    DPR,
    dirty = true;

  // Software projection for devices that have hardware acceleration disabled.
  let ctx, pixels, depth;
  function resize2D() {
    ctx = cv.getContext('2d', { alpha: false });
    pixels = ctx.createImageData(cv.width, cv.height);
    depth = new Float32Array(cv.width * cv.height);
  }

  // A small additive halo for the software renderer.
  const violetHalo = halo('166,80,255');

  function halo(rgb) {
    const a = document.createElement('canvas');
    a.width = a.height = 64;
    const g = a.getContext('2d');
    const rad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [r, alpha] of [
      [0, 1],
      [0.055, 0.91],
      [0.19, 0.36],
      [0.48, 0.093],
      [1, 0],
    ]) {
      rad.addColorStop(r, 'rgba(' + rgb + ',' + alpha + ')');
    }
    g.fillStyle = rad;
    g.fillRect(0, 0, 64, 64);
    return a;
  }

  function light2D(R, f, ps) {
    const pts = buffers.sparks.data;
    const w = cv.width;
    const h = cv.height;
    const fade = mode === 'flowers' ? smooth(0.86, 1, progress) : smooth(0.42, 0.8, progress);
    if (!pts || !fade) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < buffers.sparks.n * FLOATS_PER_VERTEX; i += FLOATS_PER_VERTEX) {
      if (mode === 'heart' && i % (3 * FLOATS_PER_VERTEX) !== 0) continue;
      let x = pts[i];
      let y = pts[i + 1];
      let z = pts[i + 2];
      if (mode === 'heart')
        x += 0.026 * sin(y * 1.9 + time * 0.55) + 0.014 * sin(3.1 * z + x * 1.3 + time * 0.37);
      if (mode === 'heart') y += 0.018 * sin(x * 2.2 + time * 0.47 + 1.7);
      const q = R[2] * x + R[5] * y + R[8] * z;
      const factor = (f * h * 0.5) / (camera.w - q);
      const X = w * 0.5 + factor * (R[0] * x + R[6] * z - (mode === 'heart' ? 0.055 : 0));
      const Y = h * 0.5 - factor * (R[1] * x + R[4] * y + R[7] * z + camera.y);
      if (mode === 'flowers' && depth[Math.floor(Y) * w + Math.floor(X)] > q + 0.035) continue;
      const pulse = 0.74 + 0.26 * cos(2.3 * time + pts[i + 9] * 79);
      const radius = ps * 4.6;
      const intensity = mode === 'heart' ? 0.25 : 0.23;
      ctx.globalAlpha = pulse * fade * intensity;
      ctx.drawImage(violetHalo, X - radius, Y - radius, 2 * radius, 2 * radius);
    }
    ctx.restore();
  }

  function threads2D(R, f) {
    const alpha = 0.088 * smooth(0.73, 1, progress);
    if (!alpha) return;
    const { data, n } = buffers.threads;
    const w = cv.width,
      h = cv.height;
    ctx.save();
    ctx.lineWidth = Math.min(1, h / 810);
    ctx.strokeStyle = '#a189d4';
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (let i = 0; i < n * FLOATS_PER_VERTEX; i += FLOATS_PER_VERTEX) {
      const x = data[i],
        y = data[i + 1],
        z = data[i + 2];
      const q = R[2] * x + R[5] * y + R[8] * z;
      const k = (f * h * 0.5) / (camera.w - q);
      const X = w * 0.5 + k * (R[0] * x + R[6] * z),
        Y = h * 0.5 - k * (R[1] * x + R[4] * y + R[7] * z);
      if (i % (2 * FLOATS_PER_VERTEX) === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function paint2D(R, f, ps) {
    const w = cv.width;
    const h = cv.height;
    const pix = pixels.data;
    depth.fill(-20);
    new Uint32Array(pix.buffer).fill(0xff000000);
    const stage = progress;
    const stride = Math.max(1, Math.floor(650 / Math.min(w * 1.4, h)));
    const points = buffers.points.data;

    const height = smooth(0, 0.64, stage);
    const spread = 0.14 + 0.86 * smooth(0.025, 0.69, stage);
    const base = -1.12 - 1.39 * height;
    const dust = (1 - smooth(0.12, 0.67, stage)) * 0.22;

    for (let i = 0; i < buffers.points.n * FLOATS_PER_VERTEX; i += FLOATS_PER_VERTEX * stride) {
      const seed = points[i + 9];
      const off = points[i + 10];
      let x = points[i];
      let y = points[i + 1];
      let z = points[i + 2];
      let opacity = 1;

      if (stage < 1 && mode === 'flowers') {
        const closed = 1 - smooth(0.27, 0.75, stage - Math.max(0, -1 - off));
        x = (x + points[i + 6] * closed) * spread;
        y = base + (y + points[i + 7] * closed + 2.51) * (0.14 + 0.86 * height);
        z = (z + points[i + 8] * closed) * spread;
        if (dust) {
          x += dust * sin(seed * 253);
          y += dust * cos(seed * 82);
          z += dust * sin(seed * 135);
        }
        opacity = smooth(0, 0.16, stage - seed * 0.065);
      } else if (stage < 1) {
        const a = clamp((stage - 0.034 * (y + 2.65) - 0.035 * sqrt(x * x + z * z)) / 0.49);
        opacity = smooth(0, 0.2, a - 0.105 * seed);
        if (opacity < 0.01) continue;
        const closed = 1 - smooth(0.43, 0.86, stage + Math.min(0, off + 1));
        x += points[i + 6] * closed;
        y += points[i + 7] * closed;
        z += points[i + 8] * closed;
        const u = 1 - (1 - a) ** 3;
        const d = (1 - smooth(0.02, 0.7, a)) * (0.12 + 0.17 * (y + 2.65));
        x = x * (0.05 + 0.95 * u) + d * sin(seed * 253);
        y = (y + 2.51) * (0.056 + 0.944 * smooth(0, 0.97, u)) - 2.51 + d * cos(seed * 82);
        z = (z + 0.13) * (0.05 + 0.95 * u) - 0.13 + d * sin(seed * 135);
      }

      if (mode === 'heart')
        x += 0.026 * sin(y * 1.9 + time * 0.55) + 0.014 * sin(3.1 * z + x * 1.3 + time * 0.37);
      if (mode === 'heart') y += 0.018 * sin(x * 2.2 + time * 0.47 + 1.7);
      const q = R[2] * x + R[5] * y + R[8] * z;
      const k = (f * h * 0.5) / (camera.w - q);
      const px = (w * 0.5 + k * (R[0] * x + R[6] * z - (mode === 'heart' ? 0.055 : 0))) | 0;
      const py = (h * 0.5 - k * (R[1] * x + R[4] * y + R[7] * z + camera.y)) | 0;
      const sz = Math.max(1, Math.round(ps * (0.76 + 0.6 * seed)));
      if (px < 0 || px + sz >= w || py < 0 || py + sz >= h) continue;
      const light = opacity * (seed > 0.94 ? 320 : 260);

      for (let j = 0; j < sz; j++) {
        for (let m = 0; m < sz; m++) {
          const p = (py + j) * w + (px + m);
          if (depth[p] > q) continue;
          depth[p] = q;
          const idx = p * 4;
          pix[idx] = points[i + 3] * light;
          pix[idx + 1] = points[i + 4] * light;
          pix[idx + 2] = points[i + 5] * light;
          pix[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
    if (buffers.threads) threads2D(R, f);
    light2D(R, f, ps);
  }

  function resize() {
    if (!mode) return;
    const limit = gl ? 2400 : mode === 'flowers' ? 1080 : 1120;
    W = Math.max(1, cv.clientWidth);
    H = Math.max(1, cv.clientHeight);
    const maxSide = mode === 'flowers' ? Math.max(W, H) : Math.max(innerWidth, innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2.5, limit / maxSide);
    cv.width = W * DPR;
    cv.height = H * DPR;
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
    else resize2D();
    dirty = true;
  }
  addEventListener('resize', resize);

  // --- Interaction ---
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const hover = { turn: 0, target: 0 };
  const zoom = { cur: 1, target: 1 };
  const pointers = new Map();
  let pinch = 0;
  function scaleBy(factor) {
    zoom.target = clamp(zoom.target * factor, 0.55, 2.6);
  }
  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  cv.addEventListener('pointerdown', e => {
    if (mode !== 'flowers' || e.button !== 0) return;
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) pinch = distance();
  });

  cv.addEventListener('pointermove', e => {
    const pointer = pointers.get(e.pointerId);
    if (!pointer) {
      if (e.pointerType === 'mouse' && mode === 'flowers' && !paused && !pointers.size) {
        hover.target = 0.4 * (e.clientX / W - 0.5);
      }
      return;
    }
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (pointers.size === 1) {
      mouse.tx += (dx * 4.5) / Math.min(W, H);
      mouse.ty = clamp(mouse.ty + (dy * 3.1) / Math.min(W, H), -1.25, 1.25);
    } else {
      const d = distance();
      if (pinch > 1) scaleBy(d / pinch);
      pinch = d;
    }
  });

  cv.addEventListener('pointerleave', () => {
    hover.target = 0;
  });

  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size >= 2) pinch = distance();
  }
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    cv.addEventListener(ev, release);
  }

  addEventListener(
    'wheel',
    e => {
      if (mode !== 'flowers') return;
      e.preventDefault();
      scaleBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.028 : 0.0013)));
    },
    { passive: false }
  );

  addEventListener('keydown', e => {
    if (mode !== 'flowers' || (e.target instanceof HTMLButtonElement && ['Enter', ' '].includes(e.key)))
      return;
    switch (e.key) {
      case ' ':
        if (!e.repeat) paused = !paused;
        break;
      case 'ArrowLeft':
        mouse.tx -= 0.16;
        break;
      case 'ArrowRight':
        mouse.tx += 0.16;
        break;
      case 'ArrowUp':
        mouse.ty = Math.max(-1.25, mouse.ty - 0.14);
        break;
      case 'ArrowDown':
        mouse.ty = Math.min(1.25, mouse.ty + 0.14);
        break;
      case '+':
      case '=':
        scaleBy(1.15);
        break;
      case '-':
        scaleBy(1 / 1.15);
        break;
      case '0':
      case 'Home':
        mouse.tx = mouse.ty = hover.target = hover.turn = 0;
        zoom.target = 1;
        break;
      default:
        return;
    }
    e.preventDefault();
  });

  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    dirty = true;
  });
  cv.addEventListener('webglcontextrestored', () => location.reload());

  function show(kind) {
    mode = kind;
    buffers = getBuffers(kind);
    camera.w = kind === 'heart' ? 8.7 : 17;
    camera.y = 0;
    camera.spanY = kind === 'heart' ? 2.46 : 3.05;
    camera.spanX = kind === 'heart' ? 2.46 : 1.92;
    mouse.x = mouse.y = mouse.tx = mouse.ty = 0;
    hover.turn = hover.target = 0;
    zoom.cur = zoom.target = 1;
    paused = motion.matches;
    time = motion.matches ? bloomDuration : 0;
    progress = motion.matches ? 1 : 0;
    resize();
    last = performance.now();
    frame(last);
  }

  function stop() {
    pointers.clear();
    mode = null;
  }

  function frame(now) {
    if (!mode || document.hidden) return;
    if (!dirty && now - last < (gl ? 15 : 32)) return;
    const dt = clamp((now - last) / 1000, 0, 0.3);
    last = now;
    const changing =
      abs(mouse.tx - mouse.x) + abs(mouse.ty - mouse.y) + abs(zoom.target - zoom.cur) > 0.00001;
    if (!dirty && paused && !changing) return;
    dirty = false;

    if (!paused) {
      time += dt;
      const duration = mode === 'flowers' ? bloomDuration : 2.42;
      progress = Math.min(1, time / duration);
    }
    const ease = 1 - Math.exp(-13 * dt);
    mouse.x += (mouse.tx - mouse.x) * ease;
    mouse.y += (mouse.ty - mouse.y) * ease;
    zoom.cur += (zoom.target - zoom.cur) * ease;

    if (!paused) hover.turn += (hover.target - hover.turn) * (1 - Math.exp(-3.8 * dt));
    const ay = sin(time * 0.34) * (mode === 'flowers' ? 0.16 : 0.13) + mouse.x + hover.turn;
    const ax = sin(time * 0.22 + 1) * (mode === 'flowers' ? 0.025 : 0.046) + mouse.y;
    const cy = cos(ay),
      sy = sin(ay),
      cx = cos(ax),
      sx = sin(ax);
    const R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
    const asp = cv.width / cv.height;
    const beat =
      mode === 'heart'
        ? 1 +
          0.031 * pow(0.5 + 0.5 * cos(time * 4.4), 8) +
          0.012 * pow(0.5 + 0.5 * cos(time * 4.4 - 1.6), 10)
        : 1;
    const baseF = beat * Math.min(camera.w / camera.spanY, (camera.w * asp) / camera.spanX);
    const ps =
      mode === 'heart'
        ? Math.max(1.1, Math.min(cv.height, cv.width * 1.4) * 0.0024 * sqrt(zoom.cur))
        : Math.max(1, Math.min(cv.height, cv.width * 1.59) * (gl ? 0.00169 : 0.00185) * sqrt(zoom.cur));

    const focalLength = baseF * zoom.cur;
    if (gl) paintWebGL(R, focalLength, ps, asp);
    else paint2D(R, focalLength, ps);
  }

  function paintWebGL(R, focalLength, ps, asp) {
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    gl.uniformMatrix3fv(U.uR, false, R);
    gl.uniform1f(U.uT, time);
    gl.uniform1f(U.uAsp, asp);
    gl.uniform1f(U.uCamW, camera.w);
    gl.uniform1f(U.uCamY, camera.y);
    gl.uniform1f(U.uF, focalLength);
    gl.uniform1f(U.uPs, ps);
    gl.uniform1i(U.uFlowers, mode === 'flowers' ? 1 : 0);
    gl.uniform1f(U.uBloom, progress);

    gl.disable(gl.BLEND);
    gl.uniform1f(U.uAlpha, 1);
    gl.uniform1f(U.uBias, 0);
    gl.uniform1f(U.uPass, 0);
    bindBuf(buffers.points);
    gl.drawArrays(gl.POINTS, 0, buffers.points.n);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (buffers.threads) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(U.uPass, 1);
      gl.uniform1f(U.uAlpha, 0.107);
      bindBuf(buffers.threads);
      gl.drawArrays(gl.LINES, 0, buffers.threads.n);
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform1f(U.uPass, 2);
    gl.uniform1f(U.uBias, 0.002);
    gl.uniform1f(U.uAlpha, mode === 'heart' ? 0.078 : 0.105);
    bindBuf(buffers.sparks);
    gl.drawArrays(gl.POINTS, 0, buffers.sparks.n);
  }

  motion.addEventListener('change', () => {
    paused = motion.matches;
    if (paused) {
      progress = 1;
      time = Math.max(time, bloomDuration);
    }
    dirty = true;
  });

  return { show, frame, stop, warmBouquet };
}
