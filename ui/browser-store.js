'use strict';
// A tab owns its working copy, including selected media and open editors.
// Compare it with its own last snapshot, never an unseen update from another tab.
const desktopSections = {
  'Coding Station': ['projects', 'current'],
  Jarvis: ['plan', 'briefHealth'],
  Health: ['health', 'goals'],
  'Market Desk': ['markets'],
  'Creator Studio': ['posts'],
  Settings: ['name', 'night', 'fold', 'opacity', 'font', 'text', 'duration', 'agentNotices', 'voice'],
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
// Finished focus sessions are counted without an edit, so they add up across tabs
// and never make two planners conflict.
function mergeFocus(base = {}, here = {}, disk = {}) {
  const out = {};
  for (const day of new Set([...Object.keys(disk), ...Object.keys(here)])) {
    const n = Math.min(1440, (disk[day] || 0) + (here[day] || 0) - (base[day] || 0));
    if (n > 0) out[day] = n;
  }
  return out;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { reconcileTabs, mergeFocus, desktopSections };

let tabStale = [],
  sharedSnapshot = '',
  restoreId,
  sharedArea = 'station',
  // Set when this tab creates the browser's first desktop, under the lock: start() shows the welcome.
  newBrowserDesktop = false;
async function startBrowserStore() {
  const initialize = () => {
    const data = localStorage.getItem(storageKey);
    if (data !== null) {
      const stored = JSON.parse(data);
      S = readState(stored);
      restoreId = stored.restoreId;
      sharedSnapshot = data;
    } else if (navigator.locks) {
      // Two new tabs must start with the same randomly generated workspace IDs.
      sharedSnapshot = JSON.stringify(S);
      localStorage.setItem(storageKey, sharedSnapshot);
      newBrowserDesktop = true;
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
  if (disk.restoreId !== restoreId)
    throw Error('A backup was restored in another tab. Saving is paused here. Back up any edits, then reload.');
  const views = [JSON.parse(lastData), S, disk].map((v) => readState(v)),
    focus = mergeFocus(...views.map((v) => v.plan.focus));
  for (const v of views) delete v.plan.focus;
  const change = reconcileTabs(...views, focusedApp);
  if (change.conflicts.length)
    throw Error(
      'Two tabs edited ' +
        change.conflicts.join(', ') +
        '. Saving is paused here. Export recent edits before reloading.'
    );
  // Keep unknown top-level fields for forward compatibility.
  for (const key of change.assign) disk[key] = S[key];
  disk.plan = { ...disk.plan, focus };
  return { ...change, merged: disk, focus };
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
    focus,
    stale = [];
  if (raw && raw === sharedSnapshot && !tabStale.length) {
    latest = { ...JSON.parse(raw), ...S, area: focusedApp ? sharedArea : S.area };
  } else {
    try {
      const result = compareDisk(raw);
      latest = result.merged;
      focus = result.focus;
      stale = result.stale;
    } catch (e) {
      statusError(e.message || 'Reload browser data.', true);
      return false;
    }
  }
  const data = JSON.stringify(latest);
  if (data !== raw) localStorage.setItem(storageKey, data);
  // Only once saved. A retry after a failed write must not add the minutes again.
  if (focus) S.plan.focus = { ...focus };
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
      const warning = 'Save or discard your edited photos before reloading.';
      if (changedPhotos()) throw Error(warning);
      const saved = await flushState();
      if (changedPhotos()) throw Error(warning);
      if (saved && !dirty && !storageLocked) location.reload();
    }
  );
}

function portableBrowserCopy(saved) {
  // Normalize and allowlist the fields in the export, even if another version
  // saved extra data. Include other tabs' latest saved sections when possible.
  const data = readState(saved ? JSON.parse(localStorage.getItem(storageKey)) : S);
  return { schema: 'jarv.browser.v1', data };
}
async function exportBrowser(body) {
  const saved = await flushState();
  if (!body.isConnected || !$('#sheet').open) return;
  const complete = saved && !dirty && !storageLocked;
  const file = portableBrowserCopy(complete);
  ask(
    complete ? 'Export all five apps?' : 'Export this tab only?',
    (complete
      ? 'Includes the latest saved sections across tabs. '
      : 'Saving is paused or edits are pending. This is a recovery copy of this tab. Newer edits in other tabs may be missing. ') +
      'The file contains readable health records, prompts, journal, market notes, creator drafts and preferences. Store it privately, outside Git. Photos and videos are separate.',
    'Save backup',
    () => download(file, 'browser')
  );
}
function checkBrowserBackup(file) {
  if (file?.schema !== 'jarv.browser.v1' || file.data?.version !== 1)
    throw Error('Choose a Jarv browser backup made with Export all.');
  // Backups made before agent notices existed use the default.
  if (!Object.hasOwn(file.data, 'agentNotices')) file = { ...file, data: { ...file.data, agentNotices: true } };
  // The same for backups made before the text size setting.
  if (!Object.hasOwn(file.data, 'text')) file = { ...file, data: { ...file.data, text: 100 } };
  const fields = Object.values(desktopSections).flat().concat('area', 'version');
  if (fields.some((k) => !Object.hasOwn(file.data, k))) throw Error('The browser backup is incomplete.');
  const data = readState(file.data);
  checkTargets(file.data.goals);
  Creator.validate(file.data.posts);
  if (data.current !== file.data.current) throw Error('The selected workspace is missing.');
  if (desktopSections.Settings.concat('area', 'briefHealth').some((k) => data[k] !== file.data[k]))
    throw Error('The backup has invalid desktop preferences.');
  // A full backup must have distinct IDs even before legacy planner repair.
  const tasks = file.data.plan.tasks.concat(data.projects.flatMap((p) => p.tasks));
  if (new Set(tasks.map((t) => t.id)).size !== tasks.length) throw Error('Duplicate task ID in backup.');
  if (Object.values(data.markets.tape).some((s) => s.points.at(-1)[0] > dayKey()))
    throw Error('The backup contains future market observations.');
  return data;
}
function canRestoreBrowser() {
  if (mac || storageLocked || !navigator.locks)
    throw Error('Restore needs writable browser storage. Back up edits, then reopen Jarv on a secure site.');
  if (changedPhotos()) throw Error('Save or discard your edited photos before restoring.');
}
async function offerBrowserRestore(body, file) {
  canRestoreBrowser();
  const data = checkBrowserBackup(file);
  const saved = await flushState();
  if (!body.isConnected || !$('#sheet').open) return;
  if (!saved || dirty || tabStale.length)
    throw Error('Back up current edits, reload this tab and try again.');
  const before = sharedSnapshot;
  const counts = [
    data.projects.length + ' workspaces',
    data.plan.tasks.length + ' personal tasks',
    Object.keys(data.health).length + ' health days',
    data.markets.watch.length + ' market symbols',
    data.posts.length + ' creator projects',
  ];
  ask(
    'Replace all five apps in this browser?',
    'The file has ' +
      counts.join(' · ') +
      '. Check that it is your own backup. This replaces all data and preferences for this site in this browser and reloads the page. Export current data first, save photos separately and close other Jarv tabs. Relink clips after restoring.',
    'Replace and reload',
    () => navigator.locks.request(storageKey, () => replaceBrowserCopy(before, data)),
    true
  );
}
// Called only under the same Web Lock as saves. A single write either replaces
// the complete desktop or leaves the original alone (including on quota errors).
function replaceBrowserCopy(before, data) {
  canRestoreBrowser();
  if (
    !before ||
    dirty ||
    tabStale.length ||
    sharedSnapshot !== before ||
    localStorage.getItem(storageKey) !== before
  )
    throw Error('This desktop changed during review. Back up your edits and review the restore again.');
  localStorage.setItem(storageKey, JSON.stringify({ ...data, restoreId: uid() }));
  // A pending save, including pagehide, must never write the old desktop back.
  statusError('Backup restored. Reload this tab to open it.', true);
  location.reload();
}
