'use strict';
const $ = (s, parent = document) => parent.querySelector(s);
const $$ = (s, parent = document) => Array.from(parent.querySelectorAll(s));
const setText = (s, v) => {
  const e = $(s);
  if (e) e.textContent = v;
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
function toast(msg, ms = 3100) {
  const el = $('#announcement'),
    bar = $('#composer');
  // A long prompt makes the bar taller. Stay above it.
  el.style.setProperty('--above', innerHeight - (bar?.getBoundingClientRect().top || 0) + 10 + 'px');
  el.textContent = msg;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.textContent = ''), ms);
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

// WebKit ends a composition before its Return arrives, so isComposing is already false. 229 still marks it.
const composing = (e) => e.isComposing || e.keyCode === 229;
// Spanish, German and other keyboards type @, #, | and brackets with Option and a digit.
const optionSymbol = (e) => e.altKey && !e.metaKey && !e.ctrlKey && /^Digit/.test(e.code) && /^[!-/:-@[-`{-~]$/.test(e.key);
// Redraws replace the focused control. Find it again by name, or take its neighbor.
const focusName = (e) =>
  e.dataset.focus || e.dataset.keep || e.dataset.mkey || e.dataset.page || e.id ||
  e.getAttribute('aria-label') || e.title || e.textContent.trim();
const focusable = (root) =>
  $$('button, input, select, textarea, a[href], summary, [tabindex="0"]', root).filter(
    // Nothing inside a closed fold can take focus.
    (e) => !e.disabled && !(e.tagName !== 'SUMMARY' && e.closest('details:not([open])'))
  );
function keepFocus(root, draw, near = true) {
  const old = document.activeElement,
    held = root && old !== root && root.contains(old),
    name = held && focusName(old),
    at = held ? focusable(root).indexOf(old) : -1;
  const result = draw();
  if (!held || old.isConnected || document.activeElement !== document.body) return result;
  const all = focusable(root);
  const next =
    // Several controls can share a name. The one in the same place wins.
    (all[at] && focusName(all[at]) === name ? all[at] : all.find((e) => focusName(e) === name)) ||
    (near ? all[Math.min(Math.max(at, 0), all.length - 1)] : null);
  next?.focus({ preventScroll: true });
  return result;
}
// When the focused control is gone or hidden, rest on the view in front.
// A terminal window gets focus on its frame, never its input, so a held Return types nothing.
function settleFocus() {
  const old = document.activeElement;
  if ($('#sheet').open || (old !== document.body && old.getClientRects().length)) return;
  const home =
    S.area === 'station'
      ? $('.winbody', getPane(proj(), proj().zoom || front(proj())) || document.createElement('i')) || $('#recover')
      : S.area === 'jarvis' && assistantPage === 'command'
        ? $('#asktext')
        : $({ jarvis: '#assistantSpace', health: '#healthSpace', markets: '#marketSpace', creator: '#creatorSpace' }[S.area]);
  if (!home) return;
  if (!home.matches('button, input')) home.tabIndex = -1;
  home.focus({ preventScroll: true });
}

function closeMenu(refocus = false) {
  if (menuButton) {
    menuButton.setAttribute('aria-expanded', 'false');
    // A redraw may have replaced the button while its menu was open.
    const same = menuButton.isConnected
      ? menuButton
      : focusable(document).find((e) => focusName(e) === focusName(menuButton) && e.getClientRects().length);
    if (refocus) same?.focus({ preventScroll: true });
  }
  menuButton = null;
  $('#menuLayer').hidden = true;
}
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
  for (const row of rows) {
    if (!row) {
      layer.append(make('div', { class: 'sep' }));
      continue;
    }
    if (typeof row === 'string') {
      layer.append(make('div', { class: 'mhead trunc', title: row }, esc(row)));
      continue;
    }
    const [label, action, icon, extra = '', cls = ''] = row;
    const b = make('button', { class: 'mitem ' + cls, role: 'menuitem' });
    if (icon !== undefined) b.innerHTML = typeof icon === 'number' ? chip(icon) : ico(icon);
    b.innerHTML +=
      '<span class="trunc">' + esc(label) + '</span>' + (extra ? '<kbd>' + esc(extra) + '</kbd>' : '');
    b.title = label;
    b.disabled = !action;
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
  layer.onkeydown = (ev) => {
    if (ev.key === 'Escape' || ev.key === 'Tab') {
      ev.preventDefault();
      ev.stopPropagation();
      closeMenu(true);
    }
    if (ev.key === 'Home' || ev.key === 'End') {
      ev.preventDefault();
      choices.at(ev.key === 'Home' ? 0 : -1)?.focus();
    }
    if (ev.key.length === 1 && ev.key !== ' ' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      const at = choices.indexOf(document.activeElement) + 1;
      [...choices.slice(at), ...choices.slice(0, at)]
        .find((b) => b.title.toLowerCase().startsWith(ev.key.toLowerCase()))
        ?.focus();
    }
    if (['ArrowUp', 'ArrowDown'].includes(ev.key)) {
      ev.preventDefault();
      const offset = ev.key === 'ArrowUp' ? choices.length - 1 : 1;
      choices[(choices.indexOf(document.activeElement) + offset) % choices.length]?.focus();
    }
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
// Dialog data is escaped by the caller. Closing or pressing Escape never approves an action.
function sheet(title, html, buttons = []) {
  closeMenu();
  stopCapture();
  const box = $('#sheet');
  box.className = '';
  box.onclick = box.onpointerdown = null;
  box.innerHTML =
    '<header class="sheetTitle"><h2 id="sheetTitle">' +
    esc(title) +
    '</h2>' +
    iconbtn('close', 'Close dialog') +
    '</header><div class="sheetBody">' +
    html +
    '</div><footer class="sheetButtons"></footer>';
  $('.sheetTitle button', box).onclick = hideSheet;
  const foot = $('.sheetButtons', box);
  foot.hidden = !buttons.length;
  for (const [text, fn, cls = 'secondary', symbol] of buttons) {
    const btn = make('button', { class: cls }, (symbol ? ico(symbol) : '') + esc(text));
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      await attempt(fn || hideSheet);
      btn.disabled = false;
    };
    foot.append(btn);
  }
  // Command Return confirms. Anything destructive, or that starts an agent or a review, needs its own press.
  box.onkeydown = (e) => {
    // A field that already used this press may have opened the dialog now showing.
    if (e.key !== 'Enter' || e.repeat || composing(e) || e.defaultPrevented) return;
    const go = $('.sheetButtons .primary:not(.danger, .deliberate)', box),
      // Return in a one-line field confirms too, as in any Mac dialog. In a filter it does nothing.
      line = !e.shiftKey && !e.altKey && !e.ctrlKey && e.target.matches('input:is([type=text], [type=number], [type=date], [type=time], :not([type]))') && go?.textContent !== 'Done';
    if (!e.metaKey && !line) return;
    e.preventDefault();
    e.stopPropagation();
    go?.click();
  };
  // A dialog gives focus back to where it was when it closes. That must not be Press Return.
  if (!box.open) {
    floorLeave();
    box.showModal();
  }
  // Without a field, the dialog itself takes focus, so Return never fires a button by surprise.
  box.tabIndex = -1;
  ($('[autofocus]', box) || box).focus({ preventScroll: true });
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
function enterSubmit(field) {
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && !composing(e)) {
      e.preventDefault();
      $('.sheetButtons .primary')?.click();
    }
  };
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
  textSize();
}
// Everything is sized in rem, so the root size scales the whole app. Terminals have their own setting.
function textSize() {
  document.documentElement.style.setProperty('--text-scale', String(S.text / 100));
  document.body.classList.toggle('largeText', S.text >= 110);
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
    field('Your name', 'prefName', S.name, 'maxlength="60" placeholder="Shown in the sidebar and Jarvis greeting"') +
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
      '<label class="splitrow">Text size <input type="range" id="textSize" min="100" max="120" step="5" value="' +
      S.text +
      '"></label>' +
      '<div class="buttonrow">' +
      [['agents', 'Agent alerts'], ['brief', 'Briefing and task alerts'], ['voice', 'Voice'], ...(mac ? [['tools', 'Coding tools']] : []), ['connect', 'Connections'], ['backup', 'Data and backup']]
        .map(([id, text]) => '<button class="secondary" id="set-' + id + '">' + text + '</button>')
        .join('') +
      '</div>',
    [done]
  );
  const open = { agents: agentAlertSettings, brief: alertSettings, voice: voiceSettings, tools: agentSettings, connect: connections, backup: backups };
  for (const id in open) if ($('#set-' + id, b)) on('#set-' + id, open[id], b);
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
  // On release, so the slider does not move under the pointer while it resizes.
  $('#textSize').onchange = (e) => {
    S.text = +e.target.value;
    textSize();
    resizeTermFonts();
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
      '<div>' +
      [
        ['projects', 'Coding Station', 'Tasks, notes and prompts', 'shell'],
        ['planner', 'Jarvis', 'Planner, journal, memory', 'atom'],
        ['records', 'Health', 'Daily summaries and targets', 'pulse'],
      ]
        .map(
          ([k, label, what, sym]) =>
            '<div class="provider">' + ico(sym) + '<div><b>' + label + '</b><small>' + what + '</small></div>' +
            '<button class="secondary in-' + k + '" aria-label="Import ' + label + '">Import</button>' +
            '<button class="secondary out-' + k + '" aria-label="Export ' + label + '">Export</button></div>'
        )
        .join('') +
      [
        ['tapeBackup', 'Market Desk', 'Watchlist, readings, call prep', 'market', 'Manage'],
        ['studioBackup', 'Creator Studio', 'Projects, plans, analytics', 'creator', 'Manage'],
        ['mdSave', 'Memory as Markdown', 'For Obsidian or any text editor', 'notes', 'Export'],
      ]
        .map(
          ([id, label, what, sym, act]) =>
            '<div class="provider">' + ico(sym) + '<div><b>' + label + '</b><small>' + what + '</small></div>' +
            '<button class="secondary" id="' + id + '" aria-label="' + act + ' ' + label + '">' + act + '</button></div>'
        )
        .join('') +
      '</div>',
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
                  // Nothing has run in this copy.
                  delete p.ran;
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
