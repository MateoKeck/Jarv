'use strict';
// Project a rotating field of particles, filaments, and satellites onto the room.
// Only the voice states animate the field. No synthetic metrics or microphone reads.
// Cost: the field moves only while the Jarvis command page is in front, the canvas is in view,
// and Jarv has focus or a voice state is live. It runs at about 30 fps, 20 fps at rest (no
// voice state and no pointer movement for a few seconds). Reduce Motion, an unfocused window
// and a canvas out of view get one still frame, redrawn only when its look changes.
const reactor = (() => {
  const TAU = 2 * Math.PI;
  const { sin, cos, sqrt, max, min } = Math;
  let canvas,
    ctx,
    frame = 0,
    last = 0,
    angle = 0,
    pitch = 0,
    phase = 'ready',
    t = 0,
    active = 0;
  // cssW/cssH come from a ResizeObserver, so a frame never reads layout. `fresh` means the
  // canvas shows the current state; a still frame is redrawn only when it is not.
  let cssW = 0,
    cssH = 0,
    inView = true,
    fresh = false,
    moved = 0,
    watchers = [];
  let seed = 35;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const nodes = [],
    sparks = [];
  for (let j = 1; j < 95; j++) {
    const lat = Math.PI * (j / 95 - 0.5),
      y = sin(lat),
      r = cos(lat),
      n = Math.ceil(r * 158);
    const phase = rand();
    for (let i = 0; i < n; i++) {
      const a = (TAU * (i + phase)) / n;
      nodes.push({ x: r * cos(a), y, z: r * sin(a), a, b: lat, h: rand() });
    }
  }
  for (let i = 0; i < 500; i++) {
    const y = rand() * 2 - 1,
      r = sqrt(1 - y * y),
      a = rand() * TAU,
      d = 0.95 + rand() * 0.44;
    sparks.push([d * r * cos(a), d * y, d * r * sin(a), rand()]);
  }
  // The shell's wave terms split into per-node constants and per-frame angles
  // (sin(p + q) = sin p cos q + cos p sin q), so a frame costs two sines per node, not six.
  const count = nodes.length,
    NX = new Float64Array(count),
    NY = new Float64Array(count),
    NZ = new Float64Array(count),
    NH = new Float64Array(count),
    BAND = new Float64Array(count),
    S3X = new Float64Array(count),
    C3X = new Float64Array(count),
    S3Z = new Float64Array(count),
    C3Z = new Float64Array(count),
    SA = new Float64Array(count),
    CA = new Float64Array(count),
    SB = new Float64Array(count),
    CB = new Float64Array(count);
  nodes.forEach(({ x, y, z, a, b, h }, i) => {
    NX[i] = x;
    NY[i] = y;
    NZ[i] = z;
    NH[i] = h;
    BAND[i] = 6 * b + 3 * a;
    S3X[i] = sin(3 * x);
    C3X[i] = cos(3 * x);
    S3Z[i] = sin(3 * z);
    C3Z[i] = cos(3 * z);
    SA[i] = sin(z * 6.8 - y * 4.1);
    CA[i] = cos(z * 6.8 - y * 4.1);
    SB[i] = sin(x * 12 + y * 5 + z * 2);
    CB[i] = cos(x * 12 + y * 5 + z * 2);
  });
  // Filament points share one ring of angles.
  const RING_COS = [],
    RING_SIN = [];
  for (let i = 0; i <= 125; i++) {
    const v = (i * TAU) / 125;
    RING_COS.push(cos(v));
    RING_SIN.push(sin(v));
  }
  // The wide glow and the two fixed rings never move: they are drawn once per size and
  // color into a canvas-sized layer and copied in. Additive blending makes the sum the same.
  let layer = null,
    layerKey = '';
  function halo(x, y, r, color, faint = 0) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    if (faint) grad.addColorStop(0.22, 'rgba(12,162,245,' + faint + ')');
    grad.addColorStop(1, 'rgba(0,122,249,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function dot(x, y, r, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  function arc(rad, a, b, color, thick = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.arc(0, 0, rad, a, b);
    ctx.stroke();
  }
  function orbit(r, tilt, a, offset, index, opacity) {
    ctx.save();
    ctx.rotate(tilt);
    ctx.globalAlpha = opacity;
    const ry = r * (0.14 + 0.11 * sin(a * 0.38 + offset));
    ctx.strokeStyle = '#98ebff72';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, ry, 0, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const head = offset + a + i * Math.PI;
      ctx.strokeStyle = index === 0 ? '#eaffffc9' : '#abe5ffa4';
      ctx.lineWidth = 1.27;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, ry, 0, head - 0.33, head);
      ctx.stroke();
      const x = r * cos(head),
        y = ry * sin(head);
      halo(x, y, 15, '#e0faff', 0.5);
      dot(x, y, 1.9, '#e6ffff');
    }
    ctx.restore();
  }
  function backdrop(aqua, scale) {
    const w = canvas.width,
      h = canvas.height,
      key = w + 'x' + h + aqua;
    if (layerKey !== key) {
      layer = layer || document.createElement('canvas');
      layer.width = w;
      layer.height = h;
      const main = ctx;
      ctx = layer.getContext('2d');
      ctx.globalAlpha = 1;
      ctx.setTransform(scale, 0, 0, scale, w * 0.5, h * 0.5);
      ctx.globalCompositeOperation = 'lighter';
      halo(0, 0, 278, 'rgba(35,133,255,.46)');
      halo(0, 0, 202, 'rgba(45,163,250,.20)');
      ctx.globalAlpha = 0.65;
      arc(239, 0, TAU, aqua + '45', 0.78);
      arc(209, 0, TAU, aqua + '36', 0.8);
      ctx = main;
      layerKey = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, w * 0.5, h * 0.5);
  }
  // The backing store follows the display up to 2x, within about 1.5 megapixels: only the
  // largest windows on a Retina display draw a little under 2x.
  function fit() {
    const w = cssW || canvas.clientWidth,
      h = cssH || canvas.clientHeight;
    if (!w || !h) return false;
    const dpr = min(2, devicePixelRatio || 1, max(1, sqrt(1.5e6 / (w * h))));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    return true;
  }
  function paint() {
    if (!fit()) return;
    fresh = true;
    const scale = min(canvas.width, canvas.height) / 560;
    ctx.setTransform(scale, 0, 0, scale, canvas.width * 0.5, canvas.height * 0.5);
    ctx.clearRect(
      -canvas.width / scale,
      -canvas.height / scale,
      (canvas.width * 2) / scale,
      (canvas.height * 2) / scale
    );
    ctx.globalCompositeOperation = 'lighter';
    const aqua = phase === 'listening' ? '#88ffc9' : phase === 'thinking' ? '#bcacff' : '#8adfff';
    const radius = 155 + active * 7 + sin(t * 0.94) * 1.8;
    const a = angle + 0.12 * t,
      c = cos(a),
      s = sin(a),
      b = 0.48 + pitch + 0.08 * sin(t * 0.32),
      cp = cos(b),
      sp = sin(b);
    backdrop(aqua, scale);
    // Mechanical outer scale and slow counter-rotating rings.
    ctx.globalAlpha = 0.65;
    for (let i = 0; i < 120; i++) {
      const v = (i * TAU) / 120 + 0.012 * t,
        major = i % 10 === 0;
      arc(
        228,
        v,
        v + (major ? 0.008 : 0.005),
        aqua + (major ? 'ae' : '69'),
        major ? 10 : i % 5 === 0 ? 7 : 3.5
      );
    }
    for (let i = 0; i < 6; i++) {
      const v = (i * TAU) / 6 - 0.076 * t;
      arc(217, v, v + 0.66, aqua + (i % 3 ? '74' : 'c9'), i % 3 ? 1.2 : 2);
      arc(246, v + 0.51, v + 0.83, aqua + '79');
      dot(217 * cos(v), 217 * sin(v), 1.5, '#fff');
    }
    ctx.globalAlpha = 1;
    // Surface waves modulate a true 3D shell. Distant particles are dimmer.
    // The projection is written out inline (rotate, tilt, perspective) to keep frames
    // free of per-point arrays.
    const colors =
      phase === 'listening'
        ? ['#7cfadc', '#92ffe3', '#47b9fa']
        : phase === 'thinking'
          ? ['#909afd', '#cfc5ff', '#6dc9ff']
          : ['#60dfff', '#afeaff', '#568ffe'];
    const c28 = cos(t * 0.28),
      s28 = sin(t * 0.28),
      c24 = cos(t * 0.24),
      s24 = sin(t * 0.24),
      c56 = cos(t * 0.56),
      s56 = sin(t * 0.56),
      c1 = cos(t),
      s1 = sin(t),
      t86 = t * 0.86,
      t56 = t * 0.56,
      gain = 1 + active * 0.83;
    let fill = '';
    for (let i = 0; i < count; i++) {
      const x = NX[i],
        y = NY[i],
        z = NZ[i];
      const band = sin(BAND[i] + 1.9 * (S3X[i] * c28 + C3X[i] * s28) - t86);
      const warp =
        0.052 * band +
        sin(x * 6 + (S3Z[i] * c24 + C3Z[i] * s24) + t56) * 0.039 +
        (CA[i] * c56 - SA[i] * s56) * 0.027 +
        (SB[i] * c1 - CB[i] * s1) * 0.013;
      const f = 1 + warp * gain,
        X = x * f,
        Y = y * f,
        Z = z * f;
      const u = c * X - s * Z,
        w = s * X + c * Z,
        up = Y * cp - w * sp,
        depth = Y * sp + w * cp,
        fac = radius / (1 - depth * 0.16);
      const q = 0.5 + 0.5 * band,
        q2 = q * q,
        q4 = q2 * q2,
        ridge = q4 * q4 * q,
        lit = (depth + 1.1) * 0.48,
        light = lit < 0 ? 0 : lit > 1 ? 1 : lit;
      const color = band < -0.58 ? colors[2] : ridge > 0.16 ? colors[1] : colors[0];
      if (color !== fill) ctx.fillStyle = fill = color;
      ctx.globalAlpha = min(1, 0.15 + light * 0.44 + ridge * 0.37);
      const size = 1.08 + light * 0.39 + ridge * 0.57 + (NH[i] - 0.5) * 0.7;
      ctx.fillRect((u * 0.956 - up * 0.293) * fac, (up * 0.956 + u * 0.293) * fac, size, size);
    }
    ctx.globalAlpha = 1;
    const t43 = t * 0.43;
    for (let j = 0; j < 24; j++) {
      const lat = (TAU * j) / 24,
        r = 0.74 + 0.12 * cos(lat + t * 0.4);
      ctx.lineWidth = 1;
      ctx.strokeStyle = aqua + (j % 4 === 0 ? '70' : '40');
      ctx.beginPath();
      for (let i = 0; i <= 125; i++) {
        const v = (i * TAU) / 125,
          cv = RING_COS[i],
          sv = RING_SIN[i],
          dx = r * cv + 0.07 * sin(v * 3 + t43 + lat),
          dy = sv * 0.38 + 0.23 * sin(2 * v - t43 + lat),
          dz = r * sv;
        const u = c * dx - s * dz,
          w = s * dx + c * dz,
          up = dy * cp - w * sp,
          fac = radius / (1 - (dy * sp + w * cp) * 0.16),
          px = (u * 0.956 - up * 0.293) * fac,
          py = (up * 0.956 + u * 0.293) * fac;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = aqua;
    for (const [x, y, z, salt] of sparks) {
      const u = c * x - s * z,
        w = s * x + c * z,
        up = y * cp - w * sp,
        depth = y * sp + w * cp,
        fac = radius / (1 - depth * 0.16);
      const bright = sin(t + salt * 18) * 0.48 + 0.52,
        b2 = bright * bright,
        glow = b2 * b2;
      ctx.globalAlpha = 0.12 + 0.71 * glow;
      const px = (u * 0.956 - up * 0.293) * fac,
        py = (up * 0.956 + u * 0.293) * fac;
      if (glow > 0.75 && salt > 0.75) {
        halo(px, py, 8, '#b3edff', 0.24);
        ctx.fillStyle = aqua;
      }
      ctx.fillRect(px, py, 1.7 + depth * 0.36, 1.7 + depth * 0.36);
    }
    ctx.globalAlpha = 1;
    orbit(193, -0.42 + 0.08 * sin(t * 0.32), 0.65 * t, 1.4, 0, 0.95);
    orbit(203, 1.15 - 0.14 * sin(t * 0.19), 0.37 * t, 2.3, 1, 0.79);
    orbit(181, 2.34 + 0.12 * sin(t * 0.17), 0.47 * t, 0.45, 2, 0.67);
    const size = 1 + 0.13 * active + 0.044 * sin(t * 1.8);
    halo(0, 0, 97 * size, aqua, 0.38);
    halo(0, 0, 52 * size, '#edffff', 0.58);
    halo(0, 0, 25 * size, 'white');
    ctx.save();
    ctx.scale(1, 0.024);
    halo(0, 0, 175 * size, 'rgba(190,240,255,.77)');
    ctx.restore();
    ctx.save();
    ctx.rotate(-0.29);
    ctx.scale(0.065, 1);
    halo(0, 0, 55 * size, aqua);
    ctx.restore();
    dot(0, 0, 4.3, 'white');
  }
  const shown = () =>
    canvas?.isConnected && !document.hidden && S.area === 'jarvis' && assistantPage === 'command';
  // A voice state keeps the field moving in a window behind another app; at rest it holds still.
  const moving = () => inView && !lessMotion() && (document.hasFocus() || phase !== 'ready' || active > 0.01);
  function draw(now) {
    frame = 0;
    if (!shown()) return;
    if (!moving()) {
      if (!fresh) paint();
      return;
    }
    frame = requestAnimationFrame(draw);
    const rest = phase === 'ready' && active < 0.01 && now - moved > 4000;
    if (now - last < (rest ? 48 : 32)) return;
    const dt = clamp((now - last) / 1000, 0, 0.055);
    last = now;
    const pulse =
      phase === 'speaking'
        ? 0.8 + 0.4 * sin(now * 0.011) + 0.2 * sin(now * 0.025)
        : phase === 'listening'
          ? 0.75
          : phase === 'thinking'
            ? 1.07
            : 0;
    active = active + (pulse - active) * 0.29;
    t += dt * (1 + active * 0.93);
    paint();
  }
  // Wake the loop; it decides between moving, a still frame, or nothing.
  function wake() {
    if (!frame && canvas) frame = requestAnimationFrame(draw);
  }
  function start(el) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const w of watchers) w.disconnect();
    watchers = [];
    canvas = el;
    ctx = el.getContext('2d');
    if (!ctx) return;
    cssW = el.clientWidth;
    cssH = el.clientHeight;
    inView = true;
    // Under Reduce Motion the field rests: no voice pulse, no drift.
    if (lessMotion()) active = 0;
    el.parentElement.onpointermove = (e) => {
      if (lessMotion()) return;
      const r = el.getBoundingClientRect();
      angle = clamp((e.clientX - r.x) / r.width - 0.5, -0.5, 0.5) * 0.94;
      pitch = clamp((e.clientY - r.y) / r.height - 0.5, -0.5, 0.5) * 0.4;
      moved = performance.now();
      fresh = false;
      wake();
    };
    if (typeof ResizeObserver === 'function') {
      const sizes = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width === cssW && height === cssH) return;
        cssW = width;
        cssH = height;
        fresh = false;
        wake();
      });
      sizes.observe(el);
      watchers.push(sizes);
    }
    if (typeof IntersectionObserver === 'function') {
      const sight = new IntersectionObserver((entries) => {
        inView = entries.at(-1).isIntersecting;
        wake();
      });
      sight.observe(el);
      watchers.push(sight);
    }
    moved = performance.now();
    paint();
    frame = requestAnimationFrame(draw);
  }
  addEventListener('focus', wake);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => {
    if (lessMotion()) active = 0;
    fresh = false;
    wake();
  });
  return {
    start,
    mode: (state) => {
      if (state !== phase) fresh = false;
      phase = state;
      wake();
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
})();
