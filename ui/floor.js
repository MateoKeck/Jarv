'use strict';
// Agent floor: a secondary Coding Station window that shows every terminal as a desk.
// It reads sessionMap and never sends anything by itself. Paste puts text in the
// terminal input, and only the Press Return button sends a Return key.
const floorDrafts = new Map();
// Recent instructions per desk, in memory only. Up arrow in an empty box recalls them.
const floorSent = new Map();
let floorShort = false;
const floorTilt = 52;
let floorPick = '',
  // The desk that holds the room's one Tab stop when none is picked: the last one focused.
  floorRove = '',
  floorFilter = 'all',
  // The hint goes once you have opened a desk.
  floorUsed = false,
  floorCam = { x: 0, y: 0 },
  floorLaunch = null,
  floorArm = null,
  floorLayout = null;

const floorKey = (p, k) => p.id + ':' + k;
const floorDesk = (key) => {
  const [pid, k] = key.split(':');
  return { p: S.projects.find((x) => x.id === pid), k };
};
function floorLookup(pid, k) {
  if (!mac) {
    if (!agents.includes(k)) return undefined;
    return Floor.simulated(pid, k);
  }
  const s = sessionMap.get(pid + ':' + k);
  return (
    s && {
      live: s.live,
      last: s.last,
      started: s.started,
      stopped: s.stopped,
      exit: s.exit,
      writer: s.writer,
      stopAsked: s.stopAsked,
      pasted: s.pasted,
    }
  );
}
function floorPlan() {
  return Floor.plan(
    S.projects.map(({ id, name, hue }) => ({ id, name, hue })),
    floorLookup,
    { filter: floorFilter, current: S.current, now: Date.now(), watch, short: floorShort }
  );
}
function floorShape(layout) {
  return (
    layout.width +
    'x' +
    layout.depth +
    '|' +
    layout.rows.map((r) => r.id + '/' + r.hue + '/' + r.name + '=' + r.desks.map((d) => d.k).join()).join('|')
  );
}
// Sample lines for the labeled browser simulation.
function sampleLines(p, k) {
  const s = samples[p.seed] || samples.other;
  return k === 'claude' ? [s.lead, ...s.list] : [s.review, ...s.code.split('\n')];
}
function floorTail(p, k, max = 12) {
  if (!mac) return sampleLines(p, k).join('\n');
  const s = session(p, k);
  // Codex opens with a picture drawn in braille dots. It isn't output.
  return s ? screenText(s, max).replace(/[ \t]*[\u2800-\u28ff][\u2800-\u28ff \t]*/g, '').replace(/\n(?:[ \t]*\n)+/g, '\n').replace(/^\n/, '') : '';
}
function floorBubble(p, d) {
  if (!mac) {
    const lines = sampleLines(p, d.k);
    return lines[Math.floor(Date.now() / 4000) % lines.length];
  }
  if (d.state === 'idle' || d.state === 'starting') return '';
  const s = session(p, d.k);
  return s ? Floor.lastLine(agentText(s, 40), 64) : '';
}

function floorView(p, el) {
  if (!$('.floorApp', el)) buildFloor(el);
  syncFloor(el, true);
}
function buildFloor(el) {
  el.innerHTML =
    '<div class="floorApp' +
    (mac ? '' : ' simulated') +
    '" style="--tilt:' +
    floorTilt +
    'deg">' +
    '<div class="floorHead"><button type="button" class="floorCheck" title="Next agent to check (⌥5)" hidden></button><div class="floorCounts"></div>' +
    (mac ? '' : '<span class="floorSim">' + ico('sample') + 'Simulation</span>') +
    '<span class="stretch"></span>' +
    iconbtn('bell', 'Agent alerts', 'floorAlerts') +
    '<div class="floorFilter" role="group" aria-label="Workspaces on the floor">' +
    '<button type="button" data-filter="all">All</button><button type="button" data-filter="active">Active</button></div>' +
    '<button type="button" class="secondary floorReset" hidden>' +
    ico('overlap') +
    'Whole floor</button>' +
    '<button type="button" class="secondary floorStartAll"></button></div>' +
    '<div class="floorBody"><div class="floorView" tabindex="-1">' +
    // One Tab stop for the whole room (a roving tabindex). Arrow keys move between desks.
    '<div class="room" role="group" aria-label="Agent desks. Arrow keys move between desks."><div class="plane"></div></div>' +
    '<p class="floorHint"></p></div>' +
    '<aside class="inspector" tabindex="-1" aria-label="Agent details"></aside></div></div>';
  const app = $('.floorApp', el),
    view = $('.floorView', app);
  $$('[data-filter]', app).forEach(
    (b) =>
      (b.onclick = () => {
        floorFilter = b.dataset.filter;
        floorCam = floorPick ? floorCam : { x: 0, y: 0 };
        syncFloor(el, true);
      })
  );
  on(
    '.floorReset',
    () => {
      const key = floorPick;
      floorSelect('');
      // This button hides itself. The keyboard goes back to the desk.
      floorFocus(key);
    },
    app
  );
  on('.floorCheck', jumpNext, app);
  on('.floorAlerts', agentAlertSettings, app);
  on(
    '.floorStartAll',
    () => {
      const p = proj();
      if (!mac) return macGuide();
      if (agents.every((k) => running(p, k))) return arrange('split');
      if (!anyLive() && resumable().length) return resumeDialog();
      return launchDialog(p, agents, '', null, true);
    },
    app
  );
  view.addEventListener(
    'wheel',
    (e) => {
      if (!floorLayout || e.ctrlKey) return;
      e.preventDefault();
      const far = floorLayout.rows.length ? floorLayout.rows[0].y - floorLayout.rows.at(-1).y : 0;
      const wide = floorLayout.width / 2;
      floorCam = {
        x: clamp(floorCam.x - e.deltaX * 0.8, -wide, wide),
        // Scrolling down walks toward the back of the room.
        y: clamp(floorCam.y + e.deltaY * 0.8, 0, far),
      };
      floorAim = false;
      placeCamera(app);
    },
    { passive: false }
  );
  view.addEventListener('click', (e) => {
    if (!e.target.closest('.desk') && floorPick) floorSelect('');
  });
  app.addEventListener('keydown', (e) => floorKeys(e));
  // Focus decides which desk keeps the Tab stop, however it got there (click, arrows, N, ⌥5, Escape).
  app.addEventListener('focusin', (e) => {
    const desk = e.target.closest?.('.desk');
    if (!desk) return;
    floorRove = desk.dataset.key;
    rove(app);
  });
  // The view has no size while an agent takes the whole space, so watch its parent too.
  const sizes = new ResizeObserver(() => syncFloor(el));
  sizes.observe(view);
  sizes.observe($('.floorBody', app));
}
const anyLive = () => [...sessionMap.values()].some((s) => s.live);
// One desk is in the Tab order: the focused one, else the picked one, else the last one focused
// if it is still in view, else the first in view. Faded or scrolled-out desks never hold it.
function rove(app) {
  const desks = $$('.desk', app),
    ok = (b) => b.classList.contains('picked') || b.dataset.seen === '1',
    find = (key) => key && desks.find((b) => b.dataset.key === key && ok(b)),
    held = document.activeElement?.closest?.('.desk'),
    stop = (held && desks.includes(held) ? held : null) || find(floorPick) || find(floorRove) || desks.find(ok);
  for (const b of desks) {
    const index = b === stop ? 0 : -1;
    if (b.tabIndex !== index) b.tabIndex = index;
  }
}
function buildPlane(plane, layout) {
  plane.style.width = layout.width + 'px';
  plane.style.height = layout.depth + 'px';
  plane.style.left = -layout.width / 2 + 'px';
  let html =
    '<div class="wall"><span class="pane"></span><span class="pane"></span><span class="pane"></span><span class="pane"></span><span class="pane"></span></div>';
  const lines = [...new Set(layout.rows.map((r) => r.y))];
  lines.forEach((y, i) => {
    html +=
      '<div class="plant" style="left:' +
      (i % 2 ? -34 : layout.width + 34) +
      'px;top:' +
      (y - 105) +
      'px"><span class="stand"></span></div>';
  });
  for (const r of layout.rows) {
    const xs = r.desks.map((d) => d.x);
    const left = Math.min(...xs) - (floorShort ? 145 : 100),
      right = Math.max(...xs) + (floorShort ? 145 : 100);
    html +=
      '<div class="rug hue' +
      r.hue +
      '" data-y="' +
      r.y +
      '" style="left:' +
      left +
      'px;top:' +
      (r.y - 140) +
      'px;width:' +
      (right - left) +
      'px"></div>' +
      '<div class="sign" data-y="' +
      r.y +
      '" style="left:' +
      (left + right) / 2 +
      'px;top:' +
      (r.y + (floorShort ? 84 : 56)) +
      'px"><span class="stand">' +
      chip(r.hue) +
      '<b class="trunc">' +
      esc(r.name) +
      '</b></span></div>' +
      r.desks
        .map(
          (d) =>
            '<button type="button" tabindex="-1" class="desk k-' +
            d.k +
            '" data-key="' +
            d.key +
            '" data-y="' +
            d.y +
            '" style="left:' +
            d.x +
            'px;top:' +
            d.y +
            'px"><span class="stand"><span class="bubble"><span></span></span>' +
            '<span class="monitor"><span class="screen"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></span>' +
            '<span class="tabletop"></span>' +
            '<span class="worker"><span class="head"></span><span class="torso"></span><span class="arm l"></span><span class="arm r"></span></span>' +
            '<span class="chair"></span><span class="flag" aria-hidden="true">!</span>' +
            '<span class="plate">' +
            ico(d.k) +
            '<span><b>' +
            names[d.k] +
            '</b><small></small></span></span></span></button>'
        )
        .join('');
  }
  if (!layout.rows.length) html += '<div class="emptyFloor">No workspaces match this filter.</div>';
  const held = plane.contains(document.activeElement) && document.activeElement.dataset.key;
  plane.innerHTML = html;
  if (held) $('.desk[data-key="' + held + '"]', plane)?.focus({ preventScroll: true });
  for (const b of $$('.desk', plane)) {
    b.onclick = (e) => {
      e.stopPropagation();
      floorSelect(b.dataset.key);
    };
    b.ondblclick = () => attempt(() => floorOpen(b.dataset.key));
  }
}
function syncFloor(el = getPane(proj(), 'floor'), force = false) {
  const app = el && $('.floorApp', el);
  if (!app || el.hidden || S.area !== 'station') return;
  const view = $('.floorView', app),
    body = $('.floorBody', app);
  // No room for both the floor and a usable panel: the chosen agent takes the whole space.
  app.classList.toggle('tiny', !!floorPick && body.clientHeight > 0 && (body.clientHeight < 300 || (body.clientWidth <= 760 && body.clientHeight < 400)));
  // Width decides too, or spread desks would shrink to fit.
  floorShort = view.clientHeight > 0 && view.clientHeight < 330 && view.clientWidth > view.clientHeight * 2.2;
  app.classList.toggle('short', floorShort);
  const layout = floorPlan();
  floorLayout = layout;
  const desks = layout.rows.flatMap((r) => r.desks);
  if (floorPick && !desks.some((d) => d.key === floorPick)) {
    floorPick = '';
    floorCam = { x: 0, y: 0 };
  }
  const plane = $('.plane', app),
    shape = floorShape(layout);
  if (force || plane.dataset.shape !== shape) {
    // Desks moved, so aim at the picked one again.
    if (floorPick && plane.dataset.shape !== shape) {
      floorCam = Floor.focus(layout, floorPick);
      floorAim = true;
    }
    buildPlane(plane, layout);
    // New desks need their label sizes measured, even in the same arrangement.
    app.dataset.framed = app.dataset.fit = '';
    plane.dataset.shape = shape;
  }
  const crowded = layout.rows.length > 4 && !floorPick,
    tight = crowded || floorShort;
  for (const d of desks) {
    const b = $('.desk[data-key="' + d.key + '"]', plane),
      p = floorDesk(d.key).p;
    if (!b || !p) continue;
    const cls =
      'desk k-' +
      d.k +
      ' ' +
      d.state +
      (d.attn ? (d.attn.reason === 'failed' ? ' attn bad' : ' attn') : '') +
      (d.key === floorPick ? ' picked' : '') +
      (floorPick && d.key !== floorPick ? ' dim' : '') +
      (b.classList.contains('away') ? ' away' : '');
    if (b.className !== cls) b.className = cls;
    const label = (mac ? '' : 'Sample · ') + d.label;
    b.setAttribute(
      'aria-label',
      names[d.k] + ' in ' + p.name + ' · ' + label + (d.mode ? ' · ' + d.mode : '')
    );
    b.title = names[d.k] + ' · ' + p.name + ' · ' + label;
    b.setAttribute('aria-pressed', String(d.key === floorPick));
    // A crowded floor keeps the state and drops the time, which the panel still shows.
    setIn($('.plate small', b), tight && d.state === 'idle' ? 'Off' : crowded ? d.short.split(' · ')[0] : d.short);
    setIn($('.plate b', b), crowded && d.k === 'claude' ? 'Claude' : names[d.k]);
    const line = floorBubble(p, d);
    setIn($('.bubble span', b), line);
    $('.bubble', b).classList.toggle('has', !!line);
  }
  const c = Floor.tally(layout);
  const parts = [
    ['working', c.working, 'working'],
    ['starting', c.starting, 'starting'],
    ['quiet', c.quiet, 'quiet'],
    ['failed', c.failed, 'failed'],
    ['ended', c.ended, 'ended'],
    ['idle', c.idle, 'not running'],
  ].filter(([key, n]) => n || key === 'working' || key === 'idle');
  const counts = parts
    .map(([key, n, text]) => '<span class="fc ' + key + '"><i></i>' + n + ' ' + text + '</span>')
    .join('');
  const check = $('.floorCheck', app),
    due = Floor.waiting(watch).length;
  check.hidden = !due;
  const failed = Floor.waiting(watch).filter((f) => f.reason === 'failed').length;
  setIn(check, due + ' to check' + (failed ? ' · ' + failed + ' failed' : ''));
  const box = $('.floorCounts', app);
  if (box.innerHTML !== counts) box.innerHTML = counts;
  $$('[data-filter]', app).forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.filter === floorFilter))
  );
  const startAll = $('.floorStartAll', app),
    both = mac && agents.every((k) => running(proj(), k));
  const again = !anyLive() && resumable().length;
  const want = mac
    ? both
      ? 'Open terminals'
      : again
        ? 'Start last time’s ' + (again === 1 ? 'agent' : again + ' agents')
        : 'Start agents'
    : 'Get the Mac app';
  if (startAll.textContent !== want) buttonLabel(startAll, mac ? (both ? 'split' : 'play') : 'laptop', want);
  setIn(
    $('.floorHint', app),
    floorPick || floorUsed
      ? ''
      : mac
        ? 'Select a desk to see its output and give it instructions. Scroll to walk the floor.'
        : 'Sample agents show how the floor works. Nothing runs in the browser.'
  );
  $('.floorReset', app).hidden = !floorPick && !floorCam.x && !floorCam.y;
  fitRoom(app);
  placeCamera(app);
  rove(app);
  drawInspector(app);
  // The desk that had the keyboard is out of sight now.
  if (app.matches('.tiny.inspecting') && view.contains(document.activeElement)) $('.inspector', app).focus({ preventScroll: true });
}
function setIn(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}
// Frame the desks, not the floor: the boards and wall bleed past the view.
function fitRoom(app) {
  const view = $('.floorView', app),
    room = $('.room', app),
    plane = $('.plane', app);
  if (!floorLayout || !view.clientWidth) return;
  const w = view.clientWidth,
    h = view.clientHeight,
    key = plane.dataset.shape + '@' + w + 'x' + h;
  if (app.dataset.fit === key) return;
  app.dataset.fit = key;
  const bottom = 34, // clears the hint
    sky = Math.max(28, Math.round(h * 0.09)); // wall kept above the back row
  room.style.bottom = bottom + 'px';
  const before = plane.style.transform;
  plane.style.transition = room.style.transition = 'none';
  plane.style.transform = 'rotateX(' + floorTilt + 'deg)';
  const v = view.getBoundingClientRect(),
    mid = v.left + w / 2,
    boxes = $$('.desk .monitor, .desk .tabletop', plane);
  let scale = 1;
  for (let i = 0; boxes.length && i < 5; i++) {
    room.style.transform = 'scale(' + scale + ')';
    const rs = boxes.map((b) => b.getBoundingClientRect()),
      half = Math.max(...rs.map((r) => Math.max(mid - r.left, r.right - mid))),
      top = Math.min(...rs.map((r) => r.top));
    scale = clamp(
      scale * Math.min((w * 0.47) / Math.max(1, half), (h - bottom - sky) / Math.max(1, v.bottom - bottom - top)),
      // Every row fits. Chromium stops drawing a desk that crosses the top edge.
      0.4,
      2.4
    );
  }
  app.dataset.scale = scale.toFixed(3);
  // On a large display, labels grow with the desks.
  app.style.setProperty('--big', clamp(scale / 1.15, 1, 1.5).toFixed(3));
  app.classList.toggle('dense', scale < 0.72);
  room.style.transform = 'scale(' + scale + ')';
  // --px: floor pixels per screen pixel at this desk or sign.
  for (const el of $$('.desk, .sign', plane)) {
    const stand = $('.stand', el);
    el.style.setProperty('--px', (stand.offsetWidth / Math.max(1, stand.getBoundingClientRect().width)).toFixed(3));
  }
  plane.style.transform = before;
  zoomRoom(app);
  void plane.offsetWidth;
  plane.style.transition = room.style.transition = '';
}
// A selected desk comes close, but not so close that the row behind it crosses the top edge.
// A chosen desk comes closer, but the desks around it stay in view.
// A small floor that is already readable doesn't move in at all, so every desk stays visible.
// On a window bigger than 1440 x 900 a chosen desk always comes closer, and the close-up limits
// grow with the window, so a big display gets the close-up a laptop gets. At 1440 x 900 and
// smaller the factor is 1 and nothing changes.
const floorBig = () => Floor.bigWindow(innerWidth, innerHeight);
const floorRows = () => new Set(floorLayout?.rows.map((r) => r.y)).size;
const wholeFloor = (fit) => Floor.wholeFloor(fit, floorRows(), floorBig());
const closeUp = (fit) => Floor.closeUp(fit, floorRows(), floorBig());
let floorAim = false;
function zoomRoom(app) {
  const room = $('.room', app),
    fit = Number(app.dataset.scale || 1),
    scale = floorPick ? Number(app.dataset.near) || closeUp(fit) : fit;
  room.style.transform = 'scale(' + scale.toFixed(3) + ')';
  room.style.setProperty('--zoom', (scale / fit).toFixed(3));
}
// Chromium stops drawing a desk that crosses the top edge and leaves its rug bare.
// Pick the closest view where no row does. Any row that still crosses fades out whole.
function frameDesk(app, camera) {
  const plane = $('.plane', app),
    room = $('.room', app),
    view = $('.floorView', app),
    fit = Number(app.dataset.scale || 1),
    key = [floorPick, camera, plane.dataset.shape, view.clientWidth, view.clientHeight, fit].join();
  if (app.dataset.framed === key || !view.clientWidth) return;
  app.dataset.framed = key;
  const before = [room.style.transform, plane.style.transform],
    stands = new Map($$('.desk', plane).map((d) => [d.dataset.y, $('.stand', d)])),
    top = view.getBoundingClientRect().top,
    high = closeUp(fit);
  const mine = $('.desk.picked', plane)?.dataset.y;
  let best = null;
  plane.style.transition = room.style.transition = 'none';
  plane.style.transform = camera;
  for (let scale = floorPick ? high : fit; ; scale -= 0.08) {
    room.style.transform = 'scale(' + scale + ')';
    const cut = [...stands].filter(([, s]) => {
      const r = s.getBoundingClientRect();
      return r.top < top && r.bottom > top - 70;
    });
    // Losing the chosen row is far worse than fading another one.
    const cost = cut.length + (cut.some(([y]) => y === mine) ? 100 : 0);
    if (!best || cost < best.cost) best = { scale, cut, cost };
    const near = 0.8 * floorBig(),
      floor = best.cost < 100 ? Math.min(high, Math.max(fit, near)) : Math.min(fit, near);
    if (!floorPick || !best.cost || scale - 0.08 < floor) break;
  }
  app.dataset.near = floorPick ? best.scale.toFixed(3) : '';
  const away = best.cut.map(([y]) => y).filter((y) => y !== mine);
  for (const el of $$('.desk, .sign, .rug', plane)) {
    const out = away.includes(el.dataset.y);
    el.classList.toggle('away', out);
  }
  // A desk that is faded or scrolled out of the room can't hold the Tab stop. Arrow keys still reach it.
  room.style.transform = 'scale(' + best.scale + ')';
  const edge = view.getBoundingClientRect(),
    marks = $$('.desk', plane).map((d) => [d, $('.plate', d).getBoundingClientRect()]);
  for (const [d, r] of marks) {
    const seen = r.bottom > edge.top && r.top < edge.bottom && r.right > edge.left && r.left < edge.right;
    const inView = seen && !d.matches('.away') ? '1' : '';
    if (d.dataset.seen !== inView) d.dataset.seen = inView;
  }
  rove(app);
  [room.style.transform, plane.style.transform] = before;
  void plane.offsetWidth;
  plane.style.transition = room.style.transition = '';
}
function placeCamera(app) {
  // Aim again whenever the room changes size, until the person scrolls.
  if (floorAim && floorPick && floorLayout)
    floorCam = wholeFloor(Number(app.dataset.scale || 1)) ? { x: 0, y: 0 } : Floor.focus(floorLayout, floorPick);
  const plane = $('.plane', app),
    camera = 'rotateX(' + floorTilt + 'deg) translate3d(' + floorCam.x + 'px,' + floorCam.y + 'px,0)';
  frameDesk(app, camera);
  plane.style.transform = camera;
  zoomRoom(app);
  $('.floorReset', app).hidden = !floorPick && !floorCam.x && !floorCam.y;
}
function floorSelect(key, { edit = true } = {}) {
  stopCaptureFor();
  floorPick = key;
  if (key) floorUsed = true;
  floorCam = key && floorLayout ? Floor.focus(floorLayout, key) : { x: 0, y: 0 };
  floorAim = true;
  syncFloor();
  if (key && edit) $('.inspector textarea', getPane(proj(), 'floor'))?.focus({ preventScroll: true });
}
// Arrows walk between desks. Return opens the instruction box, and Escape steps back.
function floorKeys(e) {
  if (composing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const desk = e.target.closest('.desk'),
    used = () => {
      e.preventDefault();
      e.stopPropagation();
    };
  if (e.key === 'Escape' && floorPick) {
    used();
    const key = floorPick;
    // In a small window the desk is out of sight, so one Escape goes back to the floor. The draft stays.
    if (!e.target.closest('textarea') || e.target.closest('.tiny')) floorSelect('');
    return floorFocus(key);
  }
  if (!desk) return;
  const key = desk.dataset.key;
  if (e.key.startsWith('Arrow')) {
    used();
    const next = Floor.neighbor(floorLayout, key, e.key);
    if (floorPick) floorSelect(next, { edit: false });
    return floorFocus(next);
  }
  if (e.key === 'Enter') return (used(), floorSelect(key));
  if (e.key === ' ') return (used(), floorSelect(key, { edit: false }), floorFocus(key));
  if (e.key === 'n' || e.key === 'N') return (used(), jumpNext());
  if (e.key === 'o' || e.key === 'O') return (used(), attempt(() => floorOpen(key)));
}
function floorFocus(key = '') {
  const pane = getPane(proj(), 'floor');
  if (!pane) return;
  // In a small window the desks are hidden behind the chosen agent. Never leave the keyboard in a terminal.
  const panel = $('.floorApp.tiny.inspecting .inspector', pane);
  if (panel) return panel.contains(document.activeElement) || panel.focus({ preventScroll: true });
  const first = key || floorPick || Floor.waiting(watch)[0]?.key;
  const b = (first && $('.desk[data-key="' + first + '"]', pane)) || $('.desk', pane);
  b?.focus({ preventScroll: true });
}
function stopCaptureFor() {
  if (commandCapture?.field) stopCapture();
}
function floorOpen(key) {
  const { p, k } = floorDesk(key);
  if (!p) return;
  switchWorkspace(p.id);
  // Opened from an alert, the brief, ⌥5 or Jarvis, so no one is typing in it yet.
  reveal(k, 'frame');
}

function drawInspector(app) {
  const box = $('.inspector', app);
  const { p, k } = floorPick ? floorDesk(floorPick) : {};
  app.classList.toggle('inspecting', !!p);
  deskChosen();
  if (!p) {
    if (box.dataset.key) {
      box.dataset.key = '';
      box.replaceChildren();
    }
    return;
  }
  const d = floorLayout.rows.flatMap((r) => r.desks).find((v) => v.key === floorPick);
  if (box.dataset.key !== floorPick) {
    box.dataset.key = floorPick;
    box.dataset.live = '';
    box.innerHTML = inspectorMarkup(p, k);
    bindInspector(box, p, k);
    $('.inspTail', box).dataset.stick = '1';
  }
  const s = mac ? session(p, k) : null;
  // A launch prompt that ran at start no longer needs to wait in the box.
  if (floorLaunch?.key === floorPick && s?.live) {
    const area = $('textarea', box);
    if (s.prompt && s.prompt === floorLaunch.text && area) {
      area.value = '';
      floorDrafts.delete(floorPick);
    }
    floorLaunch = null;
  }
  setIn($('.inspName small', box), p.name);
  const state = $('.inspState', box);
  state.className = 'inspState ' + d.state + (d.attn ? ' attn' : '');
  setIn($('.inspLabel', box), (mac ? '' : 'Sample · ') + d.label);
  setIn($('.inspMode', box), d.mode || (mac ? 'Not started' : 'Simulated'));
  setIn($('.inspRan', box), ['ended', 'failed'].includes(d.state) ? 'Ran for' : 'Running for');
  setIn($('.inspTime', box), d.runtime || '—');
  setIn($('.inspFolder', box), mac ? (folders[p.id] ? titleSlug(p) : 'Not chosen') : 'Preview');
  const goal = $('.inspGoal', box);
  goal.hidden = !s?.prompt;
  if (s?.prompt) setIn($('pre', goal), s.prompt);
  const tail = $('.inspTail', box);
  const text = floorTail(p, k) || (!mac ? '' : s && !s.live ? 'This session left no output.' : 'No output yet.');
  if (tail.textContent !== text) {
    // Follow new output unless the person scrolled up to read.
    const end = tail.dataset.stick || tail.scrollTop + tail.clientHeight >= tail.scrollHeight - 4;
    tail.textContent = text;
    if (end) tail.scrollTop = tail.scrollHeight;
  }
  tail.dataset.stick = '';
  disarmReturn(box);
  const live = mac ? (s?.live ? 'live' : s ? 'ended' : 'none') : 'sim';
  if (box.dataset.live !== live) {
    box.dataset.live = live;
    drawActions(box, p, k, live);
  }
}
function inspectorMarkup(p, k) {
  const rabbit = k === 'coderabbit';
  return (
    '<header class="inspHead">' +
    ico(k) +
    '<div class="inspName"><b>' +
    names[k] +
    '</b><small class="trunc">' +
    esc(p.name) +
    '</small></div>' +
    iconbtn('close', 'Close agent details', 'inspClose') +
    '</header><div class="inspScroll">' +
    '<div class="inspState"><i></i><span class="inspLabel"></span></div>' +
    '<dl class="inspFacts"><div><dt>Mode</dt><dd class="inspMode"></dd></div>' +
    '<div><dt class="inspRan">Running for</dt><dd class="inspTime"></dd></div>' +
    '<div><dt>Folder</dt><dd class="inspFolder trunc"></dd></div></dl>' +
    '<div class="inspGoal" hidden><h3>Launch prompt</h3><pre class="lines"></pre></div>' +
    '<h3 class="inspTitle">' +
    (mac ? 'Recent output' : 'Sample output') +
    (rabbit || agents.includes(k) ? iconbtn('swap', 'Hand this output to the other agent', 'handOff') : '') +
    iconbtn('copy', 'Copy recent output', 'copyTail') +
    '</h3><pre class="inspTail lines"></pre>' +
    (rabbit
      ? '<p class="subtext">CodeRabbit reviews uncommitted changes once and exits. Start it again after new edits.</p></div>'
      : '</div><div class="instruct"><label class="field"><span>Instruction for ' +
        names[k] +
        '</span><textarea class="edit" rows="3" maxlength="24000" spellcheck="false" placeholder="Tell ' +
        names[k] +
        ' what to do next…"></textarea></label>' +
        '<div class="instructBar">' +
        iconbtn('dictation', 'Dictate an instruction', 'floorMic') +
        (agents.includes(k) ? iconbtn('bookmark', 'Use or save a prompt', 'floorSaved') : '') +
        '<span class="stretch"></span><button type="button" class="secondary pressReturn">⏎ Press Return</button>' +
        '<button type="button" class="primary floorGo"></button></div>' +
        '<p class="subtext instructHelp"></p></div>') +
    '<footer class="inspFoot"><button type="button" class="mutelink openTerm">' +
    ico('shell') +
    'Open terminal</button><span class="stretch"></span><button type="button" class="mutelink startStop"></button></footer>'
  );
}
function bindInspector(box, p, k) {
  const key = floorKey(p, k),
    area = $('textarea', box);
  on('.inspClose', () => (floorSelect(''), floorFocus(key)), box);
  on('.copyTail', () => copy(floorTail(p, k, 60) || ' '), box);
  // Text selected in the recent output here is what gets handed over.
  on(
    '.handOff',
    () => {
      const sel = window.getSelection();
      return handoffDialog(p, k, sel && !sel.isCollapsed && $('.inspTail', box).contains(sel.anchorNode) ? String(sel) : '');
    },
    box
  );
  on('.openTerm', () => floorOpen(key), box);
  if (!area) return;
  area.value = floorDrafts.get(key) || '';
  area.oninput = () => {
    if (area.value) floorDrafts.set(key, area.value);
    else floorDrafts.delete(key);
  };
  area.onkeydown = (e) => {
    const sent = floorSent.get(key) || [];
    if (e.key === 'ArrowUp' && sent.length && (!area.value || sent.includes(area.value))) {
      e.preventDefault();
      const at = area.value ? sent.indexOf(area.value) : sent.length;
      area.value = sent[Math.max(0, at - 1)];
      area.oninput();
      return;
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !composing(e)) {
      e.preventDefault();
      if (!e.repeat) $('.floorGo', box).click();
    }
  };
  on('.floorMic', () => captureToggle('station', area), box);
  on('.floorSaved', (btn) => savedMenu(btn, p, k, area), box);
  on('.pressReturn', () => floorReturn(p, k), box);
  // A held key repeats. Each Return sent needs its own press.
  // Space would click the button too, and only Return should press Return.
  const ret = $('.pressReturn', box);
  // ⌘, Ctrl, ⌥ or Shift with Return does nothing here either.
  ret.onkeydown = ret.onkeyup = (e) => {
    if (e.repeat || e.key === ' ' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey))) e.preventDefault();
  };
  on(
    '.floorGo',
    () => {
      const live = box.dataset.live;
      if (live === 'sim') return floorSave(p, k, area);
      if (live === 'live') return floorPaste(p, k, area);
      return floorStart(p, k, area.value.trim());
    },
    box
  );
}
const instructTip = '⌘⏎ pastes it into the terminal. Read the output, then press ⏎ to run. ↑ brings back earlier instructions.';
function drawActions(box, p, k, live) {
  const go = $('.floorGo', box),
    ret = $('.pressReturn', box),
    help = $('.instructHelp', box),
    end = $('.startStop', box),
    shell = !agents.includes(k) && k !== 'coderabbit';
  if (go) {
    if (live === 'sim') buttonLabel(go, 'bookmark', 'Save to Prompts');
    else if (live === 'live') buttonLabel(go, 'both', 'Paste');
    else buttonLabel(go, 'play', 'Start ' + names[k]);
    go.hidden = live === 'sim' && shell;
    ret.hidden = live !== 'live';
    help.textContent =
      live === 'sim'
        ? 'This is a simulation. Agents run in the Mac app. Save your instruction to use it there.'
        : live === 'live'
          ? instructTip
          : shell
            ? 'Start a login shell in this workspace folder, then paste commands.'
            : 'Review the folder and role before starting. You can run this instruction at launch.';
  }
  // The button beside it already starts a new session.
  end.hidden = live === 'sim' || (live !== 'live' && !!go);
  if (live === 'live') {
    buttonLabel(end, 'stop', 'Stop session');
    end.onclick = () => attempt(() => stopDialog(p, k));
  } else {
    buttonLabel(end, live === 'ended' ? 'reset' : 'play', live === 'ended' ? 'Start again' : 'Start');
    end.onclick = () => attempt(() => floorStart(p, k, $('textarea', box)?.value.trim() || ''));
  }
}
function savedMenu(btn, p, k, area) {
  const list = p.prompts.filter((m) => m.target === k || m.target === 'both').slice(0, 12);
  const text = area.value.trim();
  menu(btn, [
    p.name + ' prompts',
    ...list.map((m) => [
      m.text.split('\n')[0].slice(0, 72),
      () => {
        area.value = m.text;
        area.oninput();
        area.focus();
      },
      'bookmark',
      m.target === 'both' ? 'Both' : '',
    ]),
    ...(list.length ? [] : [['No saved prompts for ' + names[k], null, 'bookmark']]),
    null,
    ['Save this instruction', text ? () => savePrompt(p, text, k) : null, 'noteadd'],
  ]);
}
function floorSave(p, k, area) {
  if (!agents.includes(k)) return macGuide();
  savePrompt(p, area.value, k);
  area.value = '';
  area.oninput();
}
function floorPaste(p, k, area) {
  const s = session(p, k),
    text = area.value.trim();
  if (!s?.live) throw Error(names[k] + ' is not running in ' + p.name + '.');
  if (!text) throw Error('Write an instruction first.');
  if (!safePrompt(text)) throw Error('Remove terminal control characters and tabs before pasting.');
  if (!s.term.modes.bracketedPasteMode)
    return sheet(
      'Check the terminal',
      '<p>' + esc(names[k]) + ' can’t take pasted text yet. Finish sign-in and any trust question in the terminal, then paste again. Your instruction is kept.</p>',
      [
        cancel,
        [
          'Copy text',
          () => {
            hideSheet();
            return copy(text);
          },
          'primary',
        ],
      ]
    );
  // No Return key is sent here, even when the text spans lines.
  const working = Floor.deskState(s).state === 'working',
    key = floorKey(p, k);
  // Counted before the paste, so an earlier copy on screen is not taken for this one.
  const before = screenText(s, 125, true);
  pasteInto(s, text);
  floorArm = { key, pastedAt: Date.now(), working, released: !floorHeld, text, before };
  floorSent.set(key, [...(floorSent.get(key) || []).filter((v) => v !== text), text].slice(-20));
  armReturn();
  setIn($('.instructHelp', area.closest('.inspector')), instructTip);
  area.value = '';
  area.oninput();
  toast('Pasted into ' + names[k] + ' in ' + p.name + '. Nothing runs until you press Return.', 5200);
}
// Moves focus to Press Return only after the pasting key is released, so holding
// the keys can never paste and run. A busy agent is never armed.
let floorHeld = false;
// Where the Return now held down was first pressed. Terminals ignore repeats from elsewhere.
let returnFrom = null;
// The same for Escape, which interrupts an agent.
let escapeFrom = null;
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' && !e.repeat) escapeFrom = e.target;
    if (e.key !== 'Enter') return;
    floorHeld = true;
    if (!e.repeat) returnFrom = e.target;
    // One held Return acts once. It never carries into the field, button or dialog that gets focus next.
    else if (returnFrom !== e.target) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true
);
window.addEventListener(
  'keyup',
  (e) => {
    if (e.key === 'Escape') escapeFrom = null;
    if (e.key !== 'Enter' && e.key !== 'Meta') return;
    if (e.key === 'Enter') returnFrom = null;
    if (e.key === 'Enter' || e.key === 'Meta') floorHeld = false;
    if (floorArm && !floorArm.released) {
      floorArm.released = true;
      armReturn();
    }
  },
  true
);
window.addEventListener('blur', () => {
  floorHeld = false;
  floorArm = null;
  returnFrom = null;
  escapeFrom = null;
  // Output can change while Jarv is in the background. Coming back must not find Return one key away.
  floorLeave('You left Jarv. Read the output again, then press Return.');
});
// Press Return never keeps the keyboard once attention goes elsewhere: another app, the drawer or a
// dialog, which would give focus back to it on closing. The recent output takes it, where Return types nothing.
function floorLeave(note = 'Read the output again, then press Return.') {
  const b = document.activeElement;
  if (!b?.matches('.pressReturn')) return;
  const box = b.closest('.inspector'),
    tail = $('.inspTail', box);
  tail.tabIndex = -1;
  tail.focus({ preventScroll: true });
  setIn($('.instructHelp', box), note);
}
function floorArmed() {
  if (!floorArm) return false;
  const { p, k } = floorDesk(floorArm.key),
    s = p && session(p, k);
  // Read again each time. An approval question can replace the text after it was shown.
  floorArm.shown = !!s?.live && s.last >= floorArm.pastedAt && Floor.echoed(floorArm.text, screenText(s, 125, true), floorArm.before);
  return Floor.armed({ ...floorArm, current: floorPick, live: !!s?.live, last: s?.last });
}
function armReturn(from = null) {
  // Output from another agent can't change this one. Skip reading the terminal for it.
  if (!floorArm || (from && floorArm.key !== floorKey(from.p, from.k))) return;
  const box = $('.inspector', getPane(proj(), 'floor') || document),
    b = $('.pressReturn', box || document);
  if (!b) return;
  // An approval question can arrive between two redraws. Step back at once, not at the next one.
  if (!floorArmed()) return floorArm?.ready && disarmReturn(box);
  if (floorArm.ready) return;
  floorArm.ready = true;
  // Typing that has moved on stays where it is.
  const at = document.activeElement;
  if (at === document.body || (box?.contains(at) && !at.value)) b.focus({ preventScroll: true });
}
// New output after a paste could be an approval question. Step back so it gets read.
function disarmReturn(box) {
  if (!floorArm?.released || floorArm.key !== floorPick) return;
  if (floorArmed()) return armReturn();
  // Give the terminal a moment to show the text.
  if (!floorArm.ready && Date.now() - floorArm.pastedAt < 1500) return;
  if (!floorArm.ready && !floorArm.working) {
    const late = floorArm.shown;
    floorArm = null;
    // The text is there. It only came too late to offer Return.
    if (late) return;
    const { p, k } = floorDesk(floorPick),
      s = p && session(p, k),
      note = s && Floor.asking('', screenText(s, 125, true))
        ? names[k] + ' is showing a menu, so Return would answer that. Open the terminal to choose.'
        : 'Jarv can’t see your text in the terminal. Open the terminal and check before you press Return.';
    setIn($('.instructHelp', box), note);
    toast(note, 7000);
    return;
  }
  floorArm = null;
  if (document.activeElement === $('.pressReturn', box)) floorLeave('New output since you pasted. Read it, then press Return.');
}
async function floorReturn(p, k) {
  floorArm = null;
  // The next Return must not land here, where it could answer a question that comes up now.
  const box = $('.inspector', getPane(proj(), 'floor') || document);
  if (box && document.activeElement === $('.pressReturn', box)) $('textarea', box)?.focus({ preventScroll: true });
  const s = session(p, k);
  if (!s?.live) throw Error('This terminal has ended.');
  // A double click is one press. A second one within 0.7 s is dropped.
  if (Floor.again(s.returned, Date.now())) return;
  s.returned = Date.now();
  const pasted = s.pasted;
  await api('input', { id: s.id, text: '\r' });
  // Text pasted while this was on its way still waits for its own Return.
  if (s.pasted === pasted) s.pasted = 0;
  s.asked = s.touched = Date.now();
  updateActivity();
  toast('Pressed Return in ' + names[k] + ' · ' + p.name);
}
function floorStart(p, k, text) {
  if (!mac) return macGuide();
  floorLaunch = text ? { key: floorKey(p, k), text } : null;
  // Launches always happen in the current workspace, so the floor follows.
  if (p !== proj()) {
    switchWorkspace(p.id);
    reveal('floor', false);
  }
  return launchDialog(p, [k], agents.includes(k) ? text : '', null, true);
}
// Jarvis: open the floor on one agent with a draft. Nothing is pasted.
// An unsent instruction moves to Prompts first, as with the shared bar.
function floorAsk(p, k, text) {
  const key = floorKey(p, k),
    draft = text.trim().slice(0, 24000),
    earlier = (floorDrafts.get(key) || '').trim();
  const apply = () => {
    hideSheet();
    reveal('floor', false);
    floorFilter = 'all';
    if (draft) floorDrafts.set(key, draft);
    const box = $('.inspector', getPane(proj(), 'floor'));
    if (box) box.dataset.key = '';
    floorSelect(key);
    toast('Draft ready for ' + names[k] + ' in ' + p.name + '. Nothing sent.');
  };
  if (earlier && draft && earlier !== draft)
    return ask(
      'Keep your current instruction?',
      'Your unsent instruction for ' + names[k] + ' in ' + p.name + ' will move to Prompts first.',
      'Save and continue',
      () => {
        savePrompt(p, earlier, k);
        apply();
      }
    );
  apply();
}
