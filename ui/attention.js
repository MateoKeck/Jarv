'use strict';
// Who needs a look. Facts come from output timing, your own Return key and exit codes.
// This file never reads what a terminal says and never sends anything to one.
let watch = {},
  seenKey = '',
  seenSince = 0,
  lastInput = Date.now(),
  lastWatch = 0,
  holdUntil = 0,
  cardTimer;
for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown'])
  window.addEventListener(type, () => (lastInput = Date.now()), { passive: true, capture: true });

// The one terminal the person is looking at, or an empty string.
function viewingKey(now) {
  if (S.area !== 'station' || document.hidden || !document.hasFocus()) return '';
  if (now - lastInput > 120000 || $('#sheet').open || document.body.matches('.art-only')) return '';
  const p = proj(),
    k = p && front(p);
  if (k === 'floor') return floorPick;
  return terminals.includes(k) ? p.id + ':' + k : '';
}
function watchAgents() {
  if (!mac) return;
  const now = Date.now();
  // After the Mac wakes, every agent looks quiet. Give output a moment to resume.
  if (lastWatch && now - lastWatch > 30000) holdUntil = now + 15000;
  lastWatch = now;
  if (now < holdUntil) return;
  const viewing = viewingKey(now);
  if (viewing !== seenKey) {
    seenKey = viewing;
    seenSince = now;
  }
  const rows = [...sessionMap.values()].map((s) => ({ ...sessionFacts(s), key: s.p.id + ':' + s.k }));
  const { next, raised, cleared } = Floor.attend(watch, rows, {
    now,
    viewing,
    dwelled: !!viewing && now - seenSince >= 1500,
  });
  watch = next;
  if (raised.length || cleared.length) {
    nav();
    drawAttention();
  }
  // The floor already shows every flag.
  if (S.area === 'station' && front(proj()) === 'floor') $('#agentNotices').replaceChildren();
  const away = raised.filter((f) => !onScreen(f.key));
  if (away.length) agentNotice();
}
function sessionFacts(s) {
  const { id, k, live, started, last, exit, stopped, burst, asked, touched, resized, stopAsked } = s;
  return {
    id, k, live, started, last, exit, stopped, burst, touched, resized, stopAsked,
    // An approved launch prompt counts as the first request.
    asked: asked || (s.prompt ? started : 0),
  };
}
function onScreen(key) {
  if (S.area !== 'station' || document.hidden) return false;
  const p = proj(),
    [pid, k] = key.split(':'),
    top = front(p);
  return top === 'floor' || (pid === p.id && (p.zoom ? p.zoom === k : p.visible.includes(k)));
}
function drawAttention() {
  const due = Floor.waiting(watch).length,
    b = $('#attention');
  b.hidden = !due;
  setIn(b, due + ' to check');
  b.onclick = jumpNext;
  if (!due) $('#agentNotices').replaceChildren();
}
function agentNotice() {
  const list = Floor.waiting(watch),
    f = list[0];
  if (!f) return;
  const { p, k } = floorDesk(f.key);
  if (!p) return;
  const many = list.length > 1,
    card = make(
      'div',
      { class: 'agentCard glass' },
      ico(many ? 'floor' : k) +
        '<div><b class="trunc">' +
        (many ? list.length + ' agents to check' : names[k] + ' · ' + esc(p.name)) +
        '</b><small class="trunc">' +
        (many ? names[k] + ' in ' + esc(p.name) + ' first' : esc(Floor.why(f))) +
        '</small></div><button type="button" class="secondary showAgent">Show</button>' +
        iconbtn('close', 'Dismiss', 'hideCard')
    );
  $('#agentNotices').replaceChildren(card);
  const hide = () => card.remove();
  on('.showAgent', () => (hide(), jumpNext()), card);
  on('.hideCard', hide, card);
  clearTimeout(cardTimer);
  const later = () => (cardTimer = setTimeout(hide, 12000));
  card.onpointerenter = () => clearTimeout(cardTimer);
  card.onpointerleave = later;
  later();
}
// Failed first, then the one that has waited longest. Repeat to cycle.
function jumpNext() {
  const now = S.area === 'station' && front(proj()) === 'floor' ? floorPick : viewingKey(Date.now());
  const key = Floor.nextWaiting(watch, now);
  if (!key) return toast('No agents to check.');
  if (S.area === 'station' && front(proj()) === 'floor') {
    floorFilter = 'all';
    return floorSelect(key);
  }
  if (S.area !== 'station') goArea('station');
  floorOpen(key);
}
