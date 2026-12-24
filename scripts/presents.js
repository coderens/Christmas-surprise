import { clamp, smooth } from './math.js';

// One box per button. The art moves along the front of the snow while the
// hit areas stay in place, including on touch screens and during rotation.
export function createPresents(buttons, gifts) {
  const views = buttons.map((button, i) => createParcelView(button, gifts[i]));

  return function drawPresents(angle, progress) {
    const turn = 0.22 * Math.sin(angle * 1.5);
    for (const [index, view] of views.entries()) {
      const phase = (index - 1) * 1.1;
      const offset = phase + turn;
      const x = 140 * (Math.sin(offset) - Math.sin(phase));
      const y = 40 * (Math.cos(offset) - Math.cos(phase));
      const appear = smooth(0.04 + 0.06 * index, 0.34 + 0.06 * index, progress);
      const size = (index === 1 ? 1.07 : 0.96) * appear;
      view.draw(angle, x, y, size);
    }
  };
}

function createParcelView(button, gift) {
  const canvas = button.querySelector('canvas');
  const pen = canvas.getContext('2d');
  const { sin, cos, abs } = Math;
  const columns = 47,
    rows = 31;
  const cell = canvas.width / columns;
  const step = canvas.height / rows;
  const pitch = 0.36;
  const cp = cos(pitch),
    sp = sin(pitch);
  const symbol = ['+', 'x', 'o', '%', '#', '8', '@'];
  const inks = [gift.paper, gift.ribbon].map(rgb =>
    Array.from({ length: 20 }, (_, level) => {
      const tint = rgb.map(c =>
        Math.round(c * Math.min(1, level / 14) + (Math.max(0, level - 14) * (255 - c)) / 6)
      );
      return 'rgb(' + tint.join(',') + ')';
    })
  );

  // A stable grain keeps the wrapping paper from flickering between frames.
  let lastAngle;
  function stitch(x, y, ribbon, light, mark) {
    const grain = ((x * 127 + y * 137 + x * y * 29) % 41) / 41;
    const tone = clamp(Math.round(light + 3 * grain), 0, 19);
    pen.fillStyle = inks[Number(ribbon)][tone];
    pen.fillText(mark || symbol[2 + Math.floor(5 * grain)], (x + 0.5) * cell, (y + 0.55) * step);
  }

  // Cast a ray through each character. Its nearest face determines the
  // lighting, the edge of the lid, and which of the two ribbons crosses it.
  function drawBox(yaw) {
    const c = cos(yaw),
      s = sin(yaw);
    const top = gift.height * 0.5;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.font = 'bold 10px monospace';
    pen.textBaseline = 'middle';
    pen.textAlign = 'center';
    pen.beginPath();
    for (let row = 0; row < rows; row++) {
      let left = columns,
        right = -1;
      const py = (15.8 - row) * 0.112;
      for (let col = 0; col < columns; col++) {
        const px = (col - 23) * 0.074;
        const across = (1 + Math.sign(s) * px * c) / Math.max(0.0001, abs(s));
        const forward = (1 - Math.sign(c) * px * s) / Math.max(0.0001, abs(c));
        const lid = (top * cp - py) / sp;
        const depth = Math.min(across, forward, lid);
        const x = px * c - depth * s;
        const z = px * s + depth * c;
        const y = (py + depth * sp) / cp;
        if (Math.max(abs(x), abs(z)) > 1.001 || y < -top) continue;
        left = Math.min(left, col);
        right = col;
        const ribbon = Math.min(abs(x), abs(z)) < 0.182;
        const onTop = depth === lid;
        const edge = onTop ? Math.max(abs(x), abs(z)) : depth === across ? abs(z) : abs(x);
        const normal = depth === across ? -Math.sign(s) * c : Math.sign(c) * s;
        const light = onTop ? 14 : 11.3 - normal * 3.2 + y * 1.45;
        const seam = !onTop && abs(y - top + 0.245) < 0.055;
        const shine = edge > 0.932 ? 2.6 : 0;
        stitch(col, row, ribbon, light + shine + (ribbon ? 1.6 : 0) - (seam ? 4 : 0), seam ? '=' : null);
      }
      if (right >= left) pen.rect(left * cell, row * step, (right - left + 1) * cell, step + 0.5);
    }
    // Keep the snow and foliage from showing through the lettering.
    pen.globalCompositeOperation = 'destination-over';
    pen.fillStyle = 'rgba(0, 0, 0, .94)';
    pen.fill();
    pen.globalCompositeOperation = 'source-over';

    // Two small loops of ribbon meet at the top of the lid.
    const center = Math.round(15.8 - (top * cp) / 0.112);
    for (const side of [-1, 1]) {
      const span = 7 + 1.5 * cos(2 * yaw);
      for (let i = 0; i <= 26; i++) {
        const f = i / 26;
        const x = 23 + side * Math.round(span * sin(f * Math.PI));
        const y = center - Math.round((2.8 + side * 0.4) * sin(f * Math.PI) + 1.3 * sin(f * 2 * Math.PI));
        stitch(x, y, true, 14, '@');
        stitch(x, y - 1, true, 12, '#');
      }
    }
    for (let x = 21; x <= 25; x++) stitch(x, center - 1, true, 16, '@');
  }

  function draw(angle, x, y, size) {
    const yaw = gift.yaw + angle;
    const pose = Math.round(yaw * 32);
    if (lastAngle !== pose) {
      drawBox(pose / 32);
      lastAngle = pose;
    }
    canvas.style.transform = 'translate(' + x + '%, ' + y + '%) scale(' + size + ')';
  }
  return { draw };
}
