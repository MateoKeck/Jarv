'use strict';
const windows = new Map(),
  sessionMap = new Map(),
  // The agent zoomed before the floor opened, restored when the floor closes.
  floorZoom = new Map();
const paneKey = (p, k) => p.id + ':' + k;
const getPane = (p, k) => windows.get(paneKey(p, k));
const session = (p, k) => sessionMap.get(paneKey(p, k));
const running = (p, k) => session(p, k)?.live === true;
const projectBusy = (p) => terminals.some((k) => running(p, k));
const front = (p) => p.visible[p.visible.length - 1];
const isTool = (k) => !terminals.includes(k);
const titleSlug = (p) => folders[p.id]?.split('/').pop() || p.name.toLowerCase().replace(/\s+/g, '-');
const presented = kinds.filter((k) => mac || k !== 'aux');

function uniqueName(v, except) {
  const lower = (v) => v.trim().toLowerCase();
  const names = S.projects.filter((p) => p.id !== except).map((p) => lower(p.name));
  let name = v,
    i = 1;
  while (names.includes(lower(name))) name = v.slice(0, 49) + ' ' + ++i;
  return name;
}
function projectDialog(existing) {
  if (!existing && S.projects.length >= 100) throw Error('The maximum is 100 workspaces.');
  let hue = existing?.hue ?? S.projects.length % 8;
  const body = sheet(
    existing ? 'Edit workspace' : 'New workspace',
    field(
      'Workspace name',
      'wsName',
      existing?.name || '',
      'maxlength="54" autofocus placeholder="Name your project"'
    ) +
      '<div class="swatches">' +
      palettes
        .map(
          (v, i) =>
            '<button title="' +
            v +
            '" aria-label="' +
            v +
            '" class="' +
            (i === hue ? 'chosen' : '') +
            '">' +
            chip(i) +
            '</button>'
        )
        .join('') +
      '</div>' +
      (!(existing || !mac)
        ? '<p class="subtext">Choose the project folder when you start your first terminal.</p>'
        : ''),
    [
      cancel,
      [
        existing ? 'Save' : 'Create',
        () => {
          const name = $('#wsName').value.trim();
          if (!name) throw Error('Choose a workspace name.');
          if (uniqueName(name, existing?.id) !== name)
            throw Error('There is already a workspace with that name.');
          const next = existing || newProject(name, hue);
          Object.assign(next, { name, hue });
          if (!existing) S.projects.push(next);
          hideSheet();
          switchWorkspace(next.id);
        },
        'primary',
      ],
    ]
  );
  const choices = $$('.swatches button', body);
  choices.forEach(
    (btn, i) =>
      (btn.onclick = () => {
        hue = i;
        choices.forEach((b) => b.classList.toggle('chosen', b === btn));
      })
  );
  enterSubmit($('#wsName'));
}
async function chooseFolder(p) {
  if (!mac) {
    macGuide();
    return false;
  }
  if (projectBusy(p)) throw Error('Stop all sessions in this workspace before changing its folder.');
  const path = await api('folder', { project: p.id });
  if (!path) return false;
  folders[p.id] = path;
  terminals.forEach((k) => {
    if (session(p, k)) disposeSession(p, k);
    if (getPane(p, k)) fillPane(p, k);
  });
  chrome();
  return true;
}
function details(p, button) {
  menu(button, [
    folders[p.id] ? p.name + ' · ' + folders[p.id] : p.name,
    ['Edit workspace…', () => projectDialog(p), 'pencil'],
    [folders[p.id] ? 'Change folder…' : 'Choose folder…', () => chooseFolder(p), 'folder'],
    ...(mac && folders[p.id] ? [['Show in Finder', () => api('finder', { project: p.id }), 'folder']] : []),
    [
      'Workspace notes',
      () => {
        switchWorkspace(p.id);
        reveal('notes');
      },
      'notes',
    ],
    null,
    ['Remove workspace…', () => removeProject(p), 'trash', '', 'danger'],
  ]);
}
let removingWorkspace = false;
function removeProject(p) {
  if (S.projects.length === 1) throw Error('Add another workspace before removing this one.');
  if (projectBusy(p)) throw Error('Stop running sessions in this workspace first.');
  ask(
    'Remove ' + p.name + '?',
    'This removes its Jarv tasks, prompts, and notes from this device. Files in your project folder stay where they are.',
    'Remove',
    async () => {
      if (removingWorkspace || !S.projects.includes(p) || S.projects.length < 2)
        throw Error('Workspace list changed. Keep at least one workspace open.');
      if (projectBusy(p)) throw Error('Stop running sessions first.');
      removingWorkspace = true;
      try {
        if (mac) await api('forget', { project: p.id });
        delete folders[p.id];
        delete watched[p.id];
        pullStates.delete(p.id);
        for (const k of kinds) {
          disposeSession(p, k);
          getPane(p, k)?.remove();
          windows.delete(paneKey(p, k));
        }
        S.projects = S.projects.filter((x) => x !== p);
        switchWorkspace(S.current === p.id ? S.projects[0].id : S.current);
        if (alertsOn) attempt(syncAlerts);
      } finally {
        removingWorkspace = false;
      }
    },
    true
  );
}
function nav() {
  keepFocus($('#side'), drawNav);
}
function drawNav() {
  const list = $('#workspaces'),
    p = proj();
  list.replaceChildren();
  for (const x of S.projects) {
    const row = make(
      'div',
      { class: 'workspace-row ' + (x === p ? 'current' : '') },
      '<button class="pick" aria-current="' +
        (x === p) +
        '" title="' +
        esc(x.name) +
        '">' +
        chip(x.hue) +
        '<span class="trunc">' +
        esc(x.name) +
        '</span>' +
        (x !== p && (projectBusy(x) || Floor.waiting(watch).some((f) => f.key.startsWith(x.id + ':')))
          ? '<span class="dot ' + placeDot(x) + '" role="img" aria-label="' + dotText(placeDot(x)) + '" data-place="' + x.id + '"></span>'
          : '') +
        '</button>' +
        iconbtn('more', 'Options for ' + x.name)
    );
    list.append(row);
    on('.pick', () => switchWorkspace(x.id), row);
    on('.iconbutton', (btn) => details(x, btn), row);
    if (x !== p) continue;
    const nest = make('div', { class: 'nested' });
    const entries = terminals.filter(
      (k) => namedCLIs.includes(k) || running(p, k) || p.visible.includes(k) || p.min.includes(k)
    );
    for (const k of entries) {
      const live = running(p, k),
        visible = p.visible.includes(k);
      const b = make(
        'button',
        {
          class: (live ? 'live ' : '') + (visible ? 'on' : 'faint'),
          title: (visible ? 'Focus ' : 'Show ') + names[k],
        },
        ico(k) +
          '<span>' +
          names[k] +
          '</span>' +
          (session(p, k) && (live || watch[p.id + ':' + k]?.flag)
            ? '<span class="dot ' + dotState(session(p, k)) + '" role="img" aria-label="' + dotText(dotState(session(p, k))) + '" data-dot="' + p.id + ':' + k + '"></span>'
            : '') +
          '<span>' +
          (!visible && !live ? '+' : k === 'claude' ? '⌥1' : k === 'codex' ? '⌥2' : '') +
          '</span>'
      );
      b.onclick = () => reveal(k);
      nest.append(b);
    }
    list.append(nest);
  }
  const toolBox = $('#tools');
  toolBox.replaceChildren();
  const pair = make('button', { class: 'tool-btn' }, ico('swap') + '<span class="label">Pair agents</span>');
  pair.onclick = () => pairAgents(p);
  toolBox.append(pair);
  const counts = {
    floor: Floor.waiting(watch).length,
    tasks: p.tasks.filter((t) => !t.done).length,
    prompts: p.prompts.length,
    activity: [...sessionMap.values()].filter((s) => s.live).length,
  };
  for (const k of ['activity', 'floor', 'pulls', 'shell', 'notes', 'tasks', 'prompts']) {
    const b = make(
      'button',
      { class: 'tool-btn ' + (front(p) === k ? 'on' : '') },
      ico(k) +
        '<span class="label">' +
        names[k] +
        '</span>' +
        (counts[k] ? '<span class="count' + (k === 'floor' ? ' due' : '') + '">' + counts[k] + '</span>' : '')
    );
    if (keyHint[k]) b.title = names[k] + ' ' + keyHint[k];
    b.dataset.focus = 'tool-' + k;
    const unit = { floor: 'to check', activity: 'running', tasks: 'open', prompts: 'saved' }[k];
    if (counts[k] && unit) b.setAttribute('aria-label', names[k] + ', ' + counts[k] + ' ' + unit);
    b.onclick = () => reveal(k);
    toolBox.append(b);
  }
  $('#expand .trunc').textContent = p.name;
}
function titleLabel(p, k) {
  return agents.includes(k)
    ? names[k] + '  —  ' + titleSlug(p)
    : k === 'activity' || k === 'floor'
      ? names[k]
      : p.name + '  —  ' + names[k];
}
function ensurePane(p, k) {
  if (getPane(p, k)) return getPane(p, k);
  const el = make(
    'section',
    {
      class: 'win glass ' + k + (isTool(k) ? ' toolbox' : ''),
      'aria-label': names[k],
      'data-project': p.id,
      'data-kind': k,
    },
    '<div class="titlebar"><div class="traffic">' +
      ['close', 'minus', 'maximize']
        .map(
          (v, i) =>
            '<button type="button" title="' +
            ['Close', 'Minimize', 'Zoom'][i] +
            '" aria-label="' +
            ['Close ', 'Minimize ', 'Zoom '][i] +
            names[k] +
            '">' +
            ico(v) +
            '</button>'
        )
        .join('') +
      '</div><div class="window-title">' +
      ico(k) +
      '<span class="trunc"></span></div>' +
      iconbtn('more', 'More options for ' + names[k]) +
      '</div>' +
      '<div class="winbody"></div><div class="grip" title="Drag to resize" aria-hidden="true">' +
      ico('resize') +
      '</div>'
  );
  const header = $('.titlebar', el);
  el.addEventListener('pointerdown', () => bringForward(p, k), true);
  // Plain classes. A :has() rule here makes every line of output restyle the page.
  el.addEventListener('focusin', (e) => {
    bringForward(p, k);
    el.classList.toggle('hasKeys', e.target.matches('.xterm-helper-textarea'));
  });
  el.addEventListener('focusout', () => el.classList.remove('hasKeys'));
  on('.traffic button:first-child', () => closePane(p, k), el);
  on('.traffic button:nth-child(2)', () => hidePane(p, k, true), el);
  on('.traffic button:last-child', () => zoom(k), el);
  on(
    '.titlebar>.iconbutton',
    (btn) =>
      menu(btn, [
        names[k],
        ...(terminals.includes(k) ? agentMenu(p, k) : []),
        ['Minimize', () => hidePane(p, k, true), 'minus'],
        ['Toggle zoom', () => zoom(k), 'maximize'],
        [
          'Reset position',
          () => {
            floorZoom.delete(p.id);
            delete p.rects[k];
            p.zoom = '';
            chrome(true);
            save();
          },
          'reset',
        ],
        ['Close window', () => closePane(p, k), 'close'],
      ]),
    el
  );
  header.ondblclick = (e) => {
    if (!e.target.closest('button')) zoom(k);
  };
  header.onpointerdown = (e) => dragPane(e, p, k, false);
  $('.grip', el).onpointerdown = (e) => dragPane(e, p, k, true);
  // Tab order follows the sidebar, not the order the windows first opened.
  const later = [...$('#canvasSpace').children].find(
    (w) => w.dataset.project === p.id && kinds.indexOf(w.dataset.kind) > kinds.indexOf(k)
  );
  $('#canvasSpace').insertBefore(el, later || null);
  windows.set(paneKey(p, k), el);
  fillPane(p, k);
  return el;
}
function fillPane(p, k) {
  const element = getPane(p, k);
  if (!element) return;
  const inner = $('.winbody', element);
  // A terminal decides its own focus, so a redraw can never move typing into one.
  if (terminals.includes(k)) return drawPane(p, k, inner);
  keepFocus(inner, () => drawPane(p, k, inner));
}
function drawPane(p, k, inner) {
  if (terminals.includes(k)) {
    renderAgent(p, k, inner);
    return;
  }
  if (k === 'notes') notesView(p, inner);
  if (k === 'tasks') taskView(p, inner);
  if (k === 'prompts') promptView(p, inner);
  if (k === 'activity') sessionView(inner);
  if (k === 'floor') floorView(p, inner);
  if (k === 'pulls') pullView(p, inner);
}
function bringForward(p, k) {
  if (p.id !== S.current || front(p) === k || !p.visible.includes(k)) return;
  p.visible = p.visible.filter((v) => v !== k);
  p.visible.push(k);
  if (p.zoom) p.zoom = k;
  // Avoid replacing focused sidebar buttons when focus originates in a window.
  stack();
  layout();
  save();
}
function hidePane(p, k, min = false) {
  if (p.zoom === k) p.zoom = '';
  p.visible = p.visible.filter((v) => v !== k);
  p.min = p.min.filter((v) => v !== k);
  if (min) p.min.push(k);
  else delete p.rects[k];
  if (k === 'floor') {
    const z = floorZoom.get(p.id);
    floorZoom.delete(p.id);
    if (z && !p.zoom && p.visible.includes(z)) p.zoom = z;
  }
  if (p.id === S.current) chrome();
  settleFocus();
  save();
}
function closePane(p, k) {
  if (running(p, k)) return stopDialog(p, k, true);
  if (session(p, k)) {
    disposeSession(p, k);
    fillPane(p, k);
  }
  hidePane(p, k);
}
const tools = ['notes', 'tasks', 'prompts', 'pulls'];
function reveal(k, focus = true) {
  if (S.area !== 'station') goArea('station');
  hideArt();
  closeDrawer();
  const p = proj();
  p.min = p.min.filter((v) => v !== k);
  p.visible = p.visible.filter((v) => v !== k);
  p.visible.push(k);
  // Tools take turns in one spot, so they never pile up over the agents. One you moved stays.
  if (tools.includes(k)) p.visible = p.visible.filter((v) => v === k || !tools.includes(v) || p.rects[v]);
  // Showing any other window is a layout choice the floor must not undo later.
  if (k !== 'floor') floorZoom.delete(p.id);
  else if (p.zoom && p.zoom !== k) floorZoom.set(p.id, p.zoom);
  if (p.zoom && p.zoom !== k) p.zoom = '';
  chrome();
  if (k === 'pulls') refreshPull(p);
  save();
  if (focus) {
    // 'frame' opens a terminal for reading: the keyboard rests on its window until you click in.
    if (session(p, k) && focus !== 'frame') session(p, k).term.focus();
    else if (k === 'notes') $('.notearea', getPane(p, k)).focus();
    else if (k === 'tasks') $('.add-task input', getPane(p, k)).focus();
    else if (k === 'prompts') $('.toolarea input', getPane(p, k)).focus();
    else if (k === 'shell' && !mac) $('.deskConsole input', getPane(p, k))?.focus();
    else if (k === 'floor') floorFocus();
    else {
      // Never leave the keyboard in a terminal that this window now covers.
      const body = $('.winbody', getPane(p, k));
      body.tabIndex = -1;
      ($('.activity-tile', body) || body).focus({ preventScroll: true });
    }
  } else leaveCovered();
}
// After Jarv pastes into a terminal, the keyboard rests on its window frame, where Return types
// nothing, so the next Return can't run text no one has read. A click in the terminal types there.
function restOn(p, k) {
  const body = $('.winbody', getPane(p, k));
  if (!body) return;
  body.tabIndex = -1;
  body.focus({ preventScroll: true });
}
// Typing must never reach a terminal that another window now covers.
function leaveCovered() {
  const held = document.activeElement?.closest('.win');
  // A window that was just put away can't keep the keyboard either.
  if (!held || held === getPane(proj(), proj().zoom || front(proj())) || !(held.hidden || document.activeElement.matches('.xterm-helper-textarea'))) return;
  document.activeElement.blur();
  settleFocus();
}
function zoom(k) {
  const p = proj();
  k = k || front(p) || 'claude';
  floorZoom.delete(p.id);
  if (!p.visible.includes(k)) reveal(k, false);
  p.zoom = p.zoom === k ? '' : k;
  chrome(true);
  leaveCovered();
  settleFocus();
  save();
}
function arrange(mode) {
  hideArt();
  closeDrawer();
  if (mode === 'zoom') return zoom(front(proj()));
  const p = proj();
  floorZoom.delete(p.id);
  const group =
    mode === 'grid'
      ? terminals.filter((k) => agents.includes(k) || p.visible.includes(k) || running(p, k))
      : agents;
  p.min = [...new Set([...p.min, ...p.visible])].filter((k) => !group.includes(k));
  const pick = group.includes(front(p)) ? front(p) : 'claude';
  p.visible = [...group.filter((k) => k !== pick), pick];
  p.layout = mode;
  p.zoom = '';
  for (const k of group) delete p.rects[k];
  chrome(true);
  settleFocus();
  save();
}
function geo(p, k, w, h, y) {
  if (p.zoom === k) return [0, 0, w, h];
  const gap = clamp(w * 0.019, 14, 31);
  if (p.rects[k]) {
    const [a, b, c, d] = p.rects[k],
      pw = clamp(c * w, Math.min(w, 334), w),
      ph = clamp(d * h, Math.min(h, 244), h);
    return [clamp(a * w, 0, w - pw), clamp(b * h, 0, h - ph), pw, ph];
  }
  if (p.layout === 'grid' && terminals.includes(k)) {
    const list = terminals.filter((k) => p.visible.includes(k));
    const cols = list.length === 5 && w >= 1060 ? 3 : Math.min(list.length, 2),
      rows = Math.ceil(list.length / cols);
    const pos = list.indexOf(k),
      pw = (w - gap * (cols - 1)) / cols,
      ph = (h - gap * (rows - 1)) / rows;
    return [(pos % cols) * (pw + gap), Math.floor(pos / cols) * (ph + gap), pw, ph];
  }
  if (agents.includes(k)) {
    const cascade = p.layout === 'overlap',
      i = k === 'codex' ? 1 : 0;
    // Past a laptop's width, windows keep growing, more slowly than the screen.
    const cap = mac ? 1820 : 1510;
    const span = Math.min(w - (w > 980 ? w * 0.045 : 0), cap + Math.max(0, w - cap) * 0.6);
    const dx = w >= 980 ? Math.min(w * 0.24, 395) : w * 0.16,
      dy = Math.min(h * 0.19, 135);
    if (cascade) {
      const pw = Math.min(span - dx, 820),
        ph = Math.min(h - dy, 540);
      return [(w - pw - dx) / 2 + i * dx, (h - ph - dy) * 0.62 + i * dy, pw, ph];
    }
    // One rule for idle and live pairs, so windows never jump when a session starts.
    const ph = Math.min(h, mac ? Math.max(900, h * 0.85) : Math.max(720, h * 0.72)),
      t = (h - ph) / 2;
    const pw = (span - gap) / 2;
    return [(w - span) / 2 + (pw + gap) * i, t, pw, ph];
  }
  if (k === 'floor') {
    // A secondary window over the agents. It never changes the split layout.
    const pw = Math.min(w * 0.94, Math.max(1180, w * 0.8)),
      ph = Math.min(h * 0.97, Math.max(720, h * 0.88));
    return [(w - pw) / 2, (h - ph) * 0.4, pw, ph];
  }
  const pw = Math.min(w * 0.92, ['activity', 'pulls', 'shell', 'aux', 'coderabbit'].includes(k) ? Math.max(812, w * 0.42) : Math.max(552, w * 0.28)),
    ph = Math.min(h * 0.96, Math.max(k === 'activity' ? 540 : 490, h * 0.56));
  // Tools take turns in the middle. Other windows can be open together, so they step aside.
  const stagger = tools.includes(k) ? 0 : kinds.indexOf(k) - 4;
  return [
    clamp((w - pw) * 0.5 + 20 * stagger, 0, w - pw),
    clamp((h - ph) * 0.43 + 22 * stagger, 0, h - ph),
    pw,
    ph,
  ];
}
function place(el, rect) {
  ['left', 'top', 'width', 'height'].forEach((key, i) => (el.style[key] = Math.round(rect[i]) + 'px'));
}
function layout(animate = false) {
  if (S.area !== 'station') return;
  const box = $('#canvasSpace'),
    p = proj();
  const { width: w, height: h, top: y } = box.getBoundingClientRect();
  for (const k of p.visible) {
    const el = getPane(p, k);
    if (!el) continue;
    if (animate && !lessMotion()) {
      el.classList.add('animate-layout');
      clearTimeout(el.motionTimer);
      el.motionTimer = setTimeout(() => el.classList.remove('animate-layout'), 370);
    }
    place(el, geo(p, k, w, h, y));
  }
  const current = p.zoom ? 'zoom' : agents.some((k) => p.rects[k]) ? 'free' : p.layout;
  $$('[data-layout]').forEach((b) => {
    b.classList.toggle('chosen', current === b.dataset.layout);
    b.setAttribute('aria-pressed', String(current === b.dataset.layout));
  });
}
// The shared prompt bar steps back while a desk on the floor is chosen.
function deskChosen() {
  const on = front(proj()) === 'floor' && !!getPane(proj(), 'floor')?.querySelector('.floorApp.inspecting');
  document.body.classList.toggle('deskChosen', on);
}
function stack() {
  deskChosen();
  const p = proj();
  p.visible.forEach((k, i) => {
    const el = getPane(p, k);
    if (!el) return;
    el.style.zIndex = String(i + 1);
    el.classList.toggle('front', front(p) === k);
    el.classList.toggle('maxed', p.zoom === k);
    el.hidden = !!p.zoom && p.zoom !== k;
  });
  $$('#mobileTabs button').forEach((b) => b.classList.toggle('front', b.dataset.kind === front(p)));
}
function chrome(animate = false) {
  const p = proj();
  for (const el of windows.values())
    el.hidden = el.dataset.project !== p.id || !p.visible.includes(el.dataset.kind);
  for (const k of p.visible) {
    const el = ensurePane(p, k);
    $('.window-title .trunc', el).textContent = titleLabel(p, k);
    $('.window-title', el).title = folders[p.id] || p.name;
  }
  $('#minimized').replaceChildren();
  for (const k of p.min) {
    const b = make(
      'button',
      { class: 'glass', title: 'Restore ' + names[k], 'aria-label': 'Restore ' + names[k] },
      ico(k)
    );
    b.onclick = () => reveal(k);
    $('#minimized').append(b);
  }
  const tabs = $('#mobileTabs');
  tabs.replaceChildren();
  for (const k of kinds.filter((k) => p.visible.includes(k))) {
    const b = make(
      'button',
      { 'data-kind': k, 'aria-label': 'Focus ' + names[k], class: p.visible.length > 3 ? 'crowd' : '' },
      ico(k) + '<span>' + names[k] + '</span>'
    );
    b.onclick = () => reveal(k, false);
    tabs.append(b);
  }
  $('#recover').hidden = !!p.visible.length;
  stack();
  nav();
  drawComposer();
  layout(animate);
  placeNotice();
  if (p.visible.includes('activity')) fillPane(p, 'activity');
  if (p.visible.includes('floor')) syncFloor(getPane(p, 'floor'));
}
function dragPane(e, p, k, resizing) {
  if (small() || e.button !== 0 || p.zoom || e.target.closest('button')) return;
  const el = getPane(p, k);
  const rect = [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
  const { clientWidth: width, clientHeight: height } = el.parentElement;
  const [l, t, w, h] = rect,
    handle = e.currentTarget;
  let moved = false,
    next;
  el.classList.remove('animate-layout');
  el.classList.add('dragging');
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (m) => {
    if (e.pointerId !== m.pointerId) return;
    const dx = m.clientX - e.clientX,
      dy = m.clientY - e.clientY;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    moved = true;
    next = resizing
      ? [
          l,
          t,
          clamp(w + dx, Math.min(width - l, 334), width - l),
          clamp(h + dy, Math.min(height - t, 244), height - t),
        ]
      : [clamp(l + dx, 0, width - w), clamp(t + dy, 0, height - h), w, h];
    place(el, next);
  };
  handle.onlostpointercapture = () => {
    el.classList.remove('dragging');
    handle.onpointermove = null;
    handle.onlostpointercapture = null;
    if (!moved || !width || !height) return;
    floorZoom.delete(p.id);
    p.rects[k] = next.map((n, i) => n / (i % 2 ? height : width));
    layout();
    save();
  };
}
function closeDrawer() {
  document.body.classList.remove('drawer');
}
function hideArt() {
  document.body.classList.remove('art-only');
}
function toggleSidebar() {
  hideArt();
  if (drawer()) document.body.classList.toggle('drawer');
  else {
    S.fold = !S.fold;
    document.body.classList.toggle('folded', S.fold);
    layout(true);
    save();
    if (S.fold && $('#side').contains(document.activeElement)) document.activeElement.blur();
  }
  // The drawer covers the windows, so the keyboard leaves them too, buttons included: Press Return under
  // the drawer would send Return to a terminal no one can see. A button outside the windows keeps its place.
  if (document.body.classList.contains('drawer') && document.activeElement?.matches('input, textarea, #canvasSpace *'))
    document.activeElement.blur();
  settleFocus();
}
function switchWorkspace(id) {
  if (!S.projects.some((p) => p.id === id)) return;
  closeDrawer();
  hideArt();
  stopCapture();
  stopSample();
  S.current = id;
  $('#prompt').value = proj().draft;
  if (S.area !== 'station') goArea('station');
  else chrome();
  settleFocus();
  save();
}
