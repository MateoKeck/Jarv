'use strict';
// First run: a new install starts neutral, and a saved desktop (like Mateo's, made from the old
// defaults) loads exactly as it was saved.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
global.crypto ??= webcrypto;
const m = require('../ui/model.js');
const clone = (o) => JSON.parse(JSON.stringify(o));

// The desktop every install used to start with (Daybook, AINA, Sales Copilot, Jarv and the name),
// as it sits in Mateo's saved file, with fixed IDs.
function savedLikeMateo() {
  const s = m.fresh();
  const blank = s.projects[0];
  s.projects = [
    ['Daybook', 0, 'daybook'],
    ['AINA', 1, 'aina'],
    ['Sales Copilot', 2, 'sales'],
    ['Jarv', 3, 'jarv'],
  ].map(([name, hue, seed], i) => ({ ...clone(blank), id: 'x' + 'a'.repeat(22) + '0' + (i + 1), name, hue, seed }));
  s.current = s.projects[0].id;
  s.name = 'Mateo Keck';
  return s;
}

test('a new install has one neutral workspace and no name', () => {
  const s = m.fresh();
  assert.deepEqual(
    s.projects.map((p) => [p.name, p.seed, p.hue]),
    [['My project', 'other', 0]]
  );
  assert.equal(s.current, s.projects[0].id);
  assert.equal(s.name, '');
  assert.deepEqual(s.projects[0].visible, ['codex', 'claude']);
  assert.doesNotMatch(JSON.stringify(s), /Mateo|Keck|Daybook|AINA|Sales Copilot|"Jarv"/);
});

test('a new install round-trips: the empty name stays empty instead of becoming a default', () => {
  const s = m.fresh();
  assert.deepEqual(m.readState(clone(s)), s);
});

test('a saved desktop like Mateo’s loads exactly as saved, and again after saving', () => {
  const saved = savedLikeMateo();
  saved.projects[3].note = 'Agent floor notes';
  saved.current = saved.projects[2].id;
  saved.night = true;
  const loaded = m.readState(clone(saved));
  assert.deepEqual(loaded, saved);
  assert.deepEqual(m.readState(clone(loaded)), saved);
  assert.equal(loaded.name, 'Mateo Keck');
  assert.equal(loaded.current, 'x' + 'a'.repeat(22) + '03');
  assert.deepEqual(
    loaded.projects.map((p) => [p.name, p.hue, p.seed]),
    [
      ['Daybook', 0, 'daybook'],
      ['AINA', 1, 'aina'],
      ['Sales Copilot', 2, 'sales'],
      ['Jarv', 3, 'jarv'],
    ]
  );
});

test('a saved file without a usable name loads with no name rather than someone else’s', () => {
  for (const name of [undefined, '', '   ', 42, null, 'x'.repeat(61)]) {
    const saved = savedLikeMateo();
    if (name === undefined) delete saved.name;
    else saved.name = name;
    const loaded = m.readState(clone(saved));
    assert.equal(loaded.name, '');
    // Everything else in the file is untouched.
    assert.deepEqual({ ...loaded, name: 'Mateo Keck' }, savedLikeMateo());
  }
});

test('a saved name is kept as written, padding included', () => {
  const saved = savedLikeMateo();
  saved.name = ' Ana María López ';
  assert.equal(m.readState(clone(saved)).name, ' Ana María López ');
});
