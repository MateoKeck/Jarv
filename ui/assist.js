'use strict';
// Agent attention across Jarv: sidebar counts, the Jarvis Agents tile, the daily brief,
// catch-up answers and a note when Mateo comes back. It reads floorQueue (floor.js) and
// session timing only. It never pastes, never sends a key and never shows terminal text.
let needSig = '',
  tileSig = '',
  // Presence: Mateo's last keyboard, mouse or trackpad input in Jarv, and when he left
  // (0 while he is here).
  lastInputAt = Date.now(),
  awayFrom = 0,
  welcomeDue = null;
const awayNote = 300000;
for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel'])
  document.addEventListener(type, () => (lastInputAt = Date.now()), { capture: true, passive: true });
// Here means Jarv is in front and he used it in the last five minutes. Another app, a walk
// away with Jarv in front, and a sleeping Mac all count as away.
function mateoHere(now = Date.now()) {
  return !document.hidden && document.hasFocus() && now - lastInputAt < awayNote;
}

function agentRoster(now = Date.now()) {
  return Floor.roster(
    [...sessionMap.values()].map((s) => [s.p.id + ':' + s.k, floorLookup(s.p.id, s.k)]),
    now
  );
}
function deskName(key) {
  const { p, k } = floorDesk(key);
  return (names[k] || 'An agent') + (p ? ' in ' + p.name : '');
}
function needVerb(v) {
  if (v.need === 'unread') return 'went quiet with new output';
  if (v.need === 'failed') return 'exited with code ' + (v.label.match(/-?\d+/) || ['?'])[0];
  if (v.need === 'ended') return 'ended';
  return 'has pasted text with no Return yet';
}
// Open the floor on one desk: the ⌥5 path for a desk chosen somewhere else.
function openDesk(key) {
  const { p } = floorDesk(key);
  if (!p) return;
  if (S.area !== 'station') goArea('station');
  if (!proj().visible.includes('floor') || front(proj()) !== 'floor') reveal('floor', false);
  floorFilter = 'all';
  floorSelect(key);
}
// " 2 agents need you. Press ⌥5 to jump there." for the end of a focus session.
function agentsWaiting() {
  const n = floorQueue.length;
  if (!n) return '';
  return (
    ' ' +
    (n === 1 ? deskName(floorQueue[0].key) + ' needs you' : n + ' agents need you') +
    '. Press ⌥5 to jump there.'
  );
}

// Every tick, right after attentionTick. It touches the page only when the queue changes.
function paintNeeds(force = false) {
  const now = Date.now();
  presence(now);
  const sig = floorQueue.map((v) => v.key + '/' + v.need).join();
  if (force || sig !== needSig) {
    const changed = sig !== needSig;
    needSig = sig;
    paintSidebar(Floor.needCounts(floorQueue));
    if (changed && briefOpen() && !document.hidden && !$('#sheet').open) drawBrief();
  }
  if (S.area === 'jarvis' && $('#deck .agentTile')) paintTile(now);
}
// Counts in the sidebar are patched in place, so nav() never rebuilds on a tick.
// Tooltips keep no running age ("Pasted 1m ago"), because they only change with the queue.
const needTip = (need) => need.label.replace(/ \d+[smhd]( \d+m)? ago/, '').replace(/ · quiet .*$/, '');
function paintSidebar({ total, by }) {
  for (const el of $$('#workspaces [data-need], #tools [data-need]')) {
    const n = el.dataset.need === 'floor' ? total : by[el.dataset.need] || 0;
    el.hidden = !n;
    if (el.textContent !== String(n)) el.textContent = String(n);
    el.setAttribute('aria-label', n === 1 ? '1 agent needs you' : n + ' agents need you');
  }
  for (const b of $$('#workspaces [data-desk]')) {
    const need = floorNeeds.get(b.dataset.desk);
    b.classList.toggle('need', !!need);
    b.dataset.tip ??= b.title;
    const tip = b.dataset.tip + (need ? ' · ' + needTip(need) : '');
    if (b.title !== tip) b.title = tip;
  }
}
function paintTile(now) {
  const rows = agentRoster(now);
  if (tileKey(rows) !== tileSig) return drawAgentTile(rows);
  for (const r of rows.slice(0, 3)) {
    const el = $('#deck [data-desk="' + r.key + '"]');
    if (!el) continue;
    if (el.textContent !== r.short) el.textContent = r.short;
    if (el.classList.contains('check') !== !!r.check) el.classList.toggle('check', !!r.check);
    const tip = deskName(r.key) + ' · ' + r.label;
    if (el.parentElement.title !== tip) el.parentElement.title = tip;
  }
}
const tileKey = (rows) =>
  rows
    .slice(0, 3)
    .map((r) => r.key + '/' + r.need)
    .join() +
  '|' +
  floorQueue.length;
// The Jarvis Agents tile: desks that need Mateo first, with the floor's words, then the rest.
function drawAgentTile(rows = agentRoster()) {
  const tile = $('#deck .agentTile');
  if (!tile) return;
  const kept = tile.contains(document.activeElement) ? document.activeElement.dataset.keep : '';
  const waiting = floorQueue.length,
    list = rows.slice(0, 3);
  tileSig = tileKey(rows);
  tile.innerHTML =
    '<header>' +
    ico('activity') +
    'Agents' +
    (waiting
      ? '<button type="button" class="hudNeed" data-keep="next" title="Open the next desk that needs you (⌥5)">' +
        waiting +
        ' need you</button>'
      : '') +
    iconbtn('floor', 'Agent floor', 'agentsFloor') +
    iconbtn('grid', 'All sessions', 'agentsAll') +
    '</header>' +
    (list.length
      ? list
          .map((r) => {
            const { p, k } = floorDesk(r.key);
            return (
              '<button type="button" class="hudrow' +
              (r.need ? ' need' : '') +
              '" data-keep="' +
              r.key +
              '" title="' +
              esc(deskName(r.key) + ' · ' + r.label) +
              '">' +
              ico(k) +
              '<span>' +
              names[k] +
              '<small class="trunc">' +
              esc(p ? p.name : '') +
              '</small></span><small data-desk="' +
              r.key +
              '"' +
              (r.check ? ' class="check"' : '') +
              '>' +
              esc(r.short) +
              '</small></button>'
            );
          })
          .join('')
      : agents
          .map(
            (k) =>
              '<button type="button" class="hudrow" data-keep="idle-' +
              k +
              '">' +
              ico(k) +
              '<span>' +
              names[k] +
              '</span><small>' +
              (mac ? 'Idle' : 'Preview') +
              '</small></button>'
          )
          .join(''));
  // Header buttons keep keyboard focus through a redraw too.
  $('.agentsFloor', tile).dataset.keep = 'floor';
  $('.agentsAll', tile).dataset.keep = 'all';
  on('.hudNeed', floorNext, tile);
  on('.agentsAll', () => reveal('activity'), tile);
  on('.agentsFloor', () => reveal('floor'), tile);
  for (const b of $$('.hudrow', tile)) {
    const key = b.dataset.keep;
    b.onclick = () =>
      attempt(() => {
        if (key.startsWith('idle-')) return reveal(key.slice(5));
        const r = list.find((v) => v.key === key),
          { p, k } = floorDesk(key);
        if (!p) return;
        // A desk that needs Mateo opens on the floor with its output and instruction box.
        if (r?.need) return openDesk(key);
        switchWorkspace(p.id);
        reveal(k);
      });
  }
  if (kept)
    $$('[data-keep]', tile)
      .find((b) => b.dataset.keep === kept)
      ?.focus({ preventScroll: true });
}

// The daily brief gets one Agents source and, when desks need Mateo, one priority.
function briefAgents(add, report) {
  if (!mac) return report('activity', 'Agents', 'Unavailable · Mac only', macGuide);
  const q = floorQueue,
    rows = agentRoster();
  report('activity', 'Agents', rows.length ? Floor.headline(rows) : 'No sessions running', () =>
    q.length ? openDesk(q[0].key) : reveal('floor')
  );
  if (!q.length) return;
  const first = q[0],
    more = q.length - 1;
  add(
    'agents:' + first.key + '@' + first.at,
    q.some((v) => v.need === 'failed') ? 2 : q.some((v) => v.need === 'pasted') ? 3 : 5,
    'activity',
    'Check ' + deskName(first.key),
    'Agents · ' + first.label + (more ? ' · ' + more + ' more need you' : ''),
    'Open desk',
    () => openDesk(first.key)
  );
}

// After five minutes away, one note about what needs Mateo that happened while he was gone.
// Whatever he left waiting he already knew about. Windows in view are seen on this tick.
// He counts as back only once he uses Jarv again, so a passing glance can't use up the note.
function presence(now) {
  if (!mateoHere(now)) {
    // He left at his last input in Jarv.
    if (!awayFrom) awayFrom = lastInputAt;
    return;
  }
  if (awayFrom && now - awayFrom >= awayNote) welcomeDue = { since: awayFrom, until: now + 10000 };
  awayFrom = 0;
  if (!welcomeDue) return;
  if (now > welcomeDue.until) return void (welcomeDue = null);
  // Let a toast that just appeared finish its first seconds; try again next tick.
  if (now - toastAt < 3000) return;
  const fresh = Floor.newSince(floorQueue, welcomeDue.since),
    n = fresh.length;
  welcomeDue = null;
  if (!mac || !n) return;
  floorMarkAnnounced();
  toast(
    'While you were away, ' +
      deskName(fresh[0].key) +
      ' ' +
      needVerb(fresh[0]) +
      (n > 1 ? ', and ' + (n - 1) + ' more need' + (n === 2 ? 's' : '') + ' you' : '') +
      '. Press ⌥5 to jump there.',
    7000
  );
}
