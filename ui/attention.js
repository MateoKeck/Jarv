'use strict';
// Who needs a look. Facts come from output timing, your own Return key and exit codes.
// This file never reads what a terminal says and never sends anything to one.
let watch = {},
  seenKey = '',
  seenSince = 0,
  lastInput = Date.now(),
  lastWatch = 0,
  holdUntil = 0,
  cardTimer,
  appActive = true,
  agentAlerts = { enabled: false, sound: true },
  pendingAlerts = [],
  sentAlerts = {},
  dockCount = 0;
for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown'])
  window.addEventListener(type, () => (lastInput = Date.now()), { passive: true, capture: true });

// The one terminal the person is looking at, or an empty string.
function viewingKey(now) {
  if (S.area !== 'station' || document.hidden || !document.hasFocus() || !appActive) return '';
  if (now - lastInput > 120000 || $('#sheet').open || document.body.matches('.art-only')) return '';
  const p = proj(),
    k = p && front(p);
  if (k === 'floor') return floorPick;
  return terminals.includes(k) ? p.id + ':' + k : '';
}
function watchAgents() {
  if (!mac) return;
  for (const s of sessionMap.values()) readScreen(s);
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
    updateDeck();
    if (briefOpen() && !$('#sheet').open) drawBrief();
  }
  // The floor already shows every flag.
  if (S.area === 'station' && front(proj()) === 'floor') $('#agentNotices').replaceChildren();
  for (const f of raised) {
    const where = Floor.channel({
      onScreen: onScreen(f.key),
      active: appActive && !document.hidden,
      idle: now - lastInput > 120000,
      notices: S.agentNotices,
      native: agentAlerts.enabled,
    });
    if (where === 'native') pendingAlerts.push(f);
    if (where === 'notice') agentNotice();
  }
  if (cleared.length && agentAlerts.enabled) attempt(() => api('agentClear', { items: cleared.slice(0, 16).map(alertRef), all: !Floor.waiting(watch).length }));
  sendAlerts(now);
}
const alertRef = (key) => {
  const [project, kind] = key.split(':');
  return { project, kind };
};
function sendAlerts(now) {
  pendingAlerts = pendingAlerts.filter((f) => watch[f.key]?.flag === f);
  const { send, hold } = Floor.batch(pendingAlerts, sentAlerts, now);
  pendingAlerts = hold;
  // Back in front before the alert left. The badge already shows it.
  if (!send.length || (appActive && !document.hidden && now - lastInput < 120000)) return;
  for (const f of send) sentAlerts[f.key] = now;
  const items = send.slice(0, 16).map((f) => ({
    ...alertRef(f.key),
    name: floorDesk(f.key).p.name.slice(0, 60),
    reason: f.reason,
    code: f.code || 0,
  }));
  attempt(() => api('agentNotify', { items }));
}
// A click on a Mac notification opens that agent. It never answers it.
function openAlert(ref) {
  if ($('#sheet').open) return toast('An agent needs a look. Close this window, then press ⌥5.');
  const [, project, kind] = String(ref).split('.');
  const key = project + ':' + kind;
  if (project === 'many' || !sessionMap.has(key)) {
    if (S.area !== 'station') goArea('station');
    reveal('floor');
    return project === 'many' ? jumpNext() : toast('That session has ended.');
  }
  if (S.area !== 'station') goArea('station');
  floorOpen(key);
}
function agentAlertSettings() {
  const b = sheet(
    'Agent alerts',
    '<label class="choiceRow"><input type="checkbox" id="agentCards" ' +
      (S.agentNotices ? 'checked' : '') +
      '> Show notices in Jarv</label>' +
      (mac
        ? '<label class="choiceRow"><input type="checkbox" id="agentNative" ' +
          (agentAlerts.enabled ? 'checked' : '') +
          '> Mac notifications when Jarv is behind or you step away</label>' +
          '<label class="choiceRow"><input type="checkbox" id="agentSound" ' +
          (agentAlerts.sound ? 'checked' : '') +
          '> Play a sound</label>'
        : '') +
      '<p class="subtext">Jarv sees when output stops. It can’t tell whether an agent finished or is asking for approval. Mac notifications show the agent and workspace name, never terminal text.</p>',
    [
      cancel,
      [
        'Save',
        async () => {
          S.agentNotices = $('#agentCards', b).checked;
          save();
          if (mac) {
            const enabled = $('#agentNative', b).checked;
            agentAlerts = await api('agentAlerts', { enabled, sound: $('#agentSound', b).checked });
            if (enabled && !agentAlerts.enabled)
              throw Error('Notifications are blocked. Allow Jarv notifications in System Settings.');
          }
          hideSheet();
          toast('Agent alerts saved');
        },
        'primary',
      ],
    ]
  );
}
function sessionFacts(s) {
  const { id, k, live, started, last, exit, stopped, burst, asked, touched, resized, pasted, stopAsked } = s;
  return {
    id, k, live, started, last, exit, stopped, burst, touched, resized, pasted, stopAsked,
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
  if (due !== dockCount) {
    dockCount = due;
    attempt(() => api('agentBadge', { count: due }));
  }
  b.hidden = !due;
  // Low on width, only the number shows. The name keeps the words.
  if (b.textContent !== due + '\u00a0to check') b.innerHTML = due + '<span>&nbsp;to check</span>';
  b.setAttribute('aria-label', due + ' to check');
  b.onclick = jumpNext;
  if (!due) $('#agentNotices').replaceChildren();
}
// In the Coding Station the card sits beside the layout buttons when there is room, so it
// doesn't cover an agent's title and menu.
function placeNotice() {
  const host = $('#agentNotices');
  if (!host.childElementCount) return;
  const bar = $('#layout').getBoundingClientRect(),
    taken = [$('#expand'), $('#minimized').lastElementChild].map((e) => e?.getBoundingClientRect().right || 0),
    from = Math.max(...taken, $('#stageHead').getBoundingClientRect().left);
  const room = S.area === 'station' && bar.width && bar.left - from > 29 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 20;
  host.classList.toggle('inRow', !!room);
  if (!room) return;
  host.style.setProperty('--rowTop', (bar.top + bar.bottom) / 2 + 'px');
  host.style.setProperty('--rowRight', innerWidth - bar.left + 10 + 'px');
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
  placeNotice();
  const hide = () => card.remove();
  on('.showAgent', () => (hide(), jumpNext()), card);
  on('.hideCard', hide, card);
  clearTimeout(cardTimer);
  // A card waits for you to come back, then stays its twelve seconds.
  const later = () => {
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => {
      if (!card.isConnected) return;
      if (!many && watch[f.key]?.flag) setIn($('small', card), Floor.why(watch[f.key].flag));
      if (document.hidden || !appActive || Date.now() - lastInput > 12000) later();
      else hide();
    }, 12000);
  };
  card.onpointerenter = () => clearTimeout(cardTimer);
  card.onpointerleave = later;
  later();
}
// Failed first, then the one that has waited longest. Repeat to cycle.
function jumpNext() {
  // The card has done its job.
  $('#agentNotices').replaceChildren();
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
