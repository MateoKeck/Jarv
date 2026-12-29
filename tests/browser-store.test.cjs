'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
global.crypto ??= require('node:crypto').webcrypto;
const { fresh, readState, Creator } = require('../ui/model.js');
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
    const reload = { setAttribute() {} };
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
