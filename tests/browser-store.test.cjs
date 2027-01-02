'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
global.crypto ??= require('node:crypto').webcrypto;
const { fresh, readState, Creator, checkTargets, dayKey, planTask, shiftDay } = require('../ui/model.js');
const { desktopSections } = require('../ui/browser-store.js');

test('the tab conflict groups cover all data besides version and destination', () => {
  const groups = Object.values(desktopSections).flat().sort();
  assert.deepEqual(
    groups,
    Object.keys(fresh())
      .filter((k) => !['version', 'area'].includes(k))
      .sort()
  );
});

// Each VM gets its own snapshot and points at the same mock storage key.
// Drive the actual read, reconcile and synchronous write operations.
async function editors() {
  const disk = {
    value: null,
    getItem() {
      return this.value;
    },
    setItem(key, value) {
      this.value = value;
    },
  };
  async function tab(area) {
    const reload = { open: true, setAttribute() {} };
    const ctx = vm.createContext({
      navigator: { locks: { request: (_, fn) => fn() } },
      window: { addEventListener() {} },
      localStorage: disk,
      on: () => {},
      $: () => reload,
      toast: () => {},
      storageKey: 'test',
      storageLocked: false,
      S: fresh(),
      readState,
      checkTargets,
      Creator,
      dayKey,
      uid: () => crypto.randomUUID(),
      location: { reload: () => (ctx.reloaded = true) },
      mac: false,
      changedPhotos: () => false,
      flushState: () => ctx.saveBrowserCopy(),
      ask: (title, details, label, callback) => (ctx.confirmation = { title, details, label, callback }),
      download: (file) => (ctx.downloaded = JSON.stringify(file)),
      focusedApp: true,
      lastData: '',
      dirty: false,
      statusError: (message, lock) => {
        ctx.storageLocked = lock;
        ctx.message = message;
      },
    });
    vm.runInContext(readFileSync(require.resolve('../ui/browser-store.js'), 'utf8'), ctx);
    await ctx.startBrowserStore();
    ctx.S.area = area;
    return ctx;
  }
  return { tab, disk, read: () => readState(JSON.parse(disk.value)) };
}
test('interleaved writes preserve data and leave focused tab navigation local', async () => {
  const { tab, read } = await editors();
  const m = await tab('markets'),
    c = await tab('creator'),
    old = read().area;
  assert.equal(m.S.current, c.S.current);
  m.S.markets.sheet = 'ABC';
  assert.equal(m.saveBrowserCopy(), true);
  c.inspectBrowserCopy();
  const post = Creator.create('photo');
  c.S.posts.push(post);
  post.ig.caption = 'City walk';
  assert.equal(c.saveBrowserCopy(), true);
  m.S.markets.sheet = 'New question';
  assert.equal(m.saveBrowserCopy(), true);
  post.ig.caption += ' along the bay';
  assert.equal(c.saveBrowserCopy(), true);
  assert.equal(read().markets.sheet, 'New question');
  assert.equal(read().posts[0].ig.caption, post.ig.caption);
  assert.equal(read().area, old);
  assert.equal(c.S.posts[0], post);
});
test('one browser backup keeps settings, targets and related records from all saved tabs', async () => {
  const { tab, disk } = await editors();
  const m = await tab('markets'),
    h = await tab('health');
  m.S.projects[0].tasks.push(planTask('Prepare a call'));
  m.S.markets.sheet = 'Follow-up';
  m.S.posts.push(Creator.create());
  m.S.posts[0].tt.caption = 'Trip';
  m.S.name = 'QA';
  assert.equal(m.saveBrowserCopy(), true);
  h.S.goals.steps = 9750;
  h.S.health[dayKey()] = { steps: { value: 0, source: 'Manual' } };
  h.S.plan.tasks.push(planTask('Walk'));
  assert.equal(h.saveBrowserCopy(), true);
  const stored = JSON.parse(disk.value);
  stored.extra = 'must not export';
  disk.value = JSON.stringify(stored);
  const data = h.checkBrowserBackup(h.portableBrowserCopy(true));
  assert.equal(data.name, 'QA');
  assert.equal(data.projects[0].tasks[0].title, 'Prepare a call');
  assert.equal(data.markets.sheet, 'Follow-up');
  assert.equal(data.posts[0].tt.caption, 'Trip');
  assert.equal(data.goals.steps, 9750);
  assert.equal(data.health[dayKey()].steps.value, 0);
  assert.equal(data.plan.tasks[0].title, 'Walk');
  assert.equal(data.extra, undefined);
  h.S.markets.sheet = 'Unsaved edit';
  assert.equal(h.portableBrowserCopy(false).data.markets.sheet, 'Unsaved edit');
});

test('reject incomplete, ambiguous and future browser backups before replacing anything', async () => {
  const { tab, disk } = await editors();
  const p = await tab('health'),
    before = disk.value;
  for (const breakFile of [
    (file) => (file.schema = 'jarv.records.v1'),
    (file) => delete file.data.posts,
    (file) => (file.data.goals.energy = 0),
    (file) => (file.data.current = 'missing'),
    (file) => (file.data.briefHealth = 'true'),
    (file) => {
      const t = planTask('Repeated');
      file.data.plan.tasks.push(t);
      file.data.projects[0].tasks.push(t);
    },
    (file) => (file.data.markets.tape.SPY = { via: 'Manual', points: [[shiftDay(dayKey(), 2), 1]] }),
    (file) => {
      const post = Creator.create();
      post.ig.posted = Date.now() + 86400000;
      file.data.posts.push(post);
    },
  ]) {
    const file = p.portableBrowserCopy(true);
    breakFile(file);
    assert.throws(() => p.checkBrowserBackup(file));
    assert.equal(disk.value, before);
  }
});

test('a restore leaves other tabs able to export but unable to write stale changes', async () => {
  const { tab, disk, read } = await editors();
  const a = await tab('health'),
    b = await tab('creator');
  const file = a.portableBrowserCopy(true);
  file.data.name = 'Restored';
  b.S.markets.sheet = 'Unsaved';
  a.replaceBrowserCopy(disk.value, a.checkBrowserBackup(file));
  assert.equal(a.reloaded, true);
  assert.equal(a.saveBrowserCopy(), false);
  assert.equal(b.saveBrowserCopy(), false);
  assert.match(b.message, /restored in another tab/);
  assert.equal(b.portableBrowserCopy(false).data.markets.sheet, 'Unsaved');
  assert.equal(read().name, 'Restored');
  assert.equal(read().markets.sheet, '');
  const next = await tab('health');
  next.S.goals.steps = 9999;
  assert.equal(next.saveBrowserCopy(), true);
  assert.equal(read().goals.steps, 9999);
});

test('browser transfer waits for both confirmations before downloading or replacing data', async () => {
  const source = await editors();
  const a = await source.tab('station');
  a.S.projects[0].draft = 'Check the date';
  a.S.goals.steps = 10300;
  a.S.markets.sheet = 'Call prep';
  a.S.plan.tasks.push(planTask('Workout', '2026-12-31', '08:00'));
  const post = Creator.create();
  post.ig.caption = 'Morning trip';
  post.tt.when = Creator.time('2027-01-01', '08:15');
  a.S.posts.push(post);
  const body = { isConnected: true };
  await a.exportBrowser(body);
  assert.equal(a.downloaded, undefined);
  assert.match(a.confirmation.details, /readable health records/);
  await a.confirmation.callback();
  const dest = await editors();
  const b = await dest.tab('health');
  await b.offerBrowserRestore(body, JSON.parse(a.downloaded));
  assert.equal(b.reloaded, undefined);
  assert.equal(dest.read().posts.length, 0);
  assert.match(b.confirmation.title, /Replace all five apps/);
  await b.confirmation.callback();
  assert.equal(b.reloaded, true);
  assert.deepEqual(dest.read(), source.read());
});

test('a concurrent change, edited photo or quota failure cannot partially replace a desktop', async () => {
  const { tab, disk } = await editors();
  const a = await tab('jarvis'),
    b = await tab('health');
  const before = disk.value,
    data = a.checkBrowserBackup(a.portableBrowserCopy(true));
  a.changedPhotos = () => true;
  assert.throws(() => a.replaceBrowserCopy(before, data), /edited photos/);
  a.changedPhotos = () => false;
  const write = disk.setItem;
  disk.setItem = () => { throw Error('Storage full'); };
  assert.throws(() => a.replaceBrowserCopy(before, data), /Storage full/);
  assert.equal(disk.value, before);
  assert.equal(a.storageLocked, false);
  assert.equal(a.reloaded, undefined);
  disk.setItem = write;
  b.S.name = 'Keep this';
  b.saveBrowserCopy();
  assert.throws(() => a.replaceBrowserCopy(before, data), /changed during review/);
  assert.equal(JSON.parse(disk.value).name, 'Keep this');
});
test('a photo edited while a reload is saving keeps the tab open', async () => {
  const { tab } = await editors();
  const a = await tab('creator');
  a.flushState = async () => {
    a.changedPhotos = () => true;
    return true;
  };
  a.refreshSavedTabs();
  await assert.rejects(a.confirmation.callback(), /edited photos/);
  assert.equal(a.reloaded, undefined);
});
test('a stale tab cannot overwrite an unseen section even after a successful unrelated save', async () => {
  const { tab, read } = await editors();
  const a = await tab('creator'),
    b = await tab('markets');
  b.S.markets.sheet = 'Keep this';
  b.saveBrowserCopy();
  a.S.posts.push(Creator.create());
  assert.equal(a.saveBrowserCopy(), true);
  a.S.markets.sheet = 'Conflicting';
  assert.equal(a.saveBrowserCopy(), false);
  assert.equal(a.storageLocked, true);
  assert.equal(read().markets.sheet, 'Keep this');
  assert.equal(read().posts.length, 1);
});
test('cleared, unreadable and unsupported stores are never overwritten', async () => {
  for (const replacement of [null, '', '{', '{"version":9}']) {
    const { tab, disk } = await editors();
    const page = await tab('health');
    disk.value = replacement;
    assert.equal(page.saveBrowserCopy(), false);
    assert.equal(disk.value, replacement);
    assert.equal(page.storageLocked, true);
  }
});

test('serving the UI with the terminal library keeps the Mac source download available', () => {
  let row, link;
  const ctx = vm.createContext({
    mac: false, location: { protocol: 'https:' }, window: { Terminal() {} },
    appViews: [], sourceRepo: 'https://github.com/example/Jarv', sourceBranch: 'fix/release',
    done: ['Done'], backups() {}, ico: () => '',
    sheet(title, html) {
      row = { innerHTML: html };
      link = {};
      return {};
    },
    $: (id) => (id === '#pkgLink' ? link : row),
    labelAll() {},
    // Suspend startup before rendering a desktop.
    initStorage: () => new Promise(() => {}),
  });
  vm.runInContext(readFileSync(require.resolve('../ui/start.js'), 'utf8'), ctx);
  ctx.macGuide();
  assert.equal(link.href, ctx.sourceRepo + '/archive/refs/heads/fix/release.zip');
  assert.ok(row.innerHTML.includes(ctx.sourceRepo + '/pulls'));
  assert.match(row.innerHTML, /Download for Mac/);
  ctx.location.protocol = 'file:';
  ctx.macGuide();
  assert.match(row.innerHTML, /this source folder/);
  assert.doesNotMatch(row.innerHTML, /Download for Mac/);
});

test('focus minutes add up across tabs', () => {
  const { mergeFocus } = require('../ui/browser-store.js');
  assert.deepEqual(mergeFocus({ a: 25 }, { a: 50 }, { a: 50, b: 10 }), { a: 75, b: 10 });
  assert.deepEqual(mergeFocus({}, { a: 1400 }, { a: 1400 }), { a: 1440 });
  assert.deepEqual(mergeFocus(undefined, undefined, { b: 5 }), { b: 5 });
});

test('a backup made before agent notices existed still restores', async () => {
  const { tab } = await editors();
  const a = await tab('jarvis'),
    file = JSON.parse(JSON.stringify(a.portableBrowserCopy(true)));
  delete file.data.agentNotices;
  assert.equal(a.checkBrowserBackup(file).agentNotices, true);
  delete file.data.plan;
  assert.throws(() => a.checkBrowserBackup(file), /incomplete/);
});
