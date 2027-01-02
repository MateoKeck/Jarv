'use strict';
// Agent floor: a secondary Coding Station window that shows every terminal as a desk.
// It reads sessionMap and never sends anything by itself. Paste puts text in the
// terminal input, and only the Press Return button sends a Return key.
const floorDrafts = new Map();
const floorTilt = 48;
let floorPick = '',
  // The desk that holds the floor's one Tab stop when none is picked: the last one focused.
  floorRove = '',
  floorFilter = 'all',
  floorCam = { x: 0, y: 0 },
  floorLaunch = null,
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
      seen: s.seen,
      burst: s.burst,
      pasted: s.pasted,
    }
  );
}
function floorPlan() {
  return Floor.plan(
    S.projects.map(({ id, name, hue }) => ({ id, name, hue })),
    floorLookup,
    // A phone stacks the pods one per line, so each desk gets the width of the screen.
    { filter: floorFilter, current: S.current, now: Date.now(), ...(small() ? { cols: 1 } : {}) }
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
function floorTail(p, k, max = 40) {
  if (!mac) return sampleLines(p, k).join('\n');
  const s = session(p, k);
  return s ? screenText(s, max) : '';
}
function floorBubble(p, d) {
  if (!mac) {
    const lines = sampleLines(p, d.k);
    return lines[Math.floor(Date.now() / 4000) % lines.length];
  }
  if (d.state === 'idle' || d.state === 'starting') return '';
  const s = session(p, d.k);
  return s ? Floor.lastLine(screenText(s, 6), 64) : '';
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
    '<div class="floorHead"><div class="floorCounts"></div>' +
    (mac ? '' : '<span class="floorSim">' + ico('sample') + 'Simulation</span>') +
    '<span class="stretch"></span>' +
    // The way back to the overview leads the controls; the attention jump sits beside the
    // main action, where it reads first.
    '<button type="button" class="secondary floorReset" hidden>' +
    ico('overlap') +
    'Whole floor</button>' +
    '<div class="floorFilter" role="group" aria-label="Workspaces on the floor">' +
    '<button type="button" data-filter="all">All</button><button type="button" data-filter="active">Active</button></div>' +
    '<button type="button" class="secondary floorNext" hidden></button>' +
    '<button type="button" class="secondary floorStartAll"></button></div>' +
    '<div class="floorBody"><div class="floorView" tabindex="-1">' +
    // One Tab stop for the whole room (a roving tabindex); arrow keys move between desks.
    '<div class="room" role="group" aria-label="Agent desks. Arrow keys move between desks."><div class="plane"></div></div>' +
    // Over the boss's shoulder: Mateo in his chair at the corner of the frame, his desk edge below.
    '<div class="boss" aria-hidden="true"><span class="bossDesk"><i class="bossLaptop"></i><i class="mug"></i><i class="bossPlant"><i></i><i></i><i></i><i></i><i></i></i></span>' +
    '<span class="bossMe"><i class="bmBody"></i><i class="bmHead"></i><i class="bcBack"></i></span></div>' +
    '<p class="floorHint"></p></div>' +
    '<aside class="inspector" aria-label="Agent details"></aside></div></div>';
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
  on('.floorReset', () => floorSelect(''), app);
  on('.floorNext', () => floorNext(), app);
  on(
    '.floorStartAll',
    () => {
      const p = proj();
      if (!mac) return macGuide();
      if (agents.every((k) => running(p, k))) return arrange('split');
      return launchDialog(p, agents);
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
      placeCamera(app);
    },
    { passive: false }
  );
  // Touch screens only (a phone or tablet): the Mac's web view has no touch points.
  if (navigator.maxTouchPoints > 0) floorSwipe(app, view);
  view.addEventListener('click', (e) => {
    if (!e.target.closest('.desk') && floorPick) floorSelect('');
  });
  app.addEventListener('keydown', (e) => {
    const typing = e.target.closest('textarea,input,select');
    const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
    // Only on the floor itself: header and inspector buttons keep their own arrow keys.
    if (dir && e.target.closest('.floorView') && !e.metaKey && !e.altKey && !e.ctrlKey && floorLayout) {
      e.preventDefault();
      // With no desk picked, the first arrow picks the focused desk (the room's Tab stop),
      // or the first desk when focus is on the room itself.
      const held = !floorPick && e.target.closest('.desk')?.dataset.key;
      floorSelect(held || Floor.neighbor(floorLayout, floorPick, dir), false);
      $('.desk[data-key="' + floorPick + '"]', app)?.focus({ preventScroll: true });
      return;
    }
    if (!typing && (e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      return floorNext();
    }
    if (e.key === 'Escape' && floorPick && typing) {
      // First Esc leaves the instruction box for the desk, so arrows work again.
      e.preventDefault();
      e.stopPropagation();
      $('.desk[data-key="' + floorPick + '"]', app)?.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape' && floorPick && !e.target.closest('textarea')) {
      e.preventDefault();
      e.stopPropagation();
      floorSelect('');
    }
  });
  // Focus decides which desk keeps the Tab stop, however it got there (click, arrows, N, ⌥5).
  app.addEventListener('focusin', (e) => {
    const desk = e.target.closest?.('.desk');
    if (!desk || !app.contains(desk)) return;
    floorRove = desk.dataset.key;
    rove(app);
  });
  new ResizeObserver(() => {
    // Layout is fresh here, so the size is cheap to read. Ticks use this copy instead of
    // reading the view after their own writes, which forced a style pass over the 3D room.
    floorSizes.set(view, [view.clientWidth, view.clientHeight]);
    // A phone turned (or a browser window crossed 760px): plan the floor again now.
    if (floorLayout && small() !== floorStacked) return void syncFloor(el);
    fitRoom(app);
    compactInspector(app);
  }).observe(view);
}
const floorSizes = new WeakMap();
// Touch screens walk the floor with a swipe, as the wheel does: drag up to walk toward the
// back. Only touch pointers (a phone or tablet) start one; a tap still picks a desk.
function floorSwipe(app, view) {
  let walk = null,
    walked = 0;
  // The same test as the listeners: a touchscreen laptop (fine primary pointer) swipes too.
  view.style.touchAction = 'none';
  // A swipe that ends over a desk is not a tap on it.
  view.addEventListener(
    'click',
    (e) => {
      if (Date.now() - walked < 400) e.stopPropagation();
    },
    true
  );
  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary || !floorLayout) return;
    walk = { x: e.clientX, y: e.clientY, cam: { ...floorCam }, id: e.pointerId, moved: false };
  });
  view.addEventListener('pointermove', (e) => {
    if (!walk || e.pointerId !== walk.id || !floorLayout) return;
    const dx = e.clientX - walk.x,
      dy = e.clientY - walk.y;
    if (!walk.moved && Math.hypot(dx, dy) < 10) return;
    if (!walk.moved) {
      walk.moved = true;
      view.setPointerCapture?.(e.pointerId);
      app.classList.add('walking');
    }
    // A finger's move covers the same stretch of floor on screen: undo the room's scale and
    // the floor's tilt.
    const k = 1 / Math.max(0.2, (Number(app.dataset.zoom) || 0.6) * Math.cos((floorTilt * Math.PI) / 180)),
      far = floorLayout.rows.length ? floorLayout.rows[0].y - floorLayout.rows.at(-1).y : 0,
      wide = floorLayout.width / 2;
    floorCam = {
      x: clamp(walk.cam.x + dx * k * 0.8, -wide, wide),
      y: clamp(walk.cam.y - dy * k, 0, far),
    };
    placeCamera(app);
  });
  const end = (e) => {
    if (!walk || e.pointerId !== walk.id) return;
    if (walk.moved) walked = Date.now();
    walk = null;
    app.classList.remove('walking');
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
}
// One desk is in the Tab order: the picked one, else the last one focused, else the first.
function rove(app) {
  const desks = $$('.desk', app),
    has = (key) => key && desks.some((b) => b.dataset.key === key),
    stop = has(floorPick) ? floorPick : has(floorRove) ? floorRove : desks[0]?.dataset.key;
  for (const b of desks) {
    const index = b.dataset.key === stop ? 0 : -1;
    if (b.tabIndex !== index) b.tabIndex = index;
  }
}
function buildPlane(plane, layout) {
  plane.style.width = layout.width + 'px';
  plane.style.height = layout.depth + 'px';
  plane.style.left = -layout.width / 2 + 'px';
  plane.style.setProperty('--w', layout.width + 'px');
  // The tightest desk pitch on the floor: no name tag grows wider than it, so tags never touch.
  const pitch = Math.min(
    200,
    ...layout.rows.filter((r) => r.desks.length > 1).map((r) => r.desks[1].x - r.desks[0].x)
  );
  plane.style.setProperty('--pitch', pitch + 'px');
  // The widest tag ("Second shell") is about 116px before it grows.
  plane.style.setProperty('--tag-most', ((pitch - 14) / 116).toFixed(3));
  plane.dataset.pitch = pitch;
  // The floor and back wall run past the fitted layout so the room fills the frame.
  let html =
    '<div class="apron"></div><div class="beams"><i></i><i></i><i></i></div><div class="wall"></div>';
  // The window is six narrow panes, each its own small layer: a wide or tall 3D layer
  // seen up close may paint only in part. Each pane shows its slice of one view.
  for (let i = 0; i < 6; i++)
    html +=
      '<div class="bay" style="--i:' + i + '"><span class="sky"></span><span class="bridge"></span></div>';
  html += '<div class="credenza"></div>';
  const leaf = '<span class="stand"><i></i><i></i><i></i><i></i><i></i><i></i></span>';
  html +=
    '<div class="plant tall l" style="left:-30px;top:70px">' +
    leaf +
    '</div>' +
    '<div class="plant tall r" style="left:' +
    (layout.width + 30) +
    'px;top:70px">' +
    leaf +
    '</div>';
  for (const r of layout.rows) {
    const xs = r.desks.map((d) => d.x);
    const left = Math.min(...xs) - 112,
      right = Math.max(...xs) + 112;
    // The sign stands in the aisle just left of the pod's first monitor, or halfway to the
    // pod on its left when the aisle is narrow. Its card may grow as wide as the gap.
    const own = Math.min(...xs) - 48,
      prev = Math.max(
        -Infinity,
        ...layout.rows
          .filter((v) => v.y === r.y && Math.max(...v.desks.map((d) => d.x)) < Math.min(...xs))
          .flatMap((v) => v.desks.map((d) => d.x + 48))
      ),
      post = Math.round(Math.max((prev + own) / 2, own - 124)),
      room = Math.min(2 * (own - post) - 18, 280);
    html +=
      '<div class="rug hue' +
      r.hue +
      '" style="left:' +
      left +
      'px;top:' +
      (r.y - 196) +
      'px;width:' +
      (right - left) +
      'px"></div>' +
      // The sign stands on a post in the aisle, raised above the desktops beside the monitors.
      '<div class="sign hue' +
      r.hue +
      '" style="left:' +
      post +
      'px;top:' +
      (r.y - 24) +
      'px;--room:' +
      room +
      'px"><span class="stand"><span class="signCard">' +
      chip(r.hue) +
      '<b class="trunc">' +
      esc(r.name) +
      '</b></span></span></div>' +
      r.desks
        .map(
          (d) =>
            '<button type="button" tabindex="-1" class="desk k-' +
            d.k +
            '" data-key="' +
            d.key +
            '" style="left:' +
            d.x +
            'px;top:' +
            d.y +
            // The bubble and badge have their own billboard, so shading a desk never dims them.
            'px"><span class="stand sig"><span class="bubble"><span></span></span><span class="beacon"></span></span>' +
            // The lines scroll as one strip: one animation per screen, not eight.
            '<span class="stand body"><span class="monitor"><span class="screen"><span class="feed"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></span></span>' +
            '<span class="tabletop"><i class="lamp"></i><i class="deskKeys"></i></span>' +
            '<span class="worker"><span class="head"></span><span class="torso"></span><span class="arm l"></span><span class="arm r"></span></span>' +
            '<span class="chair"></span></span>' +
            // The name tag stands on the floor just in front of the desk, never below it.
            '<span class="stand tag"><span class="plate">' +
            ico(d.k) +
            '<span><b>' +
            names[d.k] +
            '</b><small></small></span></span></span></button>'
        )
        .join('');
  }
  if (!layout.rows.length) html += '<div class="emptyFloor">No workspaces match this filter.</div>';
  plane.innerHTML = html;
  for (const b of $$('.desk', plane)) {
    b.onclick = (e) => {
      e.stopPropagation();
      // A tap opens the details without raising the on-screen keyboard over them.
      floorSelect(b.dataset.key, !matchMedia('(hover: none)').matches);
    };
    b.ondblclick = () => attempt(() => floorOpen(b.dataset.key));
  }
}
let floorStacked = false;
function syncFloor(el = getPane(proj(), 'floor'), force = false) {
  const app = el && $('.floorApp', el);
  if (!app || el.hidden || S.area !== 'station') return;
  const layout = floorPlan(),
    // The phone's one-pod-per-line plan moves every desk: the camera's spot is stale.
    turned = !!floorLayout && small() !== floorStacked;
  floorStacked = small();
  floorLayout = layout;
  const desks = layout.rows.flatMap((r) => r.desks);
  if (floorPick && !desks.some((d) => d.key === floorPick)) {
    floorPick = '';
    floorCam = { x: 0, y: 0 };
  }
  const plane = $('.plane', app),
    shape = floorShape(layout);
  if (force || plane.dataset.shape !== shape) {
    // A rebuild replaces the desks; keyboard focus stays on the same desk if it still exists.
    const held = plane.contains(document.activeElement) && document.activeElement.dataset.key;
    buildPlane(plane, layout);
    plane.dataset.shape = shape;
    if (held) $('.desk[data-key="' + held + '"]', plane)?.focus({ preventScroll: true });
  }
  for (const d of desks) {
    const b = $('.desk[data-key="' + d.key + '"]', plane),
      p = floorDesk(d.key).p;
    if (!b || !p) continue;
    const need = floorNeeds.get(d.key);
    const cls =
      'desk k-' +
      d.k +
      ' ' +
      d.state +
      (d.check ? ' check' : '') +
      (need ? ' need need-' + need.need : '') +
      (d.key === floorPick ? ' picked' : '') +
      (floorPick && d.key !== floorPick ? ' dim' : '');
    if (b.className !== cls) b.className = cls;
    const label = (mac ? '' : 'Sample · ') + (need ? need.label : d.label);
    // Attributes are written only when they change, so a quiet tick leaves the room's styles alone.
    setAttr(b, 'aria-label', names[d.k] + ' in ' + p.name + ' · ' + label + (d.mode ? ' · ' + d.mode : ''));
    setAttr(b, 'title', names[d.k] + ' · ' + p.name + ' · ' + label);
    setAttr(b, 'aria-pressed', String(d.key === floorPick));
    setIn($('.plate small', b), need ? need.label.split(' · ')[0] : d.short);
    const line = floorBubble(p, d);
    setIn($('.bubble span', b), line);
    const bubble = $('.bubble', b);
    if (bubble.classList.contains('has') !== !!line) bubble.classList.toggle('has', !!line);
  }
  rove(app);
  const c = Floor.tally(layout);
  const parts = [
    ['working', c.working, 'working'],
    ['starting', c.starting, 'starting'],
    ['quiet', c.quiet, 'quiet'],
    ['ended', c.ended + c.failed, 'ended'],
    ['idle', c.idle, 'not running'],
  ].filter(([key, n]) => n || key === 'working' || key === 'idle');
  const counts = parts
    .map(
      ([key, n, text]) =>
        '<span class="fc ' + key + (n ? '' : ' zero') + '"><i></i><b>' + n + '</b> ' + text + '</span>'
    )
    .join('');
  const box = $('.floorCounts', app);
  if (box.innerHTML !== counts) box.innerHTML = counts;
  $$('[data-filter]', app).forEach((b) =>
    setAttr(b, 'aria-pressed', String(b.dataset.filter === floorFilter))
  );
  const startAll = $('.floorStartAll', app),
    both = mac && agents.every((k) => running(proj(), k));
  const want = mac ? (both ? 'Open terminals' : 'Start agents') : 'Get the Mac app';
  if (startAll.textContent !== want) buttonLabel(startAll, mac ? (both ? 'split' : 'play') : 'laptop', want);
  // A phone's hint is one short line under the front row.
  const brief = small();
  setIn(
    $('.floorHint', app),
    floorPick
      ? ''
      : mac
        ? floorLayout.rows.some((r) => r.desks.some((d) => d.state !== 'idle'))
          ? brief
            ? 'Tap a desk for its output · swipe to walk'
            : 'Select a desk to see its output and give it instructions. Scroll to walk the floor.'
          : brief
            ? 'No agents running · tap a desk to start one'
            : 'No agents are running. Pick a desk to start one, or choose Start agents.'
        : brief
          ? 'Sample agents · nothing runs in the browser'
          : 'Sample agents show how the floor works. Nothing runs in the browser.'
  );
  $('.floorReset', app).hidden = !floorPick && !floorCam.x && !floorCam.y;
  const next = $('.floorNext', app),
    waiting = floorQueue.filter((v) => v.key !== floorPick).length;
  next.hidden = !waiting;
  const nextText = 'Needs you · ' + waiting;
  if (waiting && next.getAttribute('aria-label') !== nextText) {
    next.setAttribute('aria-label', nextText);
    next.innerHTML = ico('bolt') + '<span>Needs you</span><b class="floorNeedN">' + waiting + '</b>';
  }
  setAttr(next, 'title', 'Jump to the next desk with unread output (N or ⌥5)');
  // The tick's size check uses the ResizeObserver's copy; a resize refits from there.
  fitRoom(app, true);
  if (turned) {
    const far = layout.rows.length ? layout.rows[0].y - layout.rows.at(-1).y : 0;
    floorCam = floorPick
      ? Floor.focus(layout, floorPick)
      : { x: clamp(floorCam.x, -layout.width / 2, layout.width / 2), y: clamp(floorCam.y, 0, far) };
    if (floorPick) {
      placeCamera(app);
      const y = frameDesk(app, floorPick);
      if (y !== null) floorCam.y = y;
    }
  }
  placeCamera(app);
  drawInspector(app);
  floorMotion();
}
function setIn(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}
function setAttr(el, name, value) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}
// The floor's looping motion (typing arms, nods, scrolling screens, beacons) runs only while
// someone can see it: Jarv focused and in front, Mateo here (any input in the last five
// minutes), and the floor not minimized, under a zoomed window, or behind the wallpaper view.
// Paused loops hold their pose, so the room looks the same, only still.
function floorMotion() {
  const p = proj(),
    pane = p && getPane(p, 'floor'),
    app = pane && $('.floorApp', pane);
  if (!app) return;
  const seen =
    !document.hidden &&
    document.hasFocus() &&
    S.area === 'station' &&
    !document.body.classList.contains('art-only') &&
    p.visible.includes('floor') &&
    !p.min.includes('floor') &&
    (!p.zoom || p.zoom === 'floor') &&
    // Coming back to Jarv counts as being here, not only a key or the pointer.
    (typeof mateoHere !== 'function' || mateoHere() || Date.now() - floorFocusAt < 300000);
  if (app.classList.contains('resting') === seen) app.classList.toggle('resting', !seen);
}
let floorFocusAt = 0;
addEventListener('focus', () => {
  floorFocusAt = Date.now();
  floorMotion();
});
addEventListener('blur', () => floorMotion());
document.addEventListener('visibilitychange', () => floorMotion());
// Name tags and signs keep a readable size on screen (about 0.86 of their full size) however
// small the room gets. Tags stop growing at the desk pitch, so neighbors never touch.
const floorBoost = (scale) => clamp(0.86 / scale, 1, 1.6);
// Measure what matters on the floor (rugs, signs and name tags, plus the lower part of the
// window) once per size and shape, and scale it to fill the view above the boss's desk. The
// front row's tags end at 86% of the height, clear of the boss and the hint. A wide floor
// is centered on what is on it, not on the bare boards around it. Walking with the scroll
// wheel reaches any clipped rows.
function fitRoom(app, cached = false) {
  const view = $('.floorView', app),
    room = $('.room', app),
    plane = $('.plane', app);
  if (!floorLayout) return;
  // A tick checks against the size the ResizeObserver saw, with no layout read; only a new
  // floor shape measures. Picking a desk resizes the view, so that path reads it fresh.
  const seen = cached && floorSizes.get(view);
  if (seen && (!seen[0] || app.dataset.fit === plane.dataset.shape + '@' + seen[0] + 'x' + seen[1])) return;
  const w = view.clientWidth,
    h = view.clientHeight,
    key = plane.dataset.shape + '@' + w + 'x' + h;
  floorSizes.set(view, [w, h]);
  if (!w || app.dataset.fit === key) return;
  app.dataset.fit = key;
  const before = plane.style.transform;
  plane.style.transition = room.style.transition = 'none';
  plane.style.transform = 'rotateX(' + floorTilt + 'deg)';
  const v = view.getBoundingClientRect(),
    wall = $('.wall', plane),
    // Rugs and signs bound the floor's width; the front row's tags bound its bottom. A tag
    // grows from its bottom edge, so its size never moves that edge.
    front = Math.max(...floorLayout.rows.map((r) => r.y)),
    near = floorNear(),
    rugs = $$('.rug', plane).filter((e) => !near || parseFloat(e.style.top) + 196 >= near),
    tags = $$('.desk', plane)
      .filter((b) => parseFloat(b.style.top) === front)
      .map((b) => $('.plate', b)),
    signs = $$('.signCard', plane)
      .filter((card) => !near || parseFloat(card.closest('.sign').style.top) + 24 >= near)
      .map((card) => {
        // A sign card grows from its post to at most its aisle (--room). Its width at any tag
        // size follows from its natural width, so the fit never has to restyle the floor.
        const name = $('b', card);
        return {
          card,
          natural: card.offsetWidth - name.clientWidth + name.scrollWidth,
          room: parseFloat(card.closest('.sign').style.getPropertyValue('--room')) || 190,
        };
      }),
    now = Math.min(Number(app.style.getPropertyValue('--boost')) || 1, 1.5),
    line = v.top + h * 0.86;
  // Start from the last fit: on a resize it is already close.
  let scale = Number(app.dataset.scale) || 0.6,
    bottom = parseFloat(room.style.bottom) || Math.round(h * 0.11),
    shift = 0;
  // Perspective makes the fit nonlinear in the scale: refine it.
  for (let i = 0; i < 4; i++) {
    room.style.bottom = bottom + 'px';
    room.style.transform = 'scale(' + scale + ')';
    const grow = Math.min(floorBoost(scale), 1.5),
      rects = [...rugs, ...tags].map((e) => e.getBoundingClientRect());
    for (const { card, natural, room: most } of signs) {
      const r = card.getBoundingClientRect(),
        mid = (r.left + r.right) / 2,
        half = ((r.width / (card.offsetWidth * now)) * Math.min(natural * grow, most)) / 2;
      rects.push({ left: mid - half, right: mid + half, bottom: r.bottom });
    }
    const box = {
        left: Math.min(...rects.map((r) => r.left)),
        right: Math.max(...rects.map((r) => r.right)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
      },
      glass = wall.getBoundingClientRect(),
      // The horizon, the sun and the bridge deck sit in the window's lower part. A phone frames
      // its two front pods instead; the rows behind them are a swipe away.
      top = near
        ? Math.min(...rects.slice(0, rugs.length).map((r) => r.top))
        : rects.length
          ? glass.bottom - glass.height * 0.62
          : Math.min(glass.top, plane.getBoundingClientRect().top);
    if (!rects.length) box.bottom = plane.getBoundingClientRect().bottom;
    shift = rects.length ? ((box.left + box.right) / 2 - (v.left + w / 2)) / scale : 0;
    bottom = Math.round(bottom + box.bottom - line);
    scale = clamp(
      scale *
        Math.min(
          (w * (rects.length ? 0.965 : 0.96)) / Math.max(1, box.right - box.left),
          (line - v.top - h * 0.015) / Math.max(1, box.bottom - top)
        ),
      0.3,
      Floor.roomMax(w, h)
    );
  }
  // The signs tip the fit to one side. The tall plant on the other side steps in by twice that,
  // so both stand the same distance from the frame's edges and neither is cut alone.
  plane.style.setProperty('--plant-l', Math.max(0, 2 * shift).toFixed(1) + 'px');
  plane.style.setProperty('--plant-r', Math.min(0, 2 * shift).toFixed(1) + 'px');
  // The boss figure and the mug beside him must not cover a front-row tag. Nudge the floor right,
  // or up when there is no room to the right.
  // Measure him at rest: after a desk is closed he may still be sliding back into frame.
  // While a desk is open he is out of frame and covers nothing.
  const resting = !app.classList.contains('inspecting'),
    slide = getComputedStyle($('.boss', app)).transform,
    dy = resting && slide && slide !== 'none' ? new DOMMatrixReadOnly(slide).m42 : 0;
  const parts = (resting ? [...$$('.bossMe i', app), ...$$('.bossDesk .mug', app)] : [])
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width && r.height)
    .map((r) => ({ left: r.left, right: r.right, top: r.top - dy, bottom: r.bottom - dy }));
  // A nudge can change which tag is nearest, so check again after each move.
  for (let pass = 0; pass < 3 && parts.length && tags.length; pass++) {
    room.style.bottom = bottom + 'px';
    room.style.transform = 'translate(' + (-shift * scale).toFixed(1) + 'px,0) scale(' + scale + ')';
    // Measure the tags at the size they will have at this scale.
    tagSize(app, scale);
    const hits = [];
    for (const t of tags.map((e) => e.getBoundingClientRect()))
      for (const m of parts)
        if (t.left < m.right && t.right > m.left && t.bottom > m.top && t.top < m.bottom) hits.push([t, m]);
    if (!hits.length) break;
    const over = Math.max(...hits.map(([t, m]) => m.right - t.left)) + 6,
      right = Math.max(...[...rugs, ...tags].map((e) => e.getBoundingClientRect().right));
    if (right + over <= v.right - 4) shift -= over / scale;
    else bottom += Math.round(Math.max(...hits.map(([t, m]) => t.bottom - m.top)) + 6);
  }
  room.style.bottom = bottom + 'px';
  app.dataset.scale = scale.toFixed(3);
  app.dataset.shift = shift.toFixed(1);
  plane.style.transform = before;
  zoomRoom(app);
  void plane.offsetWidth;
  plane.style.transition = room.style.transition = '';
}
// On a phone (the narrow layout, one pod per line) the fit frames the two front pods and
// leaves the rows behind them to a swipe. The y of the farthest pod it frames, or 0 elsewhere.
function floorNear() {
  if (!small() || !floorLayout) return 0;
  const ys = [...new Set(floorLayout.rows.map((r) => r.y))].sort((a, b) => b - a);
  return ys.length > 2 ? ys[1] : 0;
}
// A selected desk comes closer: its pod fills most of the view's width at any window
// size. The fitted scale stays the same, and the room drops into the space the boss's
// desk leaves when it slides out of frame.
function zoomRoom(app) {
  const room = $('.room', app),
    fit = Number(app.dataset.scale || 1),
    row = floorPick && floorLayout?.rows.find((r) => r.desks.some((d) => d.key === floorPick));
  let scale = fit,
    drop = 0,
    dx = -(Number(app.dataset.shift) || 0) * fit;
  if (row) {
    // Wide pods are framed as three desks around the chosen one.
    const xs = row.desks.map((d) => d.x),
      pod = Math.min(Math.max(...xs) - Math.min(...xs), 400) + 224,
      view = $('.floorView', app),
      [w, h] = floorSizes.get(view) || [view.clientWidth, view.clientHeight];
    // Never zoom in past what frames the chosen pod, even on a sparse floor. The limits grow
    // with the view, as the fit's do, so a big display gets the same close-up as a laptop.
    scale = Floor.closeUp(fit, pod, w, h) || fit;
    drop = Math.round(Math.max(0, parseFloat(room.style.bottom) || 0) * 0.75);
    // The camera centers the chosen desk itself.
    dx = 0;
  }
  room.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + drop + 'px) scale(' + scale.toFixed(3) + ')';
  // frameDesk reads the camera from here rather than parsing the transform string.
  app.dataset.zoom = scale.toFixed(3);
  app.dataset.drop = String(drop);
  tagSize(app, scale);
}
// Tags and signs grow as the room shrinks. Crowded tags drop the agent icon for a colored
// edge, so the name keeps its size.
function tagSize(app, scale) {
  const boost = floorBoost(scale);
  app.style.setProperty('--boost', boost.toFixed(3));
  app.classList.toggle('packed', 136 * boost > Number($('.plane', app).dataset.pitch || 200) - 14);
}
function placeCamera(app) {
  const plane = $('.plane', app);
  plane.style.transform =
    'rotateX(' + floorTilt + 'deg) translate3d(' + floorCam.x + 'px,' + floorCam.y + 'px,0)';
  zoomRoom(app);
  $('.floorReset', app).hidden = !floorPick && !floorCam.x && !floorCam.y;
}
function floorSelect(key, toBox = true) {
  stopCaptureFor();
  const pane = getPane(proj(), 'floor'),
    app = pane && $('.floorApp', pane),
    from = app && [$('.room', app).style.transform, $('.plane', app).style.transform];
  floorPick = key;
  floorCam = key && floorLayout ? Floor.focus(floorLayout, key) : { x: 0, y: 0 };
  syncFloor();
  // The inspector has opened or closed, so the view has its final size. Fit the room to
  // it, set the camera's depth so the chosen desk sits at the same height at any window
  // size, then glide there from where the camera was.
  if (app && floorLayout) {
    fitRoom(app);
    const y = key ? frameDesk(app, key) : null;
    if (y !== null) floorCam.y = y;
    placeCamera(app);
    floorGlide(app, from);
  }
  if (!key) return;
  // CodeRabbit has no instruction box. Keep focus inside the floor so keys still work.
  const box = toBox && $('.inspector textarea', pane);
  (box || $('.desk[data-key="' + key + '"]', pane))?.focus({ preventScroll: true });
}
// Measuring the fit switches transitions off, so restart the move from the old camera.
function floorGlide(app, [room0, plane0]) {
  const room = $('.room', app),
    plane = $('.plane', app),
    room1 = room.style.transform,
    plane1 = plane.style.transform;
  if (!room0 || (room0 === room1 && plane0 === plane1)) return;
  room.style.transition = plane.style.transition = 'none';
  room.style.transform = room0;
  plane.style.transform = plane0;
  void plane.offsetWidth;
  room.style.transition = plane.style.transition = '';
  room.style.transform = room1;
  plane.style.transform = plane1;
}
// Camera depth that puts the chosen desk's name tag about two thirds of the way down the
// view, with its monitor and bubble above and the row in front peeking in below. Inverts the
// floor's projection: rotateX(tilt), the room's scale and drop, then the view's perspective.
function frameDesk(app, key) {
  const d = floorLayout.rows.flatMap((r) => r.desks).find((v) => v.key === key),
    view = $('.floorView', app),
    room = $('.room', app),
    dist = parseFloat(getComputedStyle(view).perspective);
  if (!d || !app.dataset.zoom || !view.clientHeight || !dist) return null;
  const drop = Number(app.dataset.drop) || 0,
    scale = Number(app.dataset.zoom),
    tilt = (floorTilt * Math.PI) / 180,
    h = view.clientHeight,
    boost = Number(app.style.getPropertyValue('--boost')) || 1;
  // The tag stands 34px in front of the desk; its middle is about 26px up. With no row
  // in front there is only bare floor below, so a front-row desk sits near the bottom
  // edge and the row behind it fills the view above.
  const inFront = floorLayout.rows.some((r) => r.y > d.y),
    target = h * (inFront ? 0.66 : 0.85),
    start = h - (parseFloat(room.style.bottom) || 0) + drop - scale * 26 * boost;
  const depth = (dist * (target - start)) / (scale * Math.cos(tilt) * dist + target * Math.sin(tilt));
  return Math.round(depth - (d.y + 34 - floorLayout.depth));
}
function stopCaptureFor() {
  if (commandCapture?.field) stopCapture();
}
function floorOpen(key) {
  const { p, k } = floorDesk(key);
  if (!p) return;
  switchWorkspace(p.id);
  reveal(k);
}

// Short panels move Press Return up beside Paste so both steps stay in view. Checked when
// the floor resizes and when a desk opens, not on every tick.
function compactInspector(app) {
  const box = $('.inspector', app);
  if (box) box.classList.toggle('compact', box.clientHeight < 560);
}
function drawInspector(app) {
  const box = $('.inspector', app);
  const { p, k } = floorPick ? floorDesk(floorPick) : {};
  app.classList.toggle('inspecting', !!p);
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
    compactInspector(app);
    box.dataset.follow = '1';
    box.dataset.opened = String(Date.now());
    // Any scroll counts, including the scrollbar and drag-selecting: at the end, follow
    // new output; anywhere else, stay put so the person can read. The floor's own scroll to
    // the end arrives a frame late, when newer output may already sit below it; that one
    // says nothing about where the person is reading.
    const tail = $('.inspTail', box);
    tail.addEventListener(
      'scroll',
      () => {
        if (tail.scrollTop + tail.clientHeight >= tail.scrollHeight - 4) box.dataset.follow = '1';
        else if (tail.scrollTop !== tail.followTop) box.dataset.follow = '0';
      },
      { passive: true }
    );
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
  const state = $('.inspState', box),
    need = floorNeeds.get(floorPick);
  state.className = 'inspState ' + d.state + (d.check ? ' check' : '') + (need ? ' need' : '');
  const waiting = !!(s?.live && s.pasted);
  $('.returnRow', box)?.classList.toggle('pending', waiting);
  $('.pressReturn', box)?.setAttribute('aria-describedby', waiting ? 'returnWait' : 'returnIdle');

  setIn(
    $('.inspLabel', box),
    (mac ? '' : 'Sample · ') + (need && need.need === 'pasted' ? need.label : d.label)
  );
  setIn($('.inspMode', box), d.mode || (mac ? 'Not started' : 'Simulated'));
  setIn($('.inspTime', box), d.runtime || '—');
  setIn($('.inspFolder', box), mac ? (folders[p.id] ? titleSlug(p) : 'Not chosen') : 'Preview');
  const goal = $('.inspGoal', box);
  goal.hidden = !s?.prompt;
  if (s?.prompt) setIn($('pre', goal), s.prompt);
  const tail = $('.inspTail', box);
  const text = floorTail(p, k) || (mac ? 'No output yet.' : '');
  const changed = tail.textContent !== text,
    opening = Date.now() - Number(box.dataset.opened) < 1500;
  if (changed) tail.textContent = text;
  // Follow the newest line unless the person scrolled up to read. The body reflows
  // while the panel opens, so the first second and a half keeps following too.
  if (box.dataset.follow !== '0' && (changed || opening)) followTail(box);
  const live = mac ? (s?.live ? 'live' : s ? 'ended' : 'none') : 'sim';
  if (box.dataset.live !== live) {
    box.dataset.live = live;
    drawActions(box, p, k, live);
  }
}
// Scrolls the output to its newest line in the next frame, before it paints. Measuring right
// after the tick writes the output forced a layout in the middle of the tick; in the frame it is
// the layout the frame does anyway. One scroll per frame, however many ticks asked for it.
function followTail(box) {
  if (box.followFrame) return;
  box.followFrame = requestAnimationFrame(() => {
    box.followFrame = 0;
    const tail = $('.inspTail', box),
      outer = $('.inspScroll', box);
    // The person may have scrolled up, or closed the desk, since the tick.
    if (!tail || !outer || !box.isConnected || box.dataset.follow === '0') return;
    tail.scrollTop = tail.scrollHeight;
    tail.followTop = tail.scrollTop;
    // On a short window the body scrolls too. While the panel opens, reveal the end of the
    // output and no more; after that the body stays where the person leaves it.
    if (Date.now() - Number(box.dataset.opened) < 1500) {
      const gap = tail.getBoundingClientRect().bottom - outer.getBoundingClientRect().bottom;
      if (gap > 0) outer.scrollTop += gap;
    }
  });
}
function inspectorMarkup(p, k) {
  const rabbit = k === 'coderabbit',
    shell = !agents.includes(k) && !rabbit;
  return (
    '<header class="inspHead"><span class="inspAvatar k-' +
    k +
    '">' +
    ico(k) +
    '</span><div class="inspName"><b>' +
    names[k] +
    '</b><small class="hue' +
    p.hue +
    '"><i></i><span class="trunc">' +
    esc(p.name) +
    '</span></small></div>' +
    iconbtn('close', 'Close agent details', 'inspClose') +
    '</header>' +
    // State and facts stay in view while the output below scrolls.
    '<div class="inspStatus"><div class="inspState"><i></i><span class="inspLabel"></span></div>' +
    '<dl class="inspFacts"><div><dt>Mode</dt><dd class="inspMode"></dd></div>' +
    '<div><dt>Running for</dt><dd class="inspTime"></dd></div>' +
    '<div><dt>Folder</dt><dd class="inspFolder trunc"></dd></div></dl></div>' +
    '<div class="inspScroll">' +
    '<div class="inspGoal" hidden><h3>Launch prompt</h3><pre class="lines"></pre></div>' +
    '<h3 class="inspTitle">' +
    (mac ? 'Recent output' : 'Sample output') +
    '<span class="inspTools">' +
    (agents.includes(k) || mac ? iconbtn('swap', 'Hand off to the partner agent', 'handTail') : '') +
    iconbtn('copy', 'Copy recent output', 'copyTail') +
    '</span>' +
    '</h3><pre class="inspTail lines"></pre>' +
    (rabbit
      ? '<p class="inspNote">' +
        ico('info') +
        '<span>CodeRabbit reviews uncommitted changes once and exits. ' +
        'Start it again after new edits.</span></p></div>'
      : '</div><div class="instruct"><label class="field"><span>' +
        (shell ? 'Command for ' : 'Instruction for ') +
        names[k] +
        '</span><textarea class="edit" rows="3" maxlength="24000" spellcheck="false" placeholder="' +
        (shell ? 'A command to paste into ' + names[k] + '…' : 'Tell ' + names[k] + ' what to do next…') +
        '"></textarea></label>' +
        '<div class="instructBar">' +
        iconbtn('dictation', 'Dictate an instruction', 'floorMic') +
        (agents.includes(k) ? iconbtn('bookmark', 'Use or save a prompt', 'floorSaved') : '') +
        '<span class="stretch"></span><button type="button" class="primary floorGo"></button></div>' +
        '<p class="subtext instructHelp"></p>' +
        // Step two has its own row, apart from Paste, and answers only to a click.
        '<div class="returnRow" hidden><span class="returnText">' +
        '<b class="returnIdle">Nothing runs yet</b><b class="returnWait">Waiting for Return</b>' +
        '<small class="returnIdle" id="returnIdle">Paste only fills the input.</small>' +
        '<small class="returnWait" id="returnWait">Check the pasted text first.</small>' +
        '</span><button type="button" class="secondary pressReturn" aria-describedby="returnIdle">' +
        '<span aria-hidden="true">⏎</span> Press Return</button></div></div>') +
    '<footer class="inspFoot"><button type="button" class="mutelink openTerm">' +
    ico('shell') +
    'Open terminal</button><span class="stretch"></span><button type="button" class="mutelink startStop"></button></footer>'
  );
}
function bindInspector(box, p, k) {
  const key = floorKey(p, k),
    area = $('textarea', box);
  on('.inspClose', () => floorSelect(''), box);
  on('.copyTail', () => copy(floorTail(p, k, 60) || ' '), box);
  on('.handTail', () => floorHandoff(p, k), box);
  on('.openTerm', () => floorOpen(key), box);
  if (!area) return;
  area.value = floorDrafts.get(key) || '';
  area.oninput = () => {
    if (area.value) floorDrafts.set(key, area.value);
    else floorDrafts.delete(key);
  };
  area.onkeydown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
      e.preventDefault();
      $('.floorGo', box).click();
    }
  };
  on('.floorMic', () => captureToggle('station', area), box);
  on('.floorSaved', (btn) => savedMenu(btn, p, k, area), box);
  // Press Return sends one Return per deliberate press. A key press acts on release and never
  // repeats, a modified Return (⌘, Ctrl, ⌥) does nothing here, and afterwards focus goes back to
  // the instruction box, so a stray Space or Return types into the draft instead of sending again.
  const ret = $('.pressReturn', box);
  let armed = false;
  ret.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) armed = !e.metaKey && !e.ctrlKey && !e.altKey && !imeEnter(e);
  });
  ret.addEventListener('keyup', (e) => {
    if (e.key !== 'Enter' || !armed) return;
    armed = false;
    ret.click();
  });
  ret.addEventListener('blur', () => (armed = false));
  on(
    '.pressReturn',
    () => {
      area.focus({ preventScroll: true });
      return floorReturn(p, k);
    },
    box
  );
  // Paste acts on release, like the other buttons that stage something, so a Return held from a
  // dialog that hands focus back here can't press it again.
  onRelease($('.floorGo', box));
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
    ret.closest('.returnRow').hidden = live !== 'live';
    help.textContent =
      live === 'sim'
        ? 'This is a simulation. Agents run in the Mac app. Save your instruction to use it there.'
        : live === 'live'
          ? // The Return row below says what Paste does and what it does not.
            ''
          : shell
            ? 'Start a login shell in this workspace folder, then paste commands.'
            : 'Review the folder and role before starting. You can run this instruction at launch.';
  }
  end.hidden = live === 'sim' || (live === 'none' && !!go);
  // With no instruction box (CodeRabbit), starting again is the panel's main action.
  end.classList.toggle('main', !go && live !== 'live');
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
  const fill = (t) => () => {
    area.value = t;
    area.oninput();
    area.focus();
  };
  // Recent pastes from any workspace. Picking one only fills the box.
  const recent = (S.recent || []).slice(0, 5);
  menu(btn, [
    ...(recent.length
      ? ['Recent', ...recent.map((t) => [t.split('\n')[0].slice(0, 72), fill(t), 'timer']), null]
      : []),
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
// Recent output becomes a draft on the partner's desk. Nothing is pasted until the person
// reads it, edits out secrets, and chooses Paste there.
function floorHandoff(p, k) {
  const editor = agents.find((key) => running(p, key) && session(p, key).writer);
  const dest = handoffTarget(k, editor);
  floorAsk(p, dest, handoffDraft(floorTail(p, k, 60), names[k], !mac));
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
      '<p>Finish sign-in and any trust dialogs in ' +
        esc(names[k]) +
        ' first. Pasting requires the CLI to enable bracketed paste. You can also copy the text and paste it yourself.</p>',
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
  pasteNow(p, k, text);
  area.value = '';
  area.oninput();
  toast('Pasted into ' + names[k] + ' in ' + p.name + '. Nothing runs until you press Return.', 5200);
}
async function floorReturn(p, k) {
  const s = session(p, k);
  if (!s?.live) throw Error('This terminal has ended.');
  // A double click is one press: a second Return within 0.7 s of the last is dropped.
  if (Date.now() - (s.returned || 0) < 700) return;
  s.returned = Date.now();
  const pasted = s.pasted;
  await api('input', { id: s.id, text: '\r' });
  // A paste made while Return was on its way still waits for its own Return.
  if (s.pasted === pasted) s.pasted = 0;
  s.seen = Date.now();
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
  return launchDialog(p, [k], agents.includes(k) ? text : '');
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

// Attention: desks with output Mateo has not looked at. Runs every tick from
// updateActivity, whether or not the floor is open. It only reads and announces.
let floorQueue = [],
  floorNeeds = new Map(),
  // The last announcement per desk. A desk is announced again only after Mateo looks.
  floorAnnounced = new Map();
function watching(s) {
  if (document.hidden || !document.hasFocus() || S.area !== 'station') return false;
  // Wallpaper view hides every window.
  if (document.body.classList.contains('art-only')) return false;
  // An open floor covers the windows behind it, even with Notes or another tool in front of it.
  // In front, it shows one desk in its inspector; windows stacked above it stay in view.
  const here = proj(),
    floorOpen = here.visible.includes('floor') && !here.min.includes('floor');
  if (floorOpen && front(here) === 'floor') return floorPick === s.p.id + ':' + s.k;
  if (floorOpen && s.p === here && here.visible.indexOf(s.k) < here.visible.indexOf('floor')) return false;
  const p = s.p;
  if (p !== proj()) return false;
  const pane = getPane(p, s.k);
  if (!pane || pane.hidden || !p.visible.includes(s.k) || p.min.includes(s.k)) return false;
  // A zoomed window covers the others; otherwise every open window is on screen.
  return !p.zoom || p.zoom === s.k;
}
function attentionTick() {
  if (!mac) return;
  const now = Date.now();
  for (const s of sessionMap.values()) if (watching(s)) s.seen = now;
  floorQueue = Floor.queue(
    [...sessionMap.values()].map((s) => [s.p.id + ':' + s.k, floorLookup(s.p.id, s.k)]),
    now
  );
  floorNeeds = new Map(floorQueue.map((v) => [v.key, v]));
  // Exits already have their own toast. Announce new output and forgotten pastes once per
  // unseen stretch, only while Mateo is here (the welcome note covers his time away), and
  // wait rather than cover a toast that appeared in the last 3 seconds.
  const fresh = floorQueue.filter(
    (v) => (v.need === 'unread' || v.need === 'pasted') && floorAnnounced.get(v.key) !== floorTag(v)
  );
  // While an absence is being settled (awayFrom, welcomeDue), the welcome note speaks first.
  if (!fresh.length || awayFrom || welcomeDue || !mateoHere(now) || now - toastAt < 3000) return;
  // One toast for the batch: the first desk and how many more joined it.
  for (const v of fresh) floorAnnounced.set(v.key, floorTag(v));
  const { p, k } = floorDesk(fresh[0].key);
  const what =
    fresh[0].need === 'pasted' ? 'has pasted text with no Return yet' : 'went quiet with new output';
  const more = fresh.length - 1;
  if (p)
    toast(
      names[k] +
        ' in ' +
        p.name +
        ' ' +
        what +
        (more ? ', and ' + more + ' more need' + (more === 1 ? 's' : '') + ' you' : '') +
        '. Press ⌥5 to jump there.',
      6000
    );
}
// A desk is announced again only after Mateo has looked at it.
const floorTag = (v) => v.need + '@' + (sessionMap.get(v.key)?.seen || 0);
// The welcome note already told him about everything in the queue.
function floorMarkAnnounced() {
  for (const v of floorQueue) floorAnnounced.set(v.key, floorTag(v));
}
// Opens the floor on the most urgent desk. Repeating cycles through the queue.
function floorNext() {
  if (S.area !== 'station') goArea('station');
  const keys = floorQueue.map((v) => v.key);
  if (!keys.length) {
    const live = [...sessionMap.values()].filter((s) => s.live).length;
    return toast(live ? 'No desk needs you. ' + live + ' sessions running.' : 'No sessions are running.');
  }
  // Looking at a desk marks it seen, so it leaves the queue; this still cycles if it has not yet.
  const key = keys[(keys.indexOf(floorPick) + 1) % keys.length];
  const { p } = floorDesk(key);
  if (!p) return;
  // Always: reveal also leaves wallpaper view and closes the sidebar drawer.
  reveal('floor', false);
  floorFilter = 'all';
  floorSelect(key);
}
