'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

// Exercise the editor actions without a file chooser, renderer or network.
const canvas = () => ({
  width: 2,
  height: 2,
  toBlob: (cb) => cb({}),
  toDataURL: () => 'data:image/png;base64,AA==',
});
function deferred() {
  let resolve;
  const promise = new Promise((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
function editor(mac = true) {
  const post = { photo: 'first.png' };
  const calls = [],
    buttons = new Map();
  const c = vm.createContext({
    mac,
    S: { area: 'creator', posts: [post] },
    studio: { post },
    $: () => ({}),
    cancel: ['Cancel'],
    hideSheet() {},
    save() {},
    toast() {},
    make: () => ({ click: () => calls.push('download'), remove() {} }),
    URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL() {} },
    document: { body: { append() {} } },
    setTimeout: (fn) => fn(),
    sheet(title, html, actions) {
      buttons.clear();
      for (const [label, fn] of actions) buttons.set(label, fn);
      return {};
    },
    api(cmd) {
      calls.push(cmd);
      if (cmd === 'photoOpen') return { name: 'next.png', png: 'AA==' };
      throw Error('Unexpected API call: ' + cmd);
    },
  });
  for (const path of ['../ui/photo-tools.js', '../ui/prompt-photo.js'])
    vm.runInContext(readFileSync(require.resolve(path), 'utf8'), c);
  const { photoSessions, changedPhotos } = vm.runInContext('({ photoSessions, changedPhotos })', c);
  c.photoCanvas = canvas;
  c.drawPhoto = () => {};
  c.paintPromptMask = () => () => null;
  c.readPhoto = async () => canvas();
  const a = { prompt: 'Remove the sign' };
  photoSessions.set(post, a);
  c.setImage(post, canvas(), true);
  return { c, post, a, calls, buttons, photoSessions, changedPhotos };
}

test('an edit and undo during decode invalidate an earlier photo replacement', async () => {
  const { c, post, a, photoSessions } = editor();
  const decoding = deferred(),
    decoded = deferred();
  c.readPhoto = () => {
    decoding.resolve();
    return decoded.promise;
  };
  const opening = c.choosePhoto(post);
  await decoding.promise;
  const first = a.current;
  c.setImage(post, canvas());
  c.setImage(post, a.undo);
  assert.equal(a.current, first);
  decoded.resolve(canvas());
  await assert.rejects(opening, /Project changed/);
  assert.equal(photoSessions.get(post), a);
  assert.equal(post.photo, 'first.png');
  assert.equal(a.dirty, true);
});

test('only explicit browser confirmation for the same revision clears the unsaved warning', async () => {
  const { c, post, buttons, calls, changedPhotos } = editor(false);
  c.setImage(post, canvas());
  await c.writePhoto(post);
  assert.deepEqual(calls, ['download']);
  buttons.get('Keep editing')();
  assert.equal(changedPhotos(), true);
  await c.writePhoto(post);
  c.setImage(post, canvas());
  buttons.get('I saved the file')();
  assert.equal(changedPhotos(), true);
  await c.writePhoto(post);
  buttons.get('I saved the file')();
  assert.equal(changedPhotos(), false);
});

test('a cancelled or stale Mac save leaves the latest revision unsaved', async () => {
  const { c, post, a } = editor();
  c.setImage(post, canvas());
  c.api = () => false;
  await c.writePhoto(post);
  assert.equal(a.dirty, true);
  const saved = deferred();
  c.api = () => saved.promise;
  const saving = c.writePhoto(post);
  c.setImage(post, canvas());
  saved.resolve(true);
  await saving;
  assert.equal(a.dirty, true);
  c.api = () => true;
  await c.writePhoto(post);
  assert.equal(a.dirty, false);
});

test('submitting instructions for a replaced photo never calls the paid edit bridge', async () => {
  const { c, post, a, buttons, calls } = editor();
  c.photoPromptOptions(post, a);
  const submit = buttons.get('Review paid request');
  await c.choosePhoto(post);
  assert.equal(post.photo, 'next.png');
  await assert.rejects(submit(), /Nothing was sent/);
  assert.deepEqual(calls, ['photoOpen']);
});

test('an in-flight photo edit blocks replacements until its result is reviewed', async () => {
  const { c, post, a, buttons, photoSessions } = editor();
  const sent = deferred(),
    decoded = deferred(),
    decoding = deferred();
  const result = canvas();
  c.readPhoto = () => {
    decoding.resolve();
    return decoded.promise;
  };
  const loading = c.choosePhoto(post);
  await decoding.promise;
  c.api = (cmd) => {
    assert.equal(cmd, 'photoPrompt');
    return sent.promise;
  };
  c.readPhoto = async () => result;
  c.photoPromptOptions(post, a);
  const job = buttons.get('Review paid request')();
  assert.equal(a.busy, true);
  decoded.resolve(canvas());
  await assert.rejects(loading, /Project changed/);
  await assert.rejects(c.choosePhoto(post), /Finish reviewing/);
  // Navigate away during the request. Review stays available on the same project.
  c.studio.post = null;
  sent.resolve('AA==');
  await job;
  assert.equal(a.busy, false);
  assert.equal(a.proposed.canvas, result);
  await assert.rejects(c.choosePhoto(post), /Finish reviewing/);
  assert.equal(photoSessions.get(post), a);
});
