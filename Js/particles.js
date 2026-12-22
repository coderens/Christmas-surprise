'use strict';

// One drawing surface for the bouquet and the heart. Only show() starts a reveal.
function createParticles(cv, motion) {
  const { clamp, smooth } = CardMath;
  const { sin, cos, abs, sqrt, pow } = Math;
  const gl = cv.getContext('webgl', { antialias: true, alpha: false });
  const camera = { w: 8.7, y: .10, spanY: 3.04, spanX: 2.2 };
  let mode = null;
  let buffers;
  let progress = 0;
  let time = 0;
  let last = 0;
  let paused = false;

  const vertexShader = `
    attribute vec3 aPos, aCol, aVec;
    attribute vec2 aSF;
    uniform mat3 uR;
    uniform bool uFlowers;
    uniform float uT, uF, uAsp, uPs, uAlpha, uBias, uCamW, uCamY, uBloom;
    uniform mediump float uPass;
    varying mediump vec4 vC;

    vec3 flow(vec3 p, float t) {
      return vec3(
        sin(p.y*1.9+t*0.55)+0.6*sin(p.z*3.1+p.x*1.3+t*0.37),
        sin(p.x*2.2+t*0.47+1.7)+0.6*sin(p.z*2.7-t*0.41+p.y*0.9),
        sin(p.x*2.9+p.y*1.1+t*0.43)+0.6*sin(p.y*2.5-t*0.52));
    }

    void main() {
      float s = aSF.x;
      // Flower positions grow around one shared base. Petals open around
      // their individual stems, without rewinding the earlier growth.
      vec3 p;
      float unfurl;
      float fade;
      if (uFlowers) {
        float height = smoothstep(0., .64, uBloom);
        unfurl = smoothstep(.025, .69, uBloom);
        float delay = max(0., -1. - aSF.y);
        float opening = smoothstep(.29, .86, uBloom - delay);
        p = aPos + aVec * (1. - opening);
        p.xz *= mix(.14, 1., unfurl);
        p.y = mix(-1.12, -2.51, height) + (p.y + 2.51) * mix(.14, 1., height);
        fade = smoothstep(0., .15, uBloom);
        if (uPass == 1.) fade *= smoothstep(.08, .43, uBloom);
      } else {
        float hn = clamp((aPos.y+2.65)/4.97,0.,1.);
        float delay = hn*.17 + .035*length(aPos.xz);
        float b = clamp((uBloom-delay)/.49, 0., 1.);
        unfurl = 1.-pow(1.-b,3.);
        float opening = smoothstep(.43,.86,uBloom+min(0.,aSF.y+1.));
        p = aPos + aVec*(1.-opening);
        vec3 anchor = vec3(0.,-2.51,-.13);
        vec3 rel = p-anchor;
        float tw = (1.-unfurl)*1.26;
        rel.xz = mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*rel.xz;
        rel.xz *= mix(.05,1.,unfurl);
        rel.y *= mix(.056,1.,smoothstep(0.,.97,unfurl));
        p = anchor+rel;
        float scatter = (1.-smoothstep(.02,.7,b))*(.12+.85*hn);
        p += scatter * vec3(sin(s*253.), cos(s*82.), sin(s*135.));
        fade = smoothstep(0., .20, b - .105 * s);
      }
      p += .028*flow(p,uT) + .005*flow(p*3.7+4.,uT*1.9);
      p += .0025*vec3(sin(uT*2.3+s*90.), cos(uT*2.9+s*70.), sin(uT*1.7+s*50.));
      vec3 q = uR*p;
      q.x -= .055;
      float w = uCamW-q.z;
      gl_Position = vec4(q.x*uF/uAsp,(q.y+uCamY)*uF,(-q.z*.15-uBias)*w,w);
      float pulse = .91+.09*sin(2.*uT+429.*s);
      gl_PointSize = uPs*(.52+.58*unfurl)*uCamW/w*(.83+.32*s);
      if(uPass>1.5) gl_PointSize *= (6.+3.*pulse)*max(1.,aSF.y)*(1.+.28*sin(uT*2.+s*101.));
      vC = vec4(aCol*(.22+.78*fade)*(.95+.09*pulse),uAlpha*fade);
    }
  `;

  const fragmentShader = `
    precision mediump float;
    uniform mediump float uPass;
    varying mediump vec4 vC;

    void main() {
      if(vC.a<.001) discard;
      vec4 color = vC;
      if (uPass!=1.) {
        vec2 pos = gl_PointCoord*2.-1.;
        float r2 = dot(pos,pos);
        if (r2>1.) discard;
        if(uPass>1.5) color.a *= (1.-r2)*(1.-r2)*(1.-r2);
        else color.rgb *= 1.055-.14*r2;
      }
      gl_FragColor=color;
    }
  `;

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
    for (const n of ['uR', 'uT', 'uF', 'uAsp', 'uPs', 'uAlpha', 'uBias', 'uPass', 'uCamW', 'uCamY', 'uBloom', 'uFlowers']) {
      U[n] = gl.getUniformLocation(prog, n);
    }
  }

  function makeBuf(arr) {
    if (!gl) return { data: arr.values, n: arr.count };
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr.values.subarray(0, arr.count * 11), gl.STATIC_DRAW);
    return { b, n: arr.count };
  }

  function bindBuf(o) {
    gl.bindBuffer(gl.ARRAY_BUFFER, o.b);
    [['aPos', 3, 0], ['aCol', 3, 12], ['aVec', 3, 24], ['aSF', 2, 36]].forEach(([n, s, off]) => {
      gl.enableVertexAttribArray(loc[n]);
      gl.vertexAttribPointer(loc[n], s, gl.FLOAT, false, 44, off);
    });
  }

  // Generate small batches ahead of time, then keep the uploaded buffers.
  // This avoids a large synchronous model build at the moment the box opens.
  const cache = new Map();
  const bouquet = buildParticleModel('flowers');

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

  let W, H, DPR, dirty = true;

  // Software projection for devices that have hardware acceleration disabled.
  let ctx, pixels, depth;
  function resize2D() {
    ctx = cv.getContext('2d', { alpha: false });
    pixels = ctx.createImageData(cv.width, cv.height);
    depth = new Float32Array(cv.width * cv.height);
  }

  // A small additive halo for the software renderer.
  const amberHalo = halo('255,182,64');
  const violetHalo = halo('166,80,255');

  function halo(rgb) {
    const a = document.createElement('canvas');
    a.width = a.height = 64;
    const g = a.getContext('2d');
    const rad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [r, alpha] of [[0, 1], [.055, .91], [.19, .36], [.48, .093], [1, 0]]) {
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
    const fade = mode === 'flowers' ? smooth(.86, 1, progress) : smooth(.42, .8, progress);
    if (!pts || !fade) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < buffers.sparks.n * 11; i += 11) {
      const k = pts[i + 10];
      if (k <= 0 && i % 33 !== 0) continue;
      let x = pts[i];
      let y = pts[i + 1];
      let z = pts[i + 2];
      x += .026 * sin(y * 1.9 + time * .55) + .014 * sin(3.1 * z + x * 1.3 + time * .37);
      y += .018 * sin(x * 2.2 + time * .47 + 1.7);
      const depth = R[2] * x + R[5] * y + R[8] * z;
      const factor = f * h * .5 / (camera.w - depth);
      const X = w * .5 + factor * (R[0] * x + R[6] * z - .055);
      const Y = h * .5 - factor * (R[1] * x + R[4] * y + R[7] * z + camera.y);
      const warm = pts[i + 4] > .62 && k > 0;
      const pulse = .74 + .26 * cos(2.3 * time + pts[i + 9] * 79);
      const radius = ps * (k === 4 ? 39 : k === 3 ? 22 : k > 0 ? 8 * k : 4.6);
      const intensity = k === 4 ? .087 : k === 3 ? .38 : k > 0 ? .95 : mode === 'heart' ? .25 : .12;
      ctx.globalAlpha = pulse * fade * intensity;
      ctx.drawImage(warm ? amberHalo : violetHalo, X - radius, Y - radius, 2 * radius, 2 * radius);
    }
    ctx.restore();
  }

  function paint2D(R, f, ps) {
    const w = cv.width;
    const h = cv.height;
    const pix = pixels.data;
    depth.fill(-20);
    pix.fill(0);
    const stage = progress;
    const stride = Math.max(1, Math.floor(650 / Math.min(w * 1.4, h)));
    const points = buffers.points.data;

    const height = smooth(0, .64, stage);
    const spread = .14 + .86 * smooth(.025, .69, stage);
    const base = -1.12 - 1.39 * height;
    const flowerAlpha = smooth(0, .15, stage);

    for (let i = 0; i < buffers.points.n * 11; i += 11 * stride) {
      const seed = points[i + 9];
      const off = points[i + 10];
      let x = points[i];
      let y = points[i + 1];
      let z = points[i + 2];
      let opacity = 1;

      if (stage < 1 && mode === 'flowers') {
        const closed = 1 - smooth(.29, .86, stage - Math.max(0, -1 - off));
        x = (x + points[i + 6] * closed) * spread;
        y = base + (y + points[i + 7] * closed + 2.51) * (.14 + .86 * height);
        z = (z + points[i + 8] * closed) * spread;
        opacity = flowerAlpha;
      } else if (stage < 1) {
        const a = clamp((stage - .034 * (y + 2.65) - .035 * sqrt(x * x + z * z)) / .49);
        opacity = smooth(0, .2, a - .105 * seed);
        if (opacity < .01) continue;
        const closed = 1 - smooth(.43, .86, stage + Math.min(0, off + 1));
        x += points[i + 6] * closed;
        y += points[i + 7] * closed;
        z += points[i + 8] * closed;
        const u = 1 - (1 - a) ** 3;
        const d = (1 - smooth(.02, .7, a)) * (.12 + .17 * (y + 2.65));
        x = x * (.05 + .95 * u) + d * sin(seed * 253);
        y = (y + 2.51) * (.056 + .944 * smooth(0, .97, u)) - 2.51 + d * cos(seed * 82);
        z = (z + .13) * (.05 + .95 * u) - .13 + d * sin(seed * 135);
      }

      x += .026 * sin(y * 1.9 + time * .55) + .014 * sin(3.1 * z + x * 1.3 + time * .37);
      y += .018 * sin(x * 2.2 + time * .47 + 1.7);
      const q = R[2] * x + R[5] * y + R[8] * z;
      const k = f * h * .5 / (camera.w - q);
      const px = (w * .5 + k * (R[0] * x + R[6] * z - .055)) | 0;
      const py = (h * .5 - k * (R[1] * x + R[4] * y + R[7] * z + camera.y)) | 0;
      const sz = Math.max(1, Math.round(ps * (.76 + .6 * seed)));
      if (px < 0 || px + sz >= w || py < 0 || py + sz >= h) continue;
      const light = opacity * (seed > .94 ? 320 : 260);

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
    light2D(R, f, ps);
  }

  function resize() {
    if (!mode) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2.5, (gl ? 2400 : 1120) / Math.max(innerWidth, innerHeight));
    W = Math.max(1, cv.clientWidth);
    H = Math.max(1, cv.clientHeight);
    cv.width = W * DPR;
    cv.height = H * DPR;
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
    else resize2D();
    dirty = true;
  }
  addEventListener('resize', resize);

  // --- Interaction ---
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const zoom = { cur: 1, target: 1 };
  const pointers = new Map();
  let pinch = 0;
  function scaleBy(factor) { zoom.target = clamp(zoom.target * factor, .55, 2.6); }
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
    if (!pointer) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (pointers.size === 1) {
      mouse.tx += dx * 4.5 / Math.min(W, H);
      mouse.ty = clamp(mouse.ty + dy * 3.1 / Math.min(W, H), -1.25, 1.25);
    } else {
      const d = distance();
      if (pinch > 1) scaleBy(d / pinch);
      pinch = d;
    }
  });

  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size >= 2) pinch = distance();
  }
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    cv.addEventListener(ev, release);
  }

  addEventListener('wheel', e => {
    if (mode !== 'flowers') return;
    e.preventDefault();
    scaleBy(Math.exp(-e.deltaY * (e.deltaMode ? .028 : .0013)));
  }, { passive: false });

  addEventListener('keydown', e => {
    if (mode !== 'flowers' || (e.target instanceof HTMLButtonElement && ['Enter', ' '].includes(e.key))) return;
    switch (e.key) {
      case ' ': if (!e.repeat) paused = !paused; break;
      case 'ArrowLeft': mouse.tx -= .16; break;
      case 'ArrowRight': mouse.tx += .16; break;
      case 'ArrowUp': mouse.ty = Math.max(-1.25, mouse.ty - .14); break;
      case 'ArrowDown': mouse.ty = Math.min(1.25, mouse.ty + .14); break;
      case '+': case '=': scaleBy(1.15); break;
      case '-': scaleBy(1 / 1.15); break;
      case '0': case 'Home': mouse.tx = mouse.ty = 0; zoom.target = 1; break;
      default: return;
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
    camera.y = kind === 'heart' ? 0 : .10;
    camera.spanY = kind === 'heart' ? 2.46 : 3.04;
    camera.spanX = kind === 'heart' ? 2.46 : 2.2;
    mouse.x = mouse.y = mouse.tx = mouse.ty = 0;
    zoom.cur = zoom.target = 1;
    paused = motion.matches;
    time = 0;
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
    const dt = clamp((now - last) / 1000, 0, .3);
    last = now;
    const changing = abs(mouse.tx - mouse.x) + abs(mouse.ty - mouse.y) + abs(zoom.target - zoom.cur) > .00001;
    if (!dirty && paused && !changing) return;
    dirty = false;

    if (!paused) {
      time += dt;
      const duration = mode === 'flowers' ? 2.55 : 2.42;
      progress = Math.min(1, time / duration);
    }
    const ease = 1 - Math.exp(-13 * dt);
    mouse.x += (mouse.tx - mouse.x) * ease;
    mouse.y += (mouse.ty - mouse.y) * ease;
    zoom.cur += (zoom.target - zoom.cur) * ease;

    const ay = sin(time * .34) * .13 + mouse.x;
    const ax = sin(time * .22 + 1) * .046 + mouse.y;
    const cy = cos(ay), sy = sin(ay), cx = cos(ax), sx = sin(ax);
    const R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
    const asp = cv.width / cv.height;
    const beat = mode === 'heart'
      ? 1 + .031 * pow(.5 + .5 * cos(time * 4.4), 8) + .012 * pow(.5 + .5 * cos(time * 4.4 - 1.6), 10)
      : 1;
    const baseF = beat * Math.min(camera.w / camera.spanY, camera.w * asp / camera.spanX);
    const ps = Math.max(1.1, Math.min(cv.height, cv.width * 1.40) * (mode === 'heart' ? .0024 : .00232) * sqrt(zoom.cur));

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
    gl.depthMask(true);
    gl.uniform1f(U.uPass, 0);
    gl.uniform1f(U.uAlpha, 1);
    gl.uniform1f(U.uBias, 0);
    bindBuf(buffers.points);
    gl.drawArrays(gl.POINTS, 0, buffers.points.n);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(U.uPass, 1);
    gl.uniform1f(U.uAlpha, .086 * smooth(.59, .96, progress));
    bindBuf(buffers.links);
    gl.drawArrays(gl.LINES, 0, buffers.links.n);

    gl.uniform1f(U.uAlpha, .81);
    gl.uniform1f(U.uBias, .004);
    bindBuf(buffers.lines);
    gl.drawArrays(gl.LINES, 0, buffers.lines.n);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform1f(U.uPass, 2);
    gl.uniform1f(U.uBias, .002);
    gl.uniform1f(U.uAlpha, mode === 'heart' ? .078 : .047);
    bindBuf(buffers.sparks);
    gl.drawArrays(gl.POINTS, 0, buffers.sparks.n);
  }

  motion.addEventListener('change', () => {
    paused = motion.matches;
    if (paused) {
      progress = 1;
      time = Math.max(time, 2.55);
    }
    dirty = true;
  });

  return { show, frame, stop, warmBouquet };
}
