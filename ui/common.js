'use strict';
const $ = (s, parent = document) => parent.querySelector(s);
const $$ = (s, parent = document) => Array.from(parent.querySelectorAll(s));
// The clock and timer call this every second: an unchanged value touches nothing, so an idle
// screen does no style or layout work.
const setText = (s, v) => {
  const e = $(s);
  if (e && e.textContent !== v) e.textContent = v;
};
const on = (s, cb, root = document) => {
  const e = $(s, root);
  if (e) e.onclick = (ev) => attempt(() => cb(ev.currentTarget, ev));
  return e;
};
const make = (tag, attrs = {}, html = '') => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  return el;
};
const bridge = location.protocol === 'file:' && window.webkit?.messageHandlers?.jarv;
const mac = !!bridge;
const api = (cmd, params = {}) =>
  mac ? bridge.postMessage({ ...params, cmd }) : Promise.reject(Error('Use the Mac app for this action.'));
const systemMac = mac || /Mac|iPad|iPhone/.test(navigator.platform);
const mod = systemMac ? '⌘' : 'Ctrl';
const names = {
  station: 'Coding Station',
  health: 'Health',
  markets: 'Market Desk',
  creator: 'Creator Studio',
  jarvis: 'Jarvis',
  claude: 'Claude Code',
  codex: 'Codex',
  shell: mac ? 'Shell' : 'Console',
  aux: 'Second shell',
  coderabbit: 'CodeRabbit',
  notes: 'Notes',
  tasks: 'Tasks',
  prompts: 'Prompts',
  activity: 'All sessions',
  floor: 'Agent floor',
  pulls: 'Pull requests',
  both: 'Both agents',
};
const small = () => window.innerWidth <= 760;
const drawer = () => window.innerWidth <= 1120;
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sourceRepo = 'https://github.com/MateoKeck/Jarv';
const sourceBranch = 'fix/jarv-release';
const storageKey = 'jarv.desktop.v1';
let S = fresh(),
  folders = {},
  watched = {},
  nativeEntry = '',
  binaries = {},
  menuButton = null,
  noticeTimer,
  lastData = '',
  storageLocked = false,
  writeQueue = Promise.resolve(),
  dirty = false,
  saveTimer;
const proj = () => S.projects.find((p) => p.id === S.current);
const targetNames = (k) => (k === 'both' ? agents : [k]);
const labelAll = () => {
  $$('[data-icon]').forEach((el) => {
    el.innerHTML = ico(el.dataset.icon);
  });
  $('#search kbd').textContent = mod + ' K';
};
function buttonLabel(e, symbol, label, show = true) {
  e.title = label;
  e.setAttribute('aria-label', label);
  e.innerHTML = ico(symbol) + (show ? '<span>' + esc(label) + '</span>' : '');
}
async function attempt(action) {
  try {
    return await action();
  } catch (e) {
    problem(e.message || String(e));
  }
}
let toastAt = 0;
// Where the current Return press started. When a press in the shared bar, a launcher or a dialog
// moves focus into a terminal, holding the key must not keep typing Return into that agent.
let enterFrom = null;
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Enter' && !e.repeat) enterFrom = e.target;
  },
  true
);
function toast(msg, ms = 3100) {
  toastAt = Date.now();
  const el = $('#announcement');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.textContent = ''), ms);
  // VoiceOver speaks a live region only when its text changes. The same message twice in a
  // row ("Copied", "Copied") clears for a frame so the second one is heard too.
  if (el.textContent === msg) {
    el.textContent = '';
    const at = toastAt;
    setTimeout(() => {
      if (toastAt === at && !el.textContent) el.textContent = msg;
    }, 60);
  } else el.textContent = msg;
}
function problem(msg) {
  if ($('#sheet').open) {
    const body = $('.sheetBody');
    let txt = $('.dialogError', body);
    if (!txt) {
      txt = make('p', { class: 'warn dialogError', role: 'alert' });
      body.append(txt);
    }
    txt.textContent = msg;
    txt.scrollIntoView({ block: 'nearest' });
  } else toast(msg, 6500);
}
function statusError(msg, lock = false) {
  if (lock) storageLocked = true;
  const bar = $('#failure');
  bar.hidden = false;
  bar.innerHTML = '<span>' + esc(msg) + '</span><button class="secondary">Back up</button>';
  $('button', bar).onclick = () => backups();
}
async function initStorage() {
  let raw;
  try {
    if (mac) {
      const state = await api('boot');
      folders = state.folders;
      watched = state.repositories || {};
      nativeEntry = state.openView || '';
      binaries = state.binaries;
      raw = state.data;
    } else return await startBrowserStore();
    if (raw) {
      lastData = raw;
      S = readState(JSON.parse(raw));
    }
  } catch (e) {
    statusError(
      'Jarv couldn’t read saved data. Saving is paused so existing data is safe. ' + String(e.message || e),
      true
    );
  }
}
function save() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushState, 180);
}
function flushState() {
  clearTimeout(saveTimer);
  saveTimer = null;
  writeQueue = writeQueue.then(persistLatest, persistLatest);
  return writeQueue;
}
async function persistLatest() {
  if (storageLocked) return false;
  try {
    if (mac) {
      // Edits can arrive while WebKit waits on native file I/O.
      let snapshot;
      while ((snapshot = JSON.stringify(S)) !== lastData) {
        await api('save', { data: snapshot });
        lastData = snapshot;
      }
    } else {
      if (!navigator.locks) {
        statusError(
          'Saving needs a browser with Web Locks. Use the secure preview or the Mac app. Back up any edits first.',
          true
        );
        return false;
      }
      const ok = await navigator.locks.request(storageKey, saveBrowserCopy);
      if (!ok || storageLocked) return false;
    }
    if (mac) dirty = false;
    $('#failure').hidden = true;
    return true;
  } catch (e) {
    statusError('Changes are only in memory. Free some space or export a backup before closing.');
    return false;
  }
}
if (!mac) {
  window.addEventListener('beforeunload', (e) => {
    if (changedPhotos() || (dirty && JSON.stringify(S) !== lastData)) {
      flushState();
      e.preventDefault();
      e.returnValue = true;
    }
  });
  window.addEventListener('pagehide', () => {
    if (saveTimer) flushState();
  });
}
// The Mac asks for a final write before closing. Nothing is synced to the hosted preview.
window.jarvFlush = async () => {
  // Prevent new user input until native termination or a failed save.
  document.body.inert = $('#sheet').inert = true;
  let saved = false;
  try {
    do {
      saved = await flushState();
    } while (saved && JSON.stringify(S) !== lastData);
    if (changedPhotos()) saved = false;
    return saved;
  } finally {
    if (!saved) document.body.inert = $('#sheet').inert = false;
  }
};

function closeMenu(refocus = false) {
  if (menuButton) {
    menuButton.setAttribute('aria-expanded', 'false');
    if (refocus) menuButton.focus({ preventScroll: true });
  }
  menuButton = null;
  $('#menuLayer').hidden = true;
}
// Rows: a string is a section header, null a separator, { note } a muted line such as a path,
// and [label, action, icon, extra, cls] an item. extra '✓' (or cls 'mitem-on') marks the current
// choice, 'Live' (or cls 'mitem-live') a running session; any other extra is a shortcut hint.
function menu(anchor, rows) {
  if (anchor === menuButton) {
    closeMenu();
    return;
  }
  closeMenu();
  menuButton = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  const layer = $('#menuLayer');
  layer.replaceChildren();
  layer.hidden = false;
  layer.setAttribute('role', 'menu');
  // VoiceOver names the menu after the button that opened it ("Window menu").
  layer.setAttribute(
    'aria-label',
    // The title before the text: the clock's text runs its date and time together.
    (anchor.getAttribute('aria-label') || anchor.title || anchor.textContent.trim() || 'Menu').slice(0, 80)
  );
  for (const row of rows) {
    if (!row) {
      layer.append(make('div', { class: 'sep', role: 'separator' }));
      continue;
    }
    if (typeof row === 'string') {
      layer.append(make('div', { class: 'mhead trunc' }, esc(row)));
      continue;
    }
    if (!Array.isArray(row)) {
      layer.append(make('div', { class: 'mnote trunc', title: row.note }, esc(row.note)));
      continue;
    }
    const [label, action, icon, extra = '', cls = ''] = row;
    const mark =
      extra === '✓' || /\bmitem-on\b/.test(cls)
        ? 'on'
        : extra === 'Live' || /\bmitem-live\b/.test(cls)
          ? 'live'
          : '';
    const hint = extra === '✓' || extra === 'Live' ? '' : extra;
    const b = make('button', { class: 'mitem ' + cls, role: 'menuitem' });
    if (icon !== undefined) b.innerHTML = typeof icon === 'number' ? chip(icon) : ico(icon);
    b.innerHTML +=
      '<span class="trunc">' +
      esc(label) +
      '</span>' +
      (mark === 'on'
        ? '<span class="mcheck" aria-hidden="true">' + ico('check') + '</span>'
        : mark === 'live'
          ? '<span class="mlive">Live</span>'
          : '') +
      (hint ? '<kbd>' + esc(hint) + '</kbd>' : '');
    if (mark) b.setAttribute('aria-current', 'true');
    b.title = label + (mark === 'live' ? ' · running' : '');
    b.disabled = !action;
    onRelease(b);
    b.onclick = () => {
      closeMenu(true);
      attempt(action);
    };
    layer.append(b);
  }
  const r = anchor.getBoundingClientRect();
  layer.style.left = clamp(r.left, 9, innerWidth - layer.offsetWidth - 9) + 'px';
  const t = r.bottom + layer.offsetHeight + 10 > innerHeight ? r.top - layer.offsetHeight - 6 : r.bottom + 6;
  layer.style.top = clamp(t, 9, innerHeight - layer.offsetHeight - 9) + 'px';
  layer.scrollTop = 0;
  const choices = $$('button:not([disabled])', layer);
  choices[0]?.focus({ preventScroll: true });
  // The pointer and the arrow keys move one highlight, as in a Mac menu.
  layer.onpointermove = (ev) => {
    const b = ev.target.closest?.('.mitem');
    if (b && !b.disabled && document.activeElement !== b) b.focus({ preventScroll: true });
  };
  layer.onkeydown = (ev) => {
    if (ev.key === 'Escape' || ev.key === 'Tab') {
      ev.preventDefault();
      ev.stopPropagation();
      closeMenu(true);
      return;
    }
    const at = choices.indexOf(document.activeElement);
    let next = -1;
    if (['ArrowUp', 'ArrowDown'].includes(ev.key))
      next = (at + (ev.key === 'ArrowUp' ? choices.length - 1 : 1)) % choices.length;
    else if (ev.key === 'Home' || ev.key === 'PageUp') next = 0;
    else if (ev.key === 'End' || ev.key === 'PageDown') next = choices.length - 1;
    else if (ev.key.length === 1 && /\S/.test(ev.key) && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      // Type a letter to jump to the next item that starts with it.
      const key = ev.key.toLowerCase();
      for (let i = 1; i <= choices.length && next < 0; i++) {
        const c = choices[(at + i) % choices.length];
        if (c.textContent.trim().toLowerCase().startsWith(key)) next = choices.indexOf(c);
      }
    }
    if (next < 0) return;
    ev.preventDefault();
    choices[next]?.focus();
    choices[next]?.scrollIntoView({ block: 'nearest' });
  };
}
document.addEventListener(
  'pointerdown',
  (ev) => {
    if (menuButton && !$('#menuLayer').contains(ev.target) && !menuButton.contains(ev.target)) closeMenu();
  },
  true
);
function hideSheet() {
  if ($('#sheet').open) $('#sheet').close();
}
// Keyboard in dialogs. Tab and Shift-Tab wrap inside the open dialog, as in a Mac sheet, rather
// than leaving for the window frame. When the dialog closes with focus nowhere (WebKit does not
// always restore it), focus goes back to the control that opened it. An action that moved
// focus on purpose (a terminal, the shared bar, another dialog) keeps it.
let sheetOpener = null;
$('#sheet').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.metaKey || e.ctrlKey || e.altKey) return;
  const box = e.currentTarget;
  const stops = $$('button, [href], input, select, textarea, [tabindex]', box).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.disabled &&
      el.getClientRects().length &&
      getComputedStyle(el).visibility !== 'hidden'
  );
  if (!stops.length) return;
  const at = document.activeElement,
    edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
  if (at === edge || !box.contains(at)) {
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
  }
});
$('#sheet').addEventListener('close', () => {
  // Another dialog took this one's place; focus returns when that one closes.
  if ($('#sheet').open) return;
  const back = sheetOpener,
    at = document.activeElement;
  sheetOpener = null;
  if (back?.isConnected && (!at || at === document.body) && back.getClientRects().length)
    back.focus({ preventScroll: true });
});
// Dialog data is escaped by the caller. Closing or pressing Escape never approves an action.
// A button whose class includes 'lead' sits on the left of the footer, away from the main action.
function sheet(title, html, buttons = []) {
  closeMenu();
  stopCapture();
  const box = $('#sheet');
  // A variant class (such as the search palette's) belongs to one dialog only.
  box.removeAttribute('class');
  box.onpointerdown = box.onclick = null;
  box.innerHTML =
    '<header class="sheetTitle"><h2 id="sheetTitle">' +
    esc(title) +
    '</h2>' +
    iconbtn('close', 'Close dialog') +
    '</header><div class="sheetBody">' +
    html +
    '</div><footer class="sheetButtons"></footer>';
  onRelease($('.sheetTitle button', box)).onclick = hideSheet;
  const foot = $('.sheetButtons', box);
  foot.hidden = !buttons.length;
  for (const [text, fn, cls = 'secondary', symbol] of buttons) {
    const btn = onRelease(make('button', { class: cls }, (symbol ? ico(symbol) : '') + esc(text)));
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      await attempt(fn || hideSheet);
      btn.disabled = false;
    };
    foot.append(btn);
  }
  if (!box.open) {
    const from = document.activeElement;
    if (from && from !== document.body && !box.contains(from)) sheetOpener = from;
    box.showModal();
  }
  const field = $('[autofocus]', box);
  (field || $('.sheetTitle button', box)).focus({ preventScroll: true });
  return $('.sheetBody', box);
}
const cancel = ['Cancel', hideSheet];
const done = ['Done', hideSheet, 'primary'];
function ask(title, txt, label, action, danger = false) {
  return sheet(title, '<p>' + esc(txt) + '</p>', [
    cancel,
    [
      label,
      () => {
        hideSheet();
        return action();
      },
      danger ? 'primary danger' : 'primary',
    ],
  ]);
}
function field(label, id, value = '', rest = '') {
  return (
    '<label class="field"><span>' +
    esc(label) +
    '</span><input class="edit" id="' +
    id +
    '" value="' +
    esc(value) +
    '" ' +
    rest +
    '></label>'
  );
}
function textDialog(title, label, start, max, action, long = false, confirm = 'Save') {
  const body = sheet(
    title,
    long
      ? '<label class="field"><span>' +
          esc(label) +
          '</span><textarea autofocus class="edit" maxlength="' +
          max +
          '">' +
          esc(start) +
          '</textarea></label>'
      : field(label, 'oneField', start, 'autofocus maxlength="' + max + '"'),
    [
      cancel,
      [
        confirm,
        () => {
          const value = $('textarea, input', body).value.trim();
          if (!value || value.length > max) throw Error('Enter 1 to ' + max + ' characters.');
          hideSheet();
          return action(value);
        },
        'primary',
      ],
    ]
  );
  if (!long) enterSubmit($('input', body));
}
// WebKit sends the Return that confirms an IME candidate after compositionend, marked only by
// keyCode 229. That Return picks the candidate and must not submit anything.
const imeEnter = (e) => e.isComposing || e.keyCode === 229;
// Return in a dialog field submits when the key is released, so holding it can't repeat into
// whatever takes focus after the dialog closes. macOS sends no keyup for a key released while
// Command is held, so Command-Return acts on the first keydown instead.
function enterSubmit(field) {
  let armed = false;
  field.onkeydown = (e) => {
    if (e.key !== 'Enter' || imeEnter(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.metaKey) return void $('.sheetButtons .primary')?.click();
    armed = true;
  };
  field.onkeyup = (e) => {
    if (e.key !== 'Enter' || !armed) return;
    armed = false;
    $('.sheetButtons .primary')?.click();
  };
  field.onblur = () => (armed = false);
}
// Buttons that open, close or stage something act when Return is released, not pressed. A held
// Return then can't auto-repeat into what takes focus next: the shared bar, a dialog or a terminal.
// Space already works this way; clicks are unchanged.
function onRelease(btn) {
  let armed = false;
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || imeEnter(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.metaKey) return void btn.click();
    armed = true;
  });
  btn.addEventListener('keyup', (e) => {
    if (e.key !== 'Enter' || !armed) return;
    armed = false;
    btn.click();
  });
  btn.addEventListener('blur', () => (armed = false));
  return btn;
}
async function copy(text, onDenied) {
  try {
    if (mac) await api('copy', { text });
    else await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch {
    // An active editor can keep its fields and select the source in place.
    if (typeof onDenied === 'function') return onDenied();
    const box = sheet(
      'Copy the text',
      '<textarea readonly class="edit" aria-label="Text to copy"></textarea>',
      [done]
    );
    $('textarea', box).value = text;
    $('textarea', box).select();
  }
}
function theme(night) {
  S.night = night;
  document.body.classList.toggle('night', night);
  buttonLabel(
    $('#switchTheme'),
    night ? 'sun' : 'moon',
    night ? 'Switch to Golden Hour' : 'Switch to Moonrise',
    false
  );
  document.body.style.setProperty('--opacity', String(S.opacity / 100));
}
function person() {
  // A new install has no name yet: the profile invites one instead of showing someone else's.
  const name = S.name.trim();
  $('.person').textContent = name || 'Set your name';
  $('#profile').classList.toggle('unnamed', !name);
  if (name)
    $('.avatar').textContent = name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => Array.from(s)[0])
      .join('')
      .toUpperCase();
  else $('.avatar').innerHTML = ico('profile');
  $('#profileScope').textContent = mac ? 'On this Mac' : 'Browser storage';
}
function settings() {
  const b = sheet(
    'Settings',
    field(
      'Your name',
      'prefName',
      S.name,
      'maxlength="60" placeholder="Shown in the sidebar and Jarvis greeting"'
    ) +
      '<div><span class="inlineLabel">Coding Station wallpaper</span><div class="themeChoices">' +
      ['Golden Hour', 'Moonrise']
        .map(
          (name, i) =>
            '<button data-night="' +
            i +
            '" class="' +
            (+S.night === i ? 'chosen' : '') +
            '"><img alt="" src="assets/' +
            (i ? 'moonrise' : 'golden-hour') +
            '.webp"><span>' +
            name +
            '</span></button>'
        )
        .join('') +
      '</div></div>' +
      '<label class="splitrow">Window opacity <input type="range" id="opacity" min="48" max="97" value="' +
      S.opacity +
      '"></label>' +
      (mac
        ? '<label class="splitrow">Terminal text size <input type="range" id="tfontsize" min="12" max="22" value="' +
          S.font +
          '"></label>'
        : '') +
      '<div class="buttonrow"><button class="secondary" id="connect">Connections</button><button class="secondary" id="backup">Data &amp; backup</button></div>',
    [done]
  );
  on('#connect', connections);
  on('#backup', backups);
  $('#prefName').oninput = (e) => {
    S.name = e.target.value.trim();
    person();
    refreshAssist();
    save();
  };
  $$('[data-night]', b).forEach(
    (btn) =>
      (btn.onclick = () => {
        theme(btn.dataset.night === '1');
        save();
        $$('[data-night]', b).forEach((x) => x.classList.toggle('chosen', x === btn));
      })
  );
  $('#opacity').oninput = (e) => {
    S.opacity = +e.target.value;
    theme(S.night);
    save();
  };
  if (mac)
    $('#tfontsize').oninput = (e) => {
      S.font = +e.target.value;
      resizeTermFonts();
      save();
    };
}
async function download(data, type) {
  const asMD = ['memory', 'journal', 'skill'].includes(type);
  const ics = type === 'post';
  const content = asMD || ics ? data : JSON.stringify(data, null, type === 'browser' ? 0 : 2);
  if (mac) {
    if (await api('export', { type, data: content })) toast('File saved');
    return;
  }
  const url = URL.createObjectURL(
    new Blob([content], { type: ics ? 'text/calendar' : asMD ? 'text/markdown' : 'application/json' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = type === 'skill' ? 'SKILL.md' : 'Jarv-' + type + (ics ? '.ics' : asMD ? '.md' : '.json');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function pickJSON(type, cb) {
  if (mac) {
    const s = await api('choose', { type });
    if (s) await cb(JSON.parse(s));
    return;
  }
  const input = $('#file');
  input.value = '';
  input.onchange = () =>
    attempt(async () => {
      const f = input.files[0];
      if (!f) return;
      if (f.size > 16777216) throw Error('Select a file under 16 MB.');
      try {
        await cb(JSON.parse(await f.text()));
      } catch (e) {
        problem(e.message || 'Could not read the file.');
      }
    });
  input.click();
}
function backups() {
  const b = sheet(
    'Data and backup',
    '<p>' +
      (mac
        ? 'Jarv saves a local file in ~/Library/Application Support/Jarv.'
        : 'Changes stay in this browser profile. Clearing site data deletes them.') +
      ' Browser and Mac changes are separate.</p>' +
      '<p class="subtext">Backups are plain text. Store them privately. Exports leave out terminal output, Mac folder links, calendar events, and account sign-ins.</p>' +
      (mac
        ? ''
        : '<section class="island"><h3>Move to another site or browser</h3>' +
          '<p class="subtext">One file for all five apps and settings, including health records. Save photos separately and keep the original clips.</p>' +
          '<div class="buttonrow"><button class="primary" id="outBrowser">Export all</button>' +
          '<button class="secondary" id="inBrowser">Restore all…</button></div></section>') +
      [
        ['projects', 'Coding Station'],
        ['planner', 'Jarvis planner & memory'],
        ['records', 'Health records'],
      ]
        .map(
          ([k, label]) =>
            '<div class="splitrow"><b>' +
            label +
            '</b><div class="buttonrow">' +
            iconbtn('download', 'Export ' + label, 'out-' + k) +
            iconbtn('upload', 'Import ' + label, 'in-' + k) +
            '</div></div>'
        )
        .join('') +
      '<div class="buttonrow"><button class="secondary" id="tapeBackup">Market backups</button><button class="secondary" id="studioBackup">Creator backups</button></div>' +
      '<button class="secondary" id="mdSave">' +
      ico('notes') +
      'Export memory to Markdown</button>',
    [done]
  );
  on('#tapeBackup', marketSources, b);
  on('#studioBackup', studioSettings, b);
  if (!mac) {
    on('#outBrowser', () => exportBrowser(b), b);
    on('#inBrowser', () => pickJSON('browser', (file) => offerBrowserRestore(b, file)), b);
  }
  for (const k of ['projects', 'planner', 'records']) {
    const key = k === 'planner' ? 'plan' : k === 'records' ? 'health' : 'projects';
    on(
      '.out-' + k,
      () =>
        ask(
          'Export ' + k + '?',
          'This file includes ' +
            (key === 'plan'
              ? 'your journal, saved memories, routines, tasks, goals, and habits'
              : key === 'projects'
                ? 'your workspace names, tasks, notes and prompts'
                : 'your health summaries, sources and movement targets') +
            ' in plain text.',
          'Export',
          () =>
            download(
              { schema: 'jarv.' + k + '.v1', data: S[key], ...(k === 'records' ? { goals: S.goals } : {}) },
              k
            )
        ),
      b
    );
    on(
      '.in-' + k,
      () =>
        pickJSON(k, (v) => {
          if (v?.schema !== 'jarv.' + k + '.v1') throw Error('Choose a Jarv ' + k + ' backup.');
          if (k === 'projects') {
            const imported = readProjects(v.data);
            if (S.projects.length + imported.length > 100) throw Error('No room for that many workspaces.');
            ask(
              'Import workspaces?',
              imported.length + ' workspaces will be added as new copies. No programs will run.',
              'Import',
              () => {
                imported.forEach((p) => {
                  p.id = uid();
                  p.name = uniqueName(p.name);
                  p.tasks.forEach((t) => (t.id = uid()));
                  S.projects.push(p);
                });
                switchWorkspace(imported[0].id);
                if (alertsOn) attempt(syncAlerts);
              }
            );
          } else {
            const data = k === 'planner' ? checkPlan(v.data, S.projects) : checkHealth(v.data);
            const goals = k === 'records' && Object.hasOwn(v, 'goals') ? checkTargets(v.goals) : null;
            ask(
              'Replace ' + k + '?',
              'This overwrites current ' +
                k +
                (goals ? ' and movement targets' : '') +
                ' on this device. Export a backup first.',
              'Replace',
              () => {
                S[key] = data;
                if (goals) S.goals = goals;
                save();
                k === 'records' ? afterHealthWrite() : planChanged();
                toast('Restored ' + k);
              },
              true
            );
          }
        }),
      b
    );
  }
  on('#mdSave', exportMemory, b);
}
