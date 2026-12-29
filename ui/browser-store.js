'use strict';
// A tab owns its working copy, including selected media and open editors.
// Compare it with its own last snapshot, never an unseen update from another tab.
const desktopSections = {
  'Coding Station': ['projects', 'current'],
  Jarvis: ['plan', 'briefHealth'],
  Health: ['health', 'goals'],
  'Market Desk': ['markets'],
  'Creator Studio': ['posts'],
  Settings: ['name', 'night', 'fold', 'opacity', 'font', 'duration', 'voice'],
};
function reconcileTabs(baseline, local, disk, focused) {
  const assign = [],
    stale = [],
    conflicts = [];
  if (!focused && baseline.area !== local.area) assign.push('area');
  for (const [section, fields] of Object.entries(desktopSections)) {
    const value = (v) => JSON.stringify(fields.map((field) => v[field]));
    const here = value(local),
      saved = value(disk);
    if (here === saved) continue;
    const old = value(baseline);
    if (here === old) stale.push(section);
    else if (saved !== old) conflicts.push(section);
    else assign.push(...fields);
  }
  return { assign, stale, conflicts };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { reconcileTabs, desktopSections };

let tabStale = [],
  sharedSnapshot = '',
  sharedArea = 'station';
async function startBrowserStore() {
  const initialize = () => {
    const data = localStorage.getItem(storageKey);
    if (data !== null) {
      S = readState(JSON.parse(data));
      sharedSnapshot = data;
    } else if (navigator.locks) {
      // Two new tabs must start with the same randomly generated workspace IDs.
      sharedSnapshot = JSON.stringify(S);
      localStorage.setItem(storageKey, sharedSnapshot);
    }
    sharedArea = S.area;
    lastData = JSON.stringify(S);
  };
  if (navigator.locks) await navigator.locks.request(storageKey, initialize);
  else initialize();
  // Re-read storage. A queued event's newValue may already be superseded.
  window.addEventListener('storage', (e) => {
    if (!storageLocked && (e.key === storageKey || e.key === null)) inspectBrowserCopy();
  });
  on('#tabUpdate', refreshSavedTabs);
}
function markStale(groups) {
  const title = groups.length ? 'Updates in another tab · ' + groups.join(', ') : '';
  const btn = $('#tabUpdate');
  const added = groups.some((name) => !tabStale.includes(name));
  tabStale = groups;
  btn.hidden = !title;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  if (added) toast(title + '. Select ↻ to refresh.', 4900);
}
function compareDisk(raw) {
  if (!raw) throw Error('Browser data was removed. Back up edits before reloading.');
  const disk = JSON.parse(raw);
  const change = reconcileTabs(readState(JSON.parse(lastData)), readState(S), readState(disk), focusedApp);
  if (change.conflicts.length)
    throw Error(
      'Two tabs edited ' +
        change.conflicts.join(', ') +
        '. Saving is paused here. Export recent edits before reloading.'
    );
  // Keep unknown top-level fields for forward compatibility.
  for (const key of change.assign) disk[key] = S[key];
  return { ...change, merged: disk };
}
function inspectBrowserCopy() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw && sharedSnapshot === raw && !tabStale.length) return;
    markStale(compareDisk(raw).stale);
  } catch (e) {
    statusError(e.message || 'Browser data changed. Back up your work and reload.', true);
  }
}
// Called synchronously while holding the shared desktop's exclusive Web Lock.
function saveBrowserCopy() {
  if (storageLocked) return false;
  const raw = localStorage.getItem(storageKey);
  let latest,
    stale = [];
  if (raw && raw === sharedSnapshot && !tabStale.length) {
    latest = { ...JSON.parse(raw), ...S, area: focusedApp ? sharedArea : S.area };
  } else {
    try {
      const result = compareDisk(raw);
      latest = result.merged;
      stale = result.stale;
    } catch (e) {
      statusError(e.message || 'Reload browser data.', true);
      return false;
    }
  }
  const data = JSON.stringify(latest);
  if (data !== raw) localStorage.setItem(storageKey, data);
  sharedSnapshot = stale.length ? '' : data;
  sharedArea = latest.area;
  lastData = JSON.stringify(S);
  markStale(stale);
  dirty = false;
  return true;
}
function refreshSavedTabs() {
  if (storageLocked) return backups();
  ask(
    'Reload updates?',
    tabStale.join(', ') +
      ' changed in another tab. Nonconflicting text edits will save first. Export edited photos and expect to relink any open media after reload.',
    'Reload',
    async () => {
      if (changedPhotos()) throw Error('Save or discard your edited photos before reloading.');
      if ((await flushState()) && !dirty) location.reload();
    }
  );
}
