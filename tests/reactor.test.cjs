'use strict';
// The Jarvis reactor precomputes its per-node wave terms. This checks every particle of the
// shell against the formulas written out directly (the original drawing code), frame by frame,
// and that the field holds still when no one can see it.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

function fakeCanvas(calls) {
  const ctx = new Proxy(
    { fillStyle: '', globalAlpha: 1, canvas: null },
    {
      get(target, key) {
        if (key in target) return target[key];
        if (key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return (...args) => {
          if (key === 'fillRect') calls.push([target.fillStyle, target.globalAlpha, ...args]);
        };
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    }
  );
  return {
    width: 0,
    height: 0,
    clientWidth: 520,
    clientHeight: 520,
    isConnected: true,
    parentElement: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 520, height: 520 }),
  };
}

function load({ focused = true, reduce = false } = {}) {
  const frames = [];
  const ctx = vm.createContext({
    Math,
    Float64Array,
    S: { area: 'jarvis' },
    assistantPage: 'command',
    lessMotion: () => reduce,
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    devicePixelRatio: 1,
    performance: { now: () => 0 },
    requestAnimationFrame: (f) => frames.push(f),
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    matchMedia: () => ({ matches: reduce, addEventListener() {} }),
    document: { hidden: false, hasFocus: () => focused, createElement: () => fakeCanvas([]) },
  });
  vm.runInContext(readFileSync(require.resolve('../ui/core.js'), 'utf8') + '\nthis.reactor = reactor;', ctx);
  return { reactor: ctx.reactor, frames };
}

// The original shell, written out as it was drawn before the precomputation.
function reference(t, active, phase) {
  const TAU = 2 * Math.PI;
  const { sin, cos, pow, min } = Math;
  let seed = 35;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 4294967296);
  const nodes = [];
  for (let j = 1; j < 95; j++) {
    const lat = Math.PI * (j / 95 - 0.5),
      y = sin(lat),
      r = cos(lat),
      n = Math.ceil(r * 158);
    const ph = rand();
    for (let i = 0; i < n; i++) {
      const a = (TAU * (i + ph)) / n;
      nodes.push({ x: r * cos(a), y, z: r * sin(a), a, b: lat, h: rand() });
    }
  }
  const radius = 155 + active * 7 + sin(t * 0.94) * 1.8;
  const a = 0.12 * t,
    c = cos(a),
    s = sin(a),
    b = 0.48 + 0.08 * sin(t * 0.32),
    cp = cos(b),
    sp = sin(b);
  const proj = (x, y, z) => {
    const u = c * x - s * z,
      v = s * x + c * z,
      up = y * cp - v * sp,
      depth = y * sp + v * cp;
    const fac = radius / (1 - depth * 0.16);
    return [(u * 0.956 - up * 0.293) * fac, (up * 0.956 + u * 0.293) * fac, depth];
  };
  const colors = phase === 'thinking' ? ['#909afd', '#cfc5ff', '#6dc9ff'] : ['#60dfff', '#afeaff', '#568ffe'];
  return nodes.map(({ x, y, z, a, b, h }) => {
    const band = sin(6 * b + 3 * a + 1.9 * sin(3 * x + t * 0.28) - t * 0.86);
    const warp =
      0.052 * band +
      sin(x * 6 + sin(3 * z + t * 0.24) + t * 0.56) * 0.039 +
      cos(z * 6.8 - y * 4.1 + t * 0.56) * 0.027 +
      sin(x * 12 + y * 5 + z * 2 - t) * 0.013;
    const f = 1 + warp * (1 + active * 0.83);
    const [u, v, d] = proj(x * f, y * f, z * f);
    const ridge = pow(0.5 + 0.5 * band, 9),
      light = Math.min(1, Math.max(0, (d + 1.1) * 0.48));
    const size = 1.08 + light * 0.39 + ridge * 0.57 + (h - 0.5) * 0.7;
    return [
      band < -0.58 ? colors[2] : ridge > 0.16 ? colors[1] : colors[0],
      min(1, 0.15 + light * 0.44 + ridge * 0.37),
      u,
      v,
      size,
      size,
    ];
  });
}

function same(got, want) {
  assert.ok(got.length >= want.length, 'drew every particle');
  for (let i = 0; i < want.length; i++) {
    assert.strictEqual(got[i][0], want[i][0], 'color of particle ' + i);
    for (let k = 1; k < 6; k++)
      assert.ok(Math.abs(got[i][k] - want[i][k]) < 1e-9, 'particle ' + i + ' value ' + k);
  }
}

test('reactor shell matches the direct formulas over several frames', () => {
  const calls = [];
  const { reactor, frames } = load();
  const canvas = fakeCanvas(calls);
  reactor.start(canvas);
  const count = reference(0, 0, 'ready').length;
  same(calls.slice(0, count), reference(0, 0, 'ready'));
  // Each frame 1 s apart advances time by the 55 ms cap; a voice state eases `active` in.
  reactor.mode('thinking');
  let t = 0,
    active = 0;
  for (let k = 1; k <= 4; k++) {
    calls.length = 0;
    frames.shift()(k * 1000);
    active += (1.07 - active) * 0.29;
    t += 0.055 * (1 + active * 0.93);
    same(calls.slice(0, count), reference(t, active, 'thinking'));
  }
});

test('reactor holds a still frame when unfocused at rest or under Reduce Motion', () => {
  for (const opts of [{ focused: false }, { reduce: true }]) {
    const calls = [];
    const { reactor, frames } = load(opts);
    reactor.start(fakeCanvas(calls));
    const painted = calls.length;
    assert.ok(painted > 0, 'the still frame is drawn');
    frames.shift()(1000);
    assert.strictEqual(calls.length, painted, 'no redraw while nothing changes');
    assert.strictEqual(frames.length, 0, 'no animation loop');
    // A new voice state redraws once (colors) under Reduce Motion, and moves when unfocused.
    reactor.mode('listening');
    assert.strictEqual(frames.length, 1);
    frames.shift()(2000);
    assert.ok(calls.length > painted, 'redrawn for the new state');
    assert.strictEqual(frames.length, opts.reduce ? 0 : 1);
  }
});
