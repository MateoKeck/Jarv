'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Reels } = require('../ui/model.js');
const code = '555555555555555555555555';
const timeline = () => ({
  mode: 'fit',
  mute: true,
  clips: [1, 2].map((i) => ({
    name: 'private' + i + '.mov',
    id: 'x' + String(i).padStart(24, '0'),
    size: 99999,
    ms: 9000 + i,
    start: 0,
    end: 2345,
    pos: i * 15,
  })),
});
const head = 'Cuts ' + code + '\n';

test('numbered requests round-trip cuts without embedding filenames, sizes or file references', () => {
  const original = timeline();
  const request = Reels.cutRequest(original, code, 'Open with the view in clip 2.');
  assert.ok(request.includes('Open with the view in clip 2.'));
  assert.ok(request.includes('2 · 9.002'));
  for (const clip of original.clips)
    for (const secret of [clip.name, clip.id, clip.size])
      assert.equal(request.includes(String(secret)), false);
  const rows = request.slice(request.lastIndexOf(head));
  assert.deepEqual(Reels.parseCuts(original, code, rows), original);
});

test('a plain text reply reorders existing clips while preserving framing, sound and precision', () => {
  const r = timeline(),
    before = JSON.stringify(r);
  const reply = '```text\r\n' + head + '2 1.2 9.002\r\n1 0.001 0.101\r\n```';
  const next = Reels.parseCuts(r, code, reply);
  assert.deepEqual(next, {
    ...r,
    clips: [
      { ...r.clips[1], start: 1200, end: 9002 },
      { ...r.clips[0], start: 1, end: 101 },
    ],
  });
  assert.equal(Reels.total(next), 7902);
  assert.equal(JSON.stringify(r), before);
});

test('a reply must match the current timeline and contain exactly one bounded cut per clip', () => {
  const r = timeline();
  const ok = '1 0 1\n2 2 3';
  assert.throws(() => Reels.parseCuts(r, 'new', head + ok), /current request/);
  for (const reply of [
    ok,
    head + ok + '\nextra',
    head + '2 0 1',
    head + '1 0 1\n1 0 1',
    head + '1 0 1\n3 0 1',
    head + '1 -1 0\n2 0 1',
    head + '1 0 0.099\n2 0 1',
    head + '1 0 9.002\n2 0 1',
    head + '1 0 1.1234\n2 0 1',
    head + '1 0 NaN\n2 0 1',
    head + '1 0 1\n2 0 1 private.mov',
    head + ok + ' '.repeat(3000),
  ])
    assert.throws(() => Reels.parseCuts(r, code, reply));
  r.clips[0].ms = 180000;
  assert.throws(() => Reels.parseCuts(r, code, head + '1 0 180\n2 0 0.1'), /180 seconds/);
  assert.throws(() => Reels.cutRequest(Reels.empty(), code, ''), /Add videos/);
});
