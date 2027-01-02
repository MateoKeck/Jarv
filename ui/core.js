'use strict';
// Project a rotating field of particles, filaments, and satellites onto the room.
// Only the voice states animate the field. No synthetic metrics or microphone reads.
const reactor = (() => {
  const TAU = 2 * Math.PI;
  const { sin, cos, abs, sqrt, pow, max, min } = Math;
  let canvas,
    ctx,
    frame = 0,
    last = 0,
    angle = 0,
    pitch = 0,
    phase = 'ready',
    t = 0,
    active = 0;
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
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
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
    halo(0, 0, 278, 'rgba(35,133,255,.46)');
    halo(0, 0, 202, 'rgba(45,163,250,.20)');
    const proj = (x, y, z) => {
      const u = c * x - s * z,
        v = s * x + c * z,
        up = y * cp - v * sp,
        depth = y * sp + v * cp;
      const fac = radius / (1 - depth * 0.16);
      return [(u * 0.956 - up * 0.293) * fac, (up * 0.956 + u * 0.293) * fac, depth];
    };
    // Mechanical outer scale and slow counter-rotating rings.
    ctx.globalAlpha = 0.65;
    arc(239, 0, TAU, aqua + '45', 0.78);
    arc(209, 0, TAU, aqua + '36', 0.8);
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
    let colors =
      phase === 'listening'
        ? ['#7cfadc', '#92ffe3', '#47b9fa']
        : phase === 'thinking'
          ? ['#909afd', '#cfc5ff', '#6dc9ff']
          : ['#60dfff', '#afeaff', '#568ffe'];
    for (const node of nodes) {
      const { x, y, z, a, b, h } = node;
      const band = sin(6 * b + 3 * a + 1.9 * sin(3 * x + t * 0.28) - t * 0.86);
      const warp =
        0.052 * band +
        sin(x * 6 + sin(3 * z + t * 0.24) + t * 0.56) * 0.039 +
        cos(z * 6.8 - y * 4.1 + t * 0.56) * 0.027 +
        sin(x * 12 + y * 5 + z * 2 - t) * 0.013;
      const f = 1 + warp * (1 + active * 0.83);
      const [u, v, d] = proj(x * f, y * f, z * f);
      const ridge = pow(0.5 + 0.5 * band, 9),
        light = clamp((d + 1.1) * 0.48, 0, 1);
      ctx.fillStyle = band < -0.58 ? colors[2] : ridge > 0.16 ? colors[1] : colors[0];
      ctx.globalAlpha = min(1, 0.15 + light * 0.44 + ridge * 0.37);
      const size = 1.08 + light * 0.39 + ridge * 0.57 + (h - 0.5) * 0.7;
      ctx.fillRect(u, v, size, size);
    }
    ctx.globalAlpha = 1;
    for (let j = 0; j < 24; j++) {
      const lat = (TAU * j) / 24,
        r = 0.74 + 0.12 * cos(lat + t * 0.4);
      ctx.lineWidth = 1;
      ctx.strokeStyle = aqua + (j % 4 === 0 ? '70' : '40');
      ctx.beginPath();
      for (let i = 0; i <= 125; i++) {
        const v = (i * TAU) / 125,
          dx = r * cos(v) + 0.07 * sin(v * 3 + t * 0.43 + lat);
        const dy = sin(v) * 0.38 + 0.23 * sin(2 * v - t * 0.43 + lat),
          dz = r * sin(v);
        const [x, y] = proj(dx, dy, dz);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    for (const [x, y, z, salt] of sparks) {
      const [u, v, depth] = proj(x, y, z);
      const bright = pow(0.52 + 0.48 * sin(t + salt * 18), 4);
      ctx.globalAlpha = 0.12 + 0.71 * bright;
      if (bright > 0.75 && salt > 0.75) halo(u, v, 8, '#b3edff', 0.24);
      ctx.fillStyle = aqua;
      ctx.fillRect(u, v, 1.7 + depth * 0.36, 1.7 + depth * 0.36);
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
  function draw(now) {
    if (!canvas?.isConnected || document.hidden || S.area !== 'jarvis' || assistantPage !== 'command') {
      frame = 0;
      return;
    }
    frame = requestAnimationFrame(draw);
    const reduce = lessMotion();
    // Full speed while it listens, thinks or speaks. Slower at rest, and slower still when
    // Jarv is behind other apps or nobody has touched it for a minute.
    const resting = phase === 'ready' || phase === 'idle',
      away = !appActive || Date.now() - lastInput > 60000;
    if (now - last < (reduce ? 500 : !resting ? 32 : away ? 120 : 48)) return;
    const dt = clamp((now - last) / 1000, 0, 0.13);
    last = now;
    const pulse =
      phase === 'speaking'
        ? 0.8 + 0.4 * sin(now * 0.011) + 0.2 * sin(now * 0.025)
        : phase === 'listening'
          ? 0.75
          : phase === 'thinking'
            ? 1.07
            : 0;
    active = reduce ? 0 : active + (pulse - active) * 0.29;
    if (!reduce) t += dt * (1 + active * 0.93);
    paint();
  }
  function start(el) {
    if (frame) cancelAnimationFrame(frame);
    canvas = el;
    ctx = el.getContext('2d');
    if (!ctx) return;
    el.parentElement.onpointermove = (e) => {
      if (lessMotion()) return;
      const r = el.getBoundingClientRect();
      angle = clamp((e.clientX - r.x) / r.width - 0.5, -0.5, 0.5) * 0.94;
      pitch = clamp((e.clientY - r.y) / r.height - 0.5, -0.5, 0.5) * 0.4;
    };
    paint();
    frame = requestAnimationFrame(draw);
  }
  return {
    start,
    mode: (state) => (phase = state),
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
})();
