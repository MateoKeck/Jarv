'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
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
// Drive the sheet buttons and typed input without accessing the clipboard.
function draftEditor() {
  const post = { reel: timeline() };
  const buttons = new Map();
  let controls,
    serial = 0;
  const context = vm.createContext({
    Reels,
    S: { posts: [post] },
    uid: () => 'x' + (++serial).toString(16).padStart(24, '0'),
    esc: String,
    cancel: ['Cancel'],
    make: () => ({}),
    on: () => {},
    $(id, body) {
      return (body[id] ??= { append() {} });
    },
    sheet(title, html, actions) {
      buttons.clear();
      for (const [label, fn] of actions) buttons.set(label, fn);
      controls = {};
      return controls;
    },
  });
  const file = require.resolve('../ui/reels.js');
  vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
  return {
    open: (prompt) => context.cutEditor(post, prompt),
    text: (id) => controls[id].value,
    edit(id, value) {
      controls[id].value = value;
      controls[id].oninput();
    },
    press: (label) => buttons.get(label)(),
    post,
  };
}

test('reopening an untouched request with a changed description invalidates an old reply', () => {
  const d = draftEditor();
  d.open('Use the start');
  const old = d.text('#cutRequest').split('\n\n').at(-1);
  d.open('Use the end');
  assert.match(d.text('#cutRequest'), /^Use the end/);
  d.edit('#cutReply', old);
  assert.throws(() => d.press('Review cuts'), /current request/);
  assert.deepEqual(d.post.reel, timeline());
});

test('Keep and Back retain typed edits, and Replace explicitly clears a pasted reply', () => {
  const d = draftEditor();
  d.open('Before');
  const full = d.text('#cutRequest');
  const custom = 'Make it dramatic\n' + full;
  const reply = full.split('\n\n').at(-1);
  d.edit('#cutRequest', custom);
  d.edit('#cutReply', reply);
  d.open('After');
  d.press('Keep previous draft');
  d.press('Review cuts');
  d.press('Back');
  assert.equal(d.text('#cutRequest'), custom);
  assert.equal(d.text('#cutReply'), reply);
  d.open('After');
  d.press('Replace draft');
  assert.match(d.text('#cutRequest'), /^After/);
  assert.equal(d.text('#cutReply'), '');
  assert.deepEqual(d.post.reel, timeline());
});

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

// Resolve play requests out of order to exercise restart, slow loads and autoplay blocking.
function cutPlayer() {
  const requests = [], handlers = {}, button = {};
  const video = {
    style: {}, readyState: 2, pause() {},
    play: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  };
  const dialog = { open: true, addEventListener() {} };
  const controls = {
    video, '#sheet': dialog, '#pausePreview': button, '.previewTitle': {},
  };
  let frame;
  const context = vm.createContext({
    done: ['Done'],
    sheet: () => ({ isConnected: true }),
    $: (id) => controls[id],
    on: (id, fn) => { handlers[id] = fn; },
    requestAnimationFrame: (fn) => { frame = fn; },
    toast() {},
  });
  vm.runInContext(readFileSync(require.resolve('../ui/reels.js'), 'utf8'), context);
  const recipe = timeline();
  const links = new Map(recipe.clips.map((c, i) => [c.id, { url: 'clip' + i }]));
  context.playBrowserCut(recipe, links);
  return {
    requests, video, button,
    restart: handlers['#restartCuts'],
    toggle: handlers['#pausePreview'],
    tick: () => frame(),
  };
}

test('restarting a cut invalidates the old metadata handler and pending play', async () => {
  const v = cutPlayer();
  const oldLoad = v.video.onloadedmetadata;
  const oldPlay = oldLoad();
  v.restart();
  const newPlay = v.video.onloadedmetadata();
  v.video.currentTime = 1;
  oldLoad();
  assert.equal(v.video.currentTime, 1);
  v.requests[1].resolve();
  await newPlay;
  v.requests[0].reject(Error('Interrupted'));
  await oldPlay;
  assert.equal(v.button.textContent, 'Pause');
  assert.equal(v.button.disabled, false);
  v.video.currentTime = 2.5;
  v.tick();
  assert.equal(v.video.src, 'clip1');
});

test('after blocked autoplay, two fast Play clicks start one request and keep cut boundaries', async () => {
  const v = cutPlayer();
  const blocked = v.video.onloadedmetadata();
  v.requests[0].reject(Error('Needs a gesture'));
  await blocked;
  assert.equal(v.button.textContent, 'Play');
  const pending = v.toggle();
  v.toggle();
  assert.equal(v.requests.length, 2);
  assert.equal(v.button.disabled, true);
  v.requests[1].resolve();
  await pending;
  assert.equal(v.button.textContent, 'Pause');
  v.video.currentTime = 2.5;
  v.tick();
  assert.equal(v.video.src, 'clip1');
});
