'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.crypto ??= require('node:crypto').webcrypto;
const { Creator: C, Reels: R, fresh, readState, dayKey, shiftDay } = require('../ui/model.js');
const { photoLook, repairSpot } = require('../ui/photo-tools.js');
const id = (n) => 'x' + n.toString(16).padStart(24, '0');
const clip = (n, ms) => ({
  id: id(n),
  name: 'clip ' + n + '.mov',
  size: 1981,
  ms,
  start: 0,
  end: Math.min(3000, ms),
  pos: 50,
});
const channel = (views, likes) => ({ views, likes, comments: 0, shares: 0, saves: 0 });
const day = '2025-03-01',
  t = C.time(day, '14:32');

test('old desktops, independent captions and edit instructions survive a round trip', () => {
  const s = fresh();
  delete s.posts;
  assert.deepEqual(readState(s).posts, []);
  const a = C.create(),
    b = C.create('photo');
  a.reel.clips = [clip(5, 14300)];
  b.ig.caption = 'One version';
  b.tt.caption = 'Another version';
  s.posts = [a, b];
  assert.deepEqual(readState(JSON.parse(JSON.stringify(s))).posts, s.posts);
  assert.throws(() => C.validate([a, a]));
  assert.throws(() => C.validate([{ ...b, photo: '/Users/someone/some.png' }]));
  assert.throws(() => C.validate([{ ...b, tt: { ...b.tt, when: '2099' } }]));
  assert.throws(() => C.time('2026-02-31', '09:30'));
  assert.throws(() => C.time(day, '24:00'));
});
test('only unpublished plans enter the queue and iCalendar contains no user-authored text', () => {
  const p = C.create();
  p.title = 'Secret title\r\nBEGIN:VEVENT';
  p.ig.caption = 'Secret caption';
  p.tt.when = t - 3000;
  p.ig.when = t;
  assert.deepEqual(
    C.queue([p]).map((q) => q.k),
    ['tt', 'ig']
  );
  p.tt.posted = t + 36000;
  assert.deepEqual(
    C.queue([p]).map((q) => q.k),
    ['ig']
  );
  assert.deepEqual(
    C.queue([p], true).map((q) => q.k),
    ['ig', 'tt']
  );
  const text = C.reminder(p, 'ig', t - 10000);
  assert.match(text, /\r\nDTSTART:\d{8}T\d{6}Z\r\n/);
  assert.match(text, /SUMMARY:Review Instagram post/);
  assert.doesNotMatch(text, /Secret/);
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 1);
  assert.throws(() => C.reminder(p, 'ig', t));
  assert.throws(() => C.reminder(p, 'tt', t - 20000));
});
test('analytics weight the latest complete records and do not treat missing counts as zero', () => {
  const a = C.create(),
    b = C.create();
  a.ig.posted = a.tt.posted = b.ig.posted = b.tt.posted = t;
  a.ig.stats = C.snapshots([
    { day: '2025-03-04', ...channel(100, 5) },
    { day, ...channel(40, 1) },
  ]);
  a.tt.stats = [{ day, ...channel(400, 40) }];
  b.ig.stats = [{ day, views: 50, likes: 5 }];
  b.tt.stats = [{ day, views: 0 }];
  const result = C.summary([a, b]);
  assert.equal(result.views, 550);
  assert.equal(result.viewPosts, 4);
  assert.equal(result.rate, 9);
  assert.equal(result.ratePosts, 2);
  assert.equal(C.summary([a, b], 'ig').rate, 5);
  assert.equal(C.summary([b]).rate, null);
  assert.throws(() =>
    C.snapshots([
      { day, views: 0 },
      { day, views: 10 },
    ])
  );
  for (const v of [1.25, -1, '50', NaN]) assert.throws(() => C.snapshots([{ day, views: v }]));
});
test('portable imports enforce publication windows before replacing data', () => {
  const a = C.create();
  a.ig.stats = [{ day, likes: 0 }];
  assert.throws(() => C.validate([a]), /posted/);
  a.ig.posted = t;
  assert.equal(C.validate([a])[0].ig.stats[0].likes, 0);
  for (const d of [shiftDay(day, -1), shiftDay(dayKey(), 1)]) {
    a.ig.stats[0].day = d;
    assert.throws(() => C.validate([a]), /dates/);
  }
  a.ig.posted = Date.now() + 3600000;
  assert.throws(() => C.validate([a]), /posting time/);
});
test('trip command redistributes short cuts to reach an exact target and leaves originals alone', () => {
  const r = { ...R.empty(), clips: [clip(1, 20000), clip(2, 800), clip(3, 17000)] };
  const { recipe, notes } = R.propose(r, 'Make a 30-second trip reel from the middle, mute and fit');
  assert.equal(R.total(recipe), 30000);
  assert.equal(recipe.mode, 'fit');
  assert.equal(recipe.mute, true);
  assert.equal(recipe.clips[0].start, 2700);
  assert.equal(recipe.clips[1].end, 800);
  assert.equal(R.total(r), 6800);
  assert.ok(notes[0].includes('Replace existing trims'));
  const reverse = R.propose(r, 'reverse order and keep audio');
  assert.equal(reverse.recipe.clips[0].id, id(3));
  const longer = R.propose(r, '60 seconds');
  assert.equal(R.total(longer.recipe), 37800);
  assert.match(longer.notes[0], /only/);
  assert.equal(R.propose(r, 'Trim clip 3 from 2.34 to 3.12').recipe.clips[2].start, 2340);
  assert.equal(R.total(R.propose(r, '5.013 s').recipe), 5013);
});
test('untrusted video handles, impossible trims and unsupported commands never become permissions', () => {
  const r = {
    ...R.empty(),
    clips: [{ ...clip(1, 181000), handle: 'untrusted', url: 'file:///etc/example' }],
  };
  const a = R.validate(r).clips[0];
  assert.equal(a.handle, undefined);
  assert.equal(a.url, undefined);
  for (const q of [
    'trim clip 1 from 7 to 2',
    'Trim clip 2 from 0 to 1',
    '181 seconds',
    '5s then 7s',
    'mute and keep audio',
    'fit and fill',
    'add music',
    'don’t mute',
  ])
    assert.throws(() => R.propose(r, q));
  for (const changes of [
    { name: 'a/clip.mov' },
    { end: 9 },
    { ms: 1 },
    { start: -1 },
    { pos: 101 },
    { end: 181000 },
  ])
    assert.throws(() => R.validate({ ...r, clips: [{ ...a, ...changes }] }));
});
test('local color commands are reviewable and healing changes only pixels inside the spot', () => {
  assert.deepEqual(photoLook('Crop to 4:5 and make it warmer').ops, ['Center crop 4:5', 'Warmer']);
  assert.equal(photoLook('Remove a person'), null);
  assert.throws(() => photoLook('lighter, brighter and darker'));
  const size = 42,
    center = 20,
    radius = 4,
    pixels = new Uint8ClampedArray(size * size * 4).fill(165);
  // Keep a clean patch beside the spot. Distinct rows start at the
  // brush boundary, so a full-image fill would also erase their alpha.
  for (let y = 0; y < size; y++) {
    if (Math.abs(y - center) < radius) continue;
    for (let x = 0; x < size; x++) pixels.set([5 * y, 120 + y, 220 - 3 * y, 255 - y], (y * size + x) * 4);
  }
  const clean = pixels.slice();
  const spot = (center * size + center) * 4;
  pixels[spot] = 5;
  repairSpot(pixels, size, size, center, center, radius);
  assert.equal(pixels[spot], 165);
  assert.deepEqual(pixels, clean);
  assert.throws(() => repairSpot(pixels, size, size, 0, 0, 80));
});

test('the brief recovers missed post reminders without reading out the draft', () => {
  const p = C.create();
  p.title = 'Private title';
  p.ig.caption = 'Private caption';
  p.ig.when = C.time('2027-01-01', '08:15');
  p.tt.when = C.time('2027-01-03', '12:00');
  assert.deepEqual(C.briefPlans([p], '2026-12-31'), []);
  const due = C.briefPlans([p], '2027-01-01');
  assert.deepEqual(due, [{ ref: 'post.ig.' + p.id, platform: 'Instagram', at: p.ig.when }]);
  assert.deepEqual(C.briefPlans([p], '2027-01-02'), due);
  p.ig.posted = p.ig.when;
  assert.deepEqual(C.briefPlans([p], '2027-01-02'), []);
});

test('vibe notes survive a round trip and older desktops start with none', () => {
  const s = fresh();
  delete s.vibe;
  assert.deepEqual(readState(s).vibe, C.vibeBlank());
  s.vibe = { notes: 'Mood: warm, candid', updated: t };
  assert.deepEqual(readState(JSON.parse(JSON.stringify(s))).vibe, s.vibe);
  // Clearing the notes also clears the saved time.
  assert.deepEqual(C.validateVibe({ notes: '  ', updated: t }), { notes: '  ', updated: 0 });
  for (const bad of [null, 'notes', { notes: 'x'.repeat(C.vibeLimit + 1), updated: t }, { notes: '', updated: 'today' }])
    assert.throws(() => C.validateVibe(bad));
});

test('a vibe request asks for style notes and carries the current notes forward', () => {
  const blank = C.vibeRequest();
  assert.match(blank, /Mood · Color and light · Framing/);
  assert.match(blank, /Leave out names, usernames, faces/);
  assert.doesNotMatch(blank, /current notes/);
  assert.match(C.vibeRequest('Avoid: posed selfies'), /My current notes[^]*Avoid: posed selfies$/);
});

test('a shot prompt uses the vibe as a guide and mentions only attached references', () => {
  const plain = C.shotPrompt({ shot: 'Lake Atitlán from a boat' });
  assert.match(plain, /^Create one realistic photo/);
  assert.match(plain, /Shot: Lake Atitlán from a boat/);
  assert.doesNotMatch(plain, /reference|vibe/i);
  const guided = C.shotPrompt({ shot: ' Market textiles ', notes: 'Warm light', refs: 2 });
  assert.match(guided, /Shot: Market textiles\n/);
  assert.match(guided, /attached photos as references/);
  assert.match(guided, /guide, not a template\.\nWarm light/);
  assert.match(C.shotPrompt({ shot: 'Coffee', refs: 1 }), /attached photo as references/);
  assert.throws(() => C.shotPrompt({ shot: '  ' }), /Describe the shot/);
  assert.throws(() => C.shotPrompt({ shot: 'x'.repeat(C.shotLimit + 1) }));
  assert.throws(() => C.shotPrompt({ shot: 'Coffee', refs: 4 }));
  for (const { size } of Object.values(C.shapes)) {
    const [w, h] = size.split('x').map(Number);
    assert.ok(w % 16 === 0 && h % 16 === 0 && w <= 2048 && h <= 2048, size);
  }
});
