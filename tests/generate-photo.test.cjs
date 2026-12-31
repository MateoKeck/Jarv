'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { Creator } = require('../ui/model.js');

// Drive the photo and vibe dialogs without a renderer, file chooser or network.
const canvas = () => ({
  width: 4,
  height: 5,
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
function studio(mac = true) {
  const post = Creator.create('photo');
  const calls = [],
    buttons = new Map(),
    toasts = [];
  const fields = {
    '#sheet': { open: true },
    '#shotText': { value: 'Lake Atitlán at sunrise' },
    '#shotShape': { value: 'portrait' },
    '#useVibe': { checked: true },
  };
  const c = vm.createContext({
    mac,
    Creator,
    S: { area: 'creator', posts: [post], vibe: { notes: 'Warm and candid', updated: 1 } },
    studio: { post },
    $: (s) => (fields[s] ??= {}),
    esc: (s) => s,
    cancel: ['Cancel'],
    hideSheet() {},
    save() {},
    toast: (m) => toasts.push(m),
    dayKey: () => '2026-12-31',
    displayDay: () => 'Dec 31',
    macGuide() {},
    copy: (text) => calls.push(['copy', text]),
    ask: (title, text, label, action) => buttons.set(label, action),
    make: () => ({ append() {}, replaceChildren() {} }),
    sheet(title, html, actions) {
      buttons.clear();
      for (const [label, fn] of actions) buttons.set(label, fn);
      return { isConnected: true };
    },
    api(cmd, args) {
      calls.push([cmd, args]);
      throw Error('Unexpected API call: ' + cmd);
    },
  });
  for (const path of ['../ui/photo-tools.js', '../ui/prompt-photo.js', '../ui/vibe.js'])
    vm.runInContext(readFileSync(require.resolve(path), 'utf8'), c);
  const state = vm.runInContext('({ photoSessions, photoJobs, changedPhotos })', c);
  c.photoCanvas = canvas;
  c.drawPhoto = () => {};
  c.on = (id, fn) => {
    const element = c.$(id);
    element.onclick = () => fn(element);
  };
  c.readPhoto = async () => canvas();
  return { c, post, calls, buttons, toasts, ...state };
}

test('a generated photo opens as an unsaved AI-labeled working copy', async () => {
  const { c, post, calls, buttons, photoSessions, photoJobs, changedPhotos } = studio();
  const sent = deferred();
  c.api = (cmd, args) => {
    calls.push([cmd, args]);
    return sent.promise;
  };
  c.generatePhoto(post);
  const job = buttons.get('Review paid request')();
  assert.equal(photoJobs.has(post), true);
  assert.equal(changedPhotos(), true);
  await assert.rejects(c.choosePhoto(post), /Wait for the generated photo/);
  assert.throws(() => c.generatePhoto(post), /Wait for the current photo request/);
  sent.resolve('AA==');
  await job;
  const [cmd, args] = calls[0];
  assert.equal(cmd, 'photoGenerate');
  assert.equal(args.size, '1088x1360');
  assert.ok(!args.prompt.includes(Creator.shapes.portrait.label));
  assert.deepEqual(Array.from(args.refs), []);
  assert.match(args.prompt, /Shot: Lake Atitlán at sunrise[^]*Warm and candid/);
  assert.equal(photoJobs.size, 0);
  assert.equal(post.photo, 'AI-generated-2026-12-31.png');
  assert.equal(vm.runInContext('aiPhoto', c)(post), true);
  assert.equal(photoSessions.get(post).dirty, true);
  assert.equal(changedPhotos(), true);
});

test('cancelling the native request leaves the project untouched', async () => {
  const { c, post, buttons, photoSessions, photoJobs, changedPhotos } = studio();
  c.api = async () => '';
  c.generatePhoto(post);
  await buttons.get('Review paid request')();
  assert.equal(photoJobs.size, 0);
  assert.equal(photoSessions.has(post), false);
  assert.equal(post.photo, '');
  assert.equal(changedPhotos(), false);
});

test('unsaved edits need confirmation and the vibe can be left out', async () => {
  const { c, post, calls, buttons, photoSessions } = studio();
  photoSessions.set(post, { prompt: '' });
  c.setImage(post, canvas());
  c.generatePhoto(post);
  assert.equal(buttons.has('Review paid request'), false);
  buttons.get('Continue')();
  c.$('#shotText').value = 'Tortillas on a comal';
  c.$('#useVibe').checked = false;
  buttons.get('Copy prompt')();
  assert.equal(calls[0][0], 'copy');
  assert.match(calls[0][1], /Tortillas on a comal/);
  assert.doesNotMatch(calls[0][1], /Warm and candid/);
});

test('copying uses the currently selected aspect ratio without a paid request', () => {
  const { c, post, calls, buttons } = studio(false);
  c.generatePhoto(post);
  assert.equal(buttons.has('Review paid request'), false);
  assert.equal(buttons.has('Mac setup'), true);
  for (const [key, shape] of Object.entries(Creator.shapes)) {
    c.$('#shotShape').value = key;
    buttons.get('Copy prompt')();
    assert.ok(calls.at(-1)[1].includes(shape.label));
  }
  assert.ok(calls.every(([cmd]) => cmd === 'copy'));
});

test('a second learning request includes the first suggestion without saving it', async () => {
  const { c, calls } = studio();
  c.api = async (cmd, args) => {
    calls.push([cmd, args.prompt]);
    return calls.length === 1 ? 'Soft morning light' : 'Soft light and wide views';
  };
  c.vibeEditor();
  const learn = c.$('#learnVibe');
  await learn.onclick();
  await learn.onclick();
  assert.deepEqual(calls, [
    ['vibeLearn', Creator.vibeRequest('Warm and candid')],
    ['vibeLearn', Creator.vibeRequest('Soft morning light')],
  ]);
  assert.equal(c.$('#vibeAsk').value, Creator.vibeRequest('Soft light and wide views'));
  assert.equal(c.S.vibe.notes, 'Warm and candid');
});

test('manual requests survive changes to the notes and incoming suggestions', async () => {
  const { c } = studio();
  c.vibeEditor();
  const request = c.$('#vibeAsk'), notes = c.$('#vibeNotes');
  request.value = 'Only look at framing';
  request.oninput();
  notes.value = 'Mostly outdoors';
  notes.oninput();
  c.api = async () => 'Wide shots outdoors';
  await c.$('#learnVibe').onclick();
  assert.equal(notes.value, 'Wide shots outdoors');
  assert.equal(request.value, 'Only look at framing');
});

test('reopening after a late suggestion uses the displayed draft in the automatic request', async () => {
  const { c } = studio();
  const sent = deferred();
  c.api = () => sent.promise;
  c.vibeEditor();
  const pending = c.$('#learnVibe').onclick();
  c.$('#sheet').open = false;
  sent.resolve('Cool shadows');
  await pending;
  c.$('#sheet').open = true;
  c.vibeEditor();
  assert.equal(c.$('#vibeNotes').value, 'Cool shadows');
  assert.equal(c.$('#vibeAsk').value, Creator.vibeRequest('Cool shadows'));
  assert.equal(c.S.vibe.notes, 'Warm and candid');
});
