'use strict';
let focusedApp = false;
const entryViews = [...appViews, 'brief'];
const entryView = () => (S.area === 'jarvis' && assistantPage === 'brief' ? 'brief' : S.area);
function openView(id) {
  if (!entryViews.includes(id) && id !== 'desktop') return false;
  if ($('#sheet').open) {
    toast('Finish the open dialog before switching apps.');
    return false;
  }
  focusedApp = id !== 'desktop';
  if (id === 'desktop') goArea(S.area);
  else if (id === 'brief') showPriorities();
  else goArea(id, id === 'jarvis' ? 'command' : undefined);
  return true;
}
function updateAddress() {
  if (mac || !/^https?:$/.test(location.protocol)) return;
  // Navigation must not depend on a frame allowing history mutations.
  const hash = focusedApp ? '#' + entryView() : location.hash ? '#desktop' : '';
  if (location.hash !== hash) {
    try {
      history.replaceState(history.state, '', hash);
    } catch {}
  }
}
function goArea(area, page) {
  if (!appViews.includes(area)) return;
  closeMenu();
  hideArt();
  closeDrawer();
  endVoice();
  stopSample();
  reactor.stop();
  S.area = area;
  if (area === 'jarvis' && ['command', 'brief', 'planner', 'memory'].includes(page)) assistantPage = page;
  document.title = focusedApp ? names[area] : 'Jarv · ' + names[area];
  if (!mac) $('link[rel="icon"]').href = 'assets/' + (focusedApp ? area : 'studio') + '.svg';
  document.body.classList.toggle('singleApp', focusedApp);
  $('#brand').title = focusedApp ? names[area] + ' menu' : 'Jarv menu';
  $('#brand').innerHTML = focusedApp
    ? '<img src="assets/' + area + '.svg" alt=""><strong>' + names[area] + '</strong>'
    : ico('studio') + '<strong>Jarv</strong>';
  updateAddress();
  document.body.dataset.scene = area === 'jarvis' ? assistantPage : area;
  $('#stage').hidden = $('#side').hidden = area !== 'station';
  $('#assistantSpace').hidden = area !== 'jarvis';
  $('#healthSpace').hidden = area !== 'health';
  $('#marketSpace').hidden = area !== 'markets';
  $('#creatorSpace').hidden = area !== 'creator';
  $('#switchTheme').hidden = $('#showDesktop').hidden = area !== 'station';
  $$('[data-space]').forEach((btn) => {
    const active = btn.dataset.space === area;
    btn.classList.toggle('chosen', active);
    btn.setAttribute('aria-current', String(active));
  });
  if (area === 'station') {
    $('#prompt').value = proj().draft;
    chrome();
  }
  if (area === 'jarvis') {
    renderAssist();
    $('#assistantSpace').scrollTop = 0;
  }
  if (area === 'health') renderHealth();
  if (area === 'markets') renderMarkets();
  if (area === 'creator') renderCreator();
  if (mac || !focusedApp) save();
}
function appShortcuts() {
  const body = sheet(
    'App shortcuts',
    '<p>' +
      (mac
        ? 'Right-click Jarv in the Dock to choose a view. For individual icons, reveal the shortcuts in Finder and drag them to the Dock. Keep the originals inside Jarv.app.'
        : 'Open a view here and bookmark it. On the Mac, you can pin each of these icons to the Dock.') +
      '</p><div class="appShortcuts"></div><p class="subtext">Each icon hides the app switcher. Your planner stays shared and Mac terminals stay running.</p>',
    mac
      ? [
          cancel,
          [
            'Show in Finder',
            async () => {
              hideSheet();
              await api('shortcuts');
            },
            'primary',
          ],
        ]
      : [done]
  );
  for (const id of appViews) {
    const b = make('button', {}, '<img src="assets/' + id + '.svg" alt=""><b>' + names[id] + '</b>');
    b.onclick = () => {
      hideSheet();
      openView(id);
    };
    $('.appShortcuts', body).append(b);
  }
}
async function full() {
  if (mac) return api('full');
  if (document.fullscreenElement) return document.exitFullscreen();
  if (document.documentElement.requestFullscreen) return document.documentElement.requestFullscreen();
  toast('Use your browser’s full-screen control.');
}
function wallpaper() {
  if (S.area !== 'station') goArea('station');
  closeDrawer();
  endVoice();
  document.body.classList.toggle('art-only');
}
function focusPrompt() {
  const q = $('#prompt');
  q.focus();
  q.setSelectionRange(q.value.length, q.value.length);
}
function summonJarvis() {
  if ($('#sheet').open) return toast('Finish the open dialog to switch to Jarvis.');
  goArea('jarvis', 'command');
  $('#asktext').focus();
}
// Keys render as keycaps. Option and Shift read as Alt and Shift outside macOS, like the handlers.
function keycaps(keys) {
  return (
    '<span class="keys">' +
    keys.map((k) => (k === 'or' ? '<span>or</span>' : '<kbd class="cap">' + esc(k) + '</kbd>')).join('') +
    '</span>'
  );
}
function help() {
  const opt = systemMac ? '⌥' : 'Alt',
    shift = systemMac ? '⇧' : 'Shift';
  const groups = [
    [
      'Find and switch',
      [
        ['Search and jump', [mod, 'K']],
        ['Open Jarvis', [mod, 'J']],
        ['Next workspace', [mod, shift, ']']],
        ['Previous workspace', [mod, shift, '[']],
      ],
    ],
    [
      'Agents',
      [
        ['Split Claude Code and Codex', [opt, '0']],
        ['Focus Claude Code', [opt, '1']],
        ['Focus Codex', [opt, '2']],
        ['Next agent that needs you', [opt, '5']],
        ['Go to the shared prompt', [mod, 'L']],
        ['New line in the shared prompt', [shift, 'Return']],
      ],
    ],
    [
      'Windows',
      [
        ['All sessions', [opt, '3']],
        ['Agent floor', [opt, '4']],
        ['Show or hide the sidebar', [mod, 'B']],
        ['Close a menu or the wallpaper view', ['Esc']],
      ],
    ],
  ];
  sheet(
    'Keyboard shortcuts',
    groups
      .map(
        ([title, rows]) =>
          '<section class="keyGroup"><h3>' +
          title +
          '</h3>' +
          rows
            .map(([t, k]) => '<div class="keyrow"><span>' + t + '</span>' + keycaps(k) + '</div>')
            .join('') +
          '</section>'
      )
      .join('') +
      '<p class="subtext">Drag a title bar to move a window and its lower-right corner to resize. Double-click the title bar to zoom. The yellow control minimizes a window and keeps its live session running.</p>',
    [['Search commands', palette, 'secondary lead', 'search'], done]
  );
}
function macGuide() {
  if (mac) return connections();
  const body = sheet(
    'Run Jarv on your Mac',
    '<p>This browser saves your planner, fitness readings, market notes and creator drafts locally. Coding agents are simulated here. The Mac app adds live terminals, GitHub checks, daily market feeds and MP4 export.</p>' +
      '<ol class="inst-list"><li>Download and unzip the Jarv source on a Mac with macOS 14 or later.</li>' +
      '<li>Open Terminal, type <code>bash </code> with a space, drag <code>Launch.command</code> into Terminal, then press Return. The first build needs Apple’s Command Line Tools.</li>' +
      '<li>Quit Jarv, move <b>Jarv.app</b> to Applications and open it there. For an individual Dock icon, use the top-left menu → <b>App shortcuts → Show in Finder</b>. Drag the icon to your Dock.</li></ol>' +
      '<p class="subtext">The Mac and browser keep separate data. To continue on your Mac, transfer the sections you need with Data and backup. Save edited photos separately and keep the original videos.</p>' +
      '<div class="buttonrow"><a class="cta" id="pkgLink" target="_blank" rel="noopener noreferrer">' +
      ico('download') +
      'Download for Mac</a>' +
      '<a class="repository" href="' +
      sourceRepo +
      '/pulls" target="_blank" rel="noopener noreferrer">GitHub reviews</a></div>' +
      (location.protocol === 'file:'
        ? ''
        : '<p class="subtext">Sign in to GitHub with repository access before downloading the private source.</p>'),
    [['Data and backup', backups], done]
  );
  if (location.protocol === 'file:') {
    $('.buttonrow', body).innerHTML = '<p>Use Launch.command from this source folder.</p>';
  } else {
    $('#pkgLink', body).href = sourceRepo + '/archive/refs/heads/' + sourceBranch + '.zip';
  }
}
// First run: what each app is for, an optional name, and the first step. It opens by itself
// only on a new install (nothing saved yet); Help → Getting started brings it back.
const welcomeApps = {
  station: () =>
    mac
      ? 'Run Claude Code and Codex side by side in a project folder you choose.'
      : 'See how Claude Code and Codex work side by side. Agents are simulated in the browser.',
  jarvis: () => 'Ask about your day, add tasks and reminders, and read a daily brief.',
  health: () => 'Log workouts and daily movement, or import a summary from your iPhone.',
  markets: () => 'Keep a watchlist with the daily prices you add. No real-time quotes.',
  creator: () => 'Plan reels and photo posts with captions and a posting calendar.',
};
function welcome() {
  const p = proj();
  const body = sheet(
    'Welcome to Jarv',
    '<p class="subtext">Five apps in one window. What you add stays ' +
      (mac ? 'on this Mac' : 'in this browser') +
      '.</p>' +
      '<div class="welcomeFields">' +
      field(
        'Your name (optional)',
        'welcomeName',
        S.name,
        'maxlength="60" autofocus placeholder="First name or full name"'
      ) +
      // Renaming here only fits the single starter workspace; later ones use Edit workspace.
      (S.projects.length === 1
        ? field(
            'Your first workspace',
            'welcomeSpace',
            p.name,
            'maxlength="54" placeholder="Name your project"'
          )
        : '') +
      '</div>' +
      '<ul class="welcomeApps">' +
      appViews
        .map(
          (id) =>
            '<li><img src="assets/' +
            id +
            '.svg" alt=""><span><b>' +
            names[id] +
            '</b>' +
            esc(welcomeApps[id]()) +
            '</span></li>'
        )
        .join('') +
      '</ul>' +
      '<p class="welcomeStep"><b>First step</b> ' +
      (!mac
        ? 'In Coding Station, choose Play demo to watch sample replies. The Mac app runs real agents in your project folder.'
        : (agents.some((k) => binaries[k])
            ? 'In Coding Station, choose Start on Claude Code or Codex'
            : 'In Coding Station, choose Set up to find your installed Claude Code or Codex, then Start') +
          ' and pick your project folder. Agents start in review mode (Claude in plan mode, Codex in a read-only sandbox) until you choose an editor.') +
      '</p>' +
      // A single-app window (a Dock shortcut) has no Help menu to point to.
      (focusedApp
        ? ''
        : '<p class="subtext">Search (' +
          mod +
          ' K) for “Getting started” to open this again, or “Keyboard shortcuts” for the keys.</p>'),
    [
      [
        'Get started',
        () => {
          const name = $('#welcomeName', body).value.trim(),
            space = $('#welcomeSpace', body)?.value.trim();
          if (space && space !== p.name) {
            if (uniqueName(space, p.id) !== space)
              throw Error('There is already a workspace with that name.');
            p.name = space;
          }
          S.name = name;
          hideSheet();
          person();
          if (S.area === 'station') chrome();
          else goArea(S.area);
          save();
        },
        'primary',
      ],
    ]
  );
  $('#sheet').classList.add('welcome');
  enterSubmit($('#welcomeName', body));
  if ($('#welcomeSpace', body)) enterSubmit($('#welcomeSpace', body));
}
function appMenu(btn) {
  if (focusedApp)
    return menu(btn, [
      ['App shortcuts', appShortcuts, 'grid'],
      ['Show all apps', () => openView('desktop'), 'overlap'],
      null,
      ['Data and backup', backups, 'download'],
      ['Full screen', full, 'maximize'],
    ]);
  menu(btn, [
    ['Coding Station', () => goArea('station'), 'shell'],
    ['Jarvis', () => goArea('jarvis', 'command'), 'atom', mod + ' J'],
    ['Weekly planner', showPlanner, 'calendar'],
    ['Health', () => goArea('health'), 'pulse'],
    ['Market Desk', () => goArea('markets'), 'market'],
    ['Creator Studio', () => goArea('creator'), 'creator'],
    ['App shortcuts', appShortcuts, 'grid'],
    null,
    ['Search', palette, 'search', mod + ' K'],
    ['Connections', connections, 'connection'],
    ['Settings', settings, 'settings'],
    ['Data and backup', backups, 'download'],
    ['Full screen', full, 'maximize'],
    ['Getting started', welcome, 'info'],
    ['Keyboard shortcuts', help, 'command'],
    ...(mac ? [] : [null, ['Get the Mac app', macGuide, 'laptop']]),
  ]);
}
// Window rows: a check for windows on screen, Live for running sessions, and the Option shortcut.
const optKey = () => (systemMac ? '⌥' : 'Alt'),
  shiftKey = () => (systemMac ? '⇧' : 'Shift');
const windowKeys = () => ({
  claude: optKey() + ' 1',
  codex: optKey() + ' 2',
  activity: optKey() + ' 3',
  floor: optKey() + ' 4',
});
function openItems() {
  return presented.map((k) => {
    const state = running(proj(), k) ? 'live' : proj().visible.includes(k) ? 'on' : '';
    return [names[k], () => reveal(k), k, windowKeys()[k] || '', state ? 'mitem-' + state : ''];
  });
}
const sidebarHidden = () => (drawer() ? !document.body.classList.contains('drawer') : S.fold);
function windowMenu(btn) {
  const p = proj();
  menu(btn, [
    ['Split agents', () => arrange('split'), 'split', '⌥ 0'],
    ['Cascade agents', () => arrange('overlap'), 'overlap'],
    ['Tile all terminals', () => arrange('grid'), 'grid'],
    [p.zoom ? 'Restore window size' : 'Zoom current window', () => zoom(), 'maximize'],
    null,
    ['Next agent that needs you', () => floorNext(), 'bolt', '⌥ 5'],
    [sidebarHidden() ? 'Show sidebar' : 'Hide sidebar', toggleSidebar, 'sidebar', mod + ' B'],
    ['Show wallpaper', wallpaper, 'picture'],
    ['Full screen', full, 'maximize'],
    null,
    'Windows in ' + p.name,
    ...openItems(),
  ]);
}
function workspaceMenu(btn) {
  const p = proj(),
    step = (d) => () =>
      switchWorkspace(
        cycle(
          S.projects.map((x) => x.id),
          S.current,
          d
        )
      );
  menu(btn, [
    ['New workspace…', () => projectDialog(), 'plus'],
    ['Edit workspace…', () => projectDialog(p), 'pencil'],
    [folders[p.id] ? 'Change folder…' : 'Choose folder…', () => chooseFolder(p), 'folder'],
    ...(mac && folders[p.id] ? [['Show in Finder', () => api('finder', { project: p.id }), 'folder']] : []),
    null,
    ['Next workspace', S.projects.length > 1 ? step(1) : null, 'next', mod + ' ' + shiftKey() + ' ]'],
    ['Previous workspace', S.projects.length > 1 ? step(-1) : null, 'prev', mod + ' ' + shiftKey() + ' ['],
    null,
    'Workspaces',
    ...S.projects.map((x) => [x.name, () => switchWorkspace(x.id), x.hue, S.current === x.id ? '✓' : '']),
  ]);
}
function palette() {
  const rows = [
    ['Coding Station', () => goArea('station'), 'shell', 'App'],
    ['Jarvis', () => goArea('jarvis', 'command'), 'atom', 'App'],
    ['Planner', showPlanner, 'calendar', 'Jarvis'],
    ['Memory & routines', () => goArea('jarvis', 'memory'), 'layers', 'Jarvis'],
    ['Health', () => goArea('health'), 'pulse', 'App'],
    ['Market Desk', () => goArea('markets'), 'market', 'App'],
    ['Creator Studio', () => goArea('creator'), 'creator', 'App'],
    ['App shortcuts', appShortcuts, 'grid', 'App'],
    ['Daily brief', showPriorities, 'sun', 'Jarvis'],
    ['New task', () => taskDialog(), 'plus', 'Jarvis'],
    ['Find time', () => suggestTime(), 'timer', 'Jarvis'],
    ['Weekly review', () => askJarvis('weekly review'), 'receipt', 'Jarvis'],
    ['Wrap up my day', () => askJarvis('Wrap up my day'), 'moon', 'Jarvis'],
    ['Log a workout', () => askJarvis('Log a workout'), 'weights', 'Health'],
    ['Draft a post', () => askJarvis('Draft a post'), 'creator', 'Creator'],
    ['New workspace', () => projectDialog(), 'plus', 'Project'],
    ['Pair agents', () => pairAgents(), 'swap', 'Coding Station'],
    ...S.projects.map((p) => [p.name, () => switchWorkspace(p.id), p.hue, 'Workspace']),
    ...presented.map((k) => [names[k], () => reveal(k), k, 'Window']),
    [
      'Tile the terminals',
      () => {
        goArea('station');
        arrange('grid');
      },
      'grid',
      'Layout',
    ],
    ['Connections', connections, 'connection', 'Setup'],
    ['Settings', settings, 'settings', 'App'],
    ['Keyboard shortcuts', help, 'command', 'Help'],
    ['Getting started', welcome, 'info', 'Help'],
    ['Back up data', backups, 'download', 'App'],
    [mac ? 'Coding tools' : 'Mac app', mac ? agentSettings : macGuide, 'laptop', 'Setup'],
    ...allTasks().map(([t, p]) => [t.title, () => taskDialog(t, p), 'tasks', 'Task']),
    ...S.plan.routines.map((r) => [r.title, () => askJarvis('run ' + r.title), 'bolt', 'Routine']),
    ...S.projects.flatMap((p) =>
      p.prompts.map((d) => [d.text, () => stageText(d.text, d.target, p), 'bookmark', 'Prompt'])
    ),
  ];
  const body = sheet(
    'Find in Jarv',
    '<div class="findRow">' +
      ico('search') +
      '<input autofocus id="find" type="search" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-label="Find commands" aria-controls="paletteList" autocomplete="off" spellcheck="false" placeholder="Search apps, workspaces, windows, tasks and prompts">' +
      '<button type="button" class="escKey" aria-label="Close search" title="Close (Esc)"><kbd class="cap">esc</kbd></button></div>' +
      '<div id="paletteList" role="listbox" aria-label="Results"></div>' +
      '<div class="paletteHints" aria-hidden="true">' +
      keycaps(['↑', '↓']).replace('</span>', ' Move</span>') +
      keycaps(['↩']).replace('</span>', ' Open</span>') +
      keycaps(['esc']).replace('</span>', ' Close</span>') +
      '<span class="count"></span></div>'
  );
  $('#sheet').classList.add('palette');
  // Like Spotlight, a click outside the palette closes it. Nothing runs.
  let downOutside = false;
  $('#sheet').onpointerdown = (e) => (downOutside = e.target === $('#sheet'));
  $('#sheet').onclick = (e) => {
    if (downOutside && e.target === $('#sheet')) hideSheet();
  };
  onRelease($('.escKey', body));
  on('.escKey', hideSheet, body);
  const field = $('#find', body),
    list = $('#paletteList', body),
    count = $('.paletteHints .count', body);
  let i = 0;
  const highlightChoice = (scroll = true) => {
    $$('button', list).forEach((x, index) => {
      x.id ||= 'paletteOption' + index;
      x.classList.toggle('cur', index === i);
      x.setAttribute('aria-selected', String(index === i));
    });
    // Screen readers follow the highlight while focus stays in the field.
    const cur = list.children[i];
    if (cur) field.setAttribute('aria-activedescendant', cur.id);
    else field.removeAttribute('aria-activedescendant');
    if (scroll) list.children[i]?.scrollIntoView({ block: 'nearest' });
  };
  // Bold the words that matched. Every piece of text is escaped on its own.
  const marked = (text, query) => {
    const lower = text.toLowerCase(),
      spans = [];
    // A few characters lower-case to more code units; skip bolding rather than bold the wrong text.
    if (lower.length !== text.length) return esc(text);
    for (const word of query.toLowerCase().trim().split(/\s+/).filter(Boolean)) {
      const at = lower.indexOf(word);
      if (at >= 0) spans.push([at, at + word.length]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let html = '',
      from = 0;
    for (const [a, b] of spans) {
      if (b <= from) continue;
      const start = Math.max(a, from);
      html += esc(text.slice(from, start)) + '<mark>' + esc(text.slice(start, b)) + '</mark>';
      from = b;
    }
    return html + esc(text.slice(from));
  };
  const draw = () => {
    list.replaceChildren();
    i = 0;
    const found = rows.filter((r) => matchesQuery(r[0], field.value));
    for (const [text, fn, icon, cat] of found.slice(0, 55)) {
      const b = make(
        'button',
        { class: 'mitem', role: 'option', tabindex: '-1' },
        (typeof icon === 'number' ? chip(icon) : ico(icon)) +
          '<span class="trunc">' +
          marked(text, field.value) +
          '</span><span class="cat">' +
          cat +
          '</span><kbd class="cap enter" aria-hidden="true">↩</kbd>'
      );
      b.title = text;
      b.onclick = () => {
        hideSheet();
        attempt(fn);
      };
      list.append(b);
    }
    if (!list.childElementCount) {
      const none = make('div', { class: 'paletteEmpty', role: 'status' }, '<b></b><span></span>');
      $('b', none).textContent = 'No matches for “' + field.value.trim() + '”';
      $('span', none).textContent = 'Try an app, a workspace, a window, a task or a saved prompt.';
      list.append(none);
    }
    count.textContent =
      found.length && field.value.trim()
        ? found.length +
          (found.length === 1 ? ' result' : ' results') +
          (found.length > 55 ? ', first 55 shown' : '')
        : '';
    highlightChoice();
  };
  // The pointer moves the same highlight as the arrow keys.
  list.onpointermove = (e) => {
    const b = e.target.closest('button');
    const at = $$('button', list).indexOf(b);
    if (at >= 0 && at !== i) {
      i = at;
      highlightChoice(false);
    }
  };
  field.oninput = draw;
  // Return opens the highlighted row when released, so a held key can't repeat into the
  // shared bar or a terminal once the palette closes.
  let armed = false;
  field.onkeyup = (e) => {
    if (e.key !== 'Enter' || !armed) return;
    armed = false;
    $$('button', list)[i]?.click();
  };
  field.onblur = () => (armed = false);
  field.onkeydown = (e) => {
    const choices = $$('button', list);
    if (e.key === 'Enter' && !imeEnter(e)) {
      e.preventDefault();
      // macOS sends no keyup for Return while Command is held, so ⌘Return opens the row now.
      if (!e.repeat && e.metaKey) return void choices[i]?.click();
      if (!e.repeat) armed = true;
    }
    if (/Arrow(Down|Up)/.test(e.key) && choices.length) {
      e.preventDefault();
      i = (i + choices.length + (e.key === 'ArrowDown' ? 1 : -1)) % choices.length;
      highlightChoice();
    }
  };
  draw();
}
function register() {
  // Menu buttons start out collapsed, so VoiceOver says so before the first open.
  for (const b of $$('#surface [aria-haspopup="menu"]'))
    if (!b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
  on('#brand', appMenu);
  on('#search', palette);
  on('#newWs', () => projectDialog());
  on('#projectMenu', workspaceMenu);
  on('#windowMenu', windowMenu);
  on('#helpMenu', (btn) =>
    menu(btn, [
      ['Getting started', welcome, 'info'],
      ['Search commands…', palette, 'search', mod + ' K'],
      ['Keyboard shortcuts', help, 'command'],
      ['Jarvis commands', showCommands, 'chat'],
      [mac ? 'Coding tools' : 'Mac setup', mac ? agentSettings : macGuide, 'shell'],
      ['iPhone setup', phoneHelp, 'phone'],
      ['Connections', connections, 'connection'],
    ])
  );
  on('#switchTheme', () => {
    theme(!S.night);
    save();
  });
  on('#showDesktop', wallpaper);
  on('#returnDesk', hideArt);
  on('#clock', (btn) => {
    const clockFor = (z) =>
      new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: z });
    menu(btn, [
      displayDay(dayKey(), { weekday: 'long', month: 'long', day: 'numeric' }),
      ...[
        ['Local', undefined],
        ['San Francisco', 'America/Los_Angeles'],
        ['New York', 'America/New_York'],
      ].map(([s, z]) => [s, () => askJarvis('agenda'), 'world', clockFor(z)]),
      null,
      ['Today’s agenda', () => askJarvis('agenda'), 'calendar'],
    ]);
  });
  buttonLabel($('#modeBadge'), mac ? 'laptop' : 'world', mac ? 'This Mac' : 'Web preview');
  on('#modeBadge', mac ? connections : macGuide);
  on('#collapse', toggleSidebar);
  on('#expand', toggleSidebar);
  on('#curtain', closeDrawer);
  on('#timerMenu', timerMenu);
  on('#playTimer', toggleTimer);
  // With no name set, the profile reads "Set your name" and opens Settings at that field.
  on('#profile', () => {
    settings();
    if (!S.name.trim()) $('#prefName').focus();
  });
  on('#preferences', settings);
  on('#recover', () => arrange('split'));
  on('#addWin', (btn) =>
    menu(btn, [...openItems(), null, ['Tile all terminals', () => arrange('grid'), 'grid']])
  );
  for (const b of $$('[data-layout]')) b.onclick = () => arrange(b.dataset.layout);
  // Jarvis comes back on the page he left (Planner, Brief, Memory); a second click goes to Command.
  for (const b of $$('[data-space]'))
    b.onclick = () =>
      goArea(b.dataset.space, b.dataset.space === 'jarvis' && S.area === 'jarvis' ? 'command' : undefined);
  on('#targets', (btn) =>
    menu(btn, [
      'Route to',
      ...['both', ...agents].map((k) => [names[k], () => setTarget(k), k, k === proj().target ? '✓' : '']),
      null,
      ['Pair agents…', () => pairAgents(), 'swap'],
    ])
  );
  on('#dictate', () => captureToggle('station'));
  on('#pinDraft', () => savePrompt(proj()));
  $('#prompt').oninput = (e) => {
    proj().draft = e.target.value;
    drawComposer();
    save();
  };
  $('#prompt').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !imeEnter(e)) {
      e.preventDefault();
      // A Return held down elsewhere that moved focus here must not paste the draft.
      if (e.repeat && enterFrom !== e.target) return;
      attempt(composerSubmit);
    }
  };
  $('#composer').onsubmit = (e) => {
    e.preventDefault();
    attempt(composerSubmit);
  };
  $('#sheet').onclose = armWake;
  window.addEventListener('resize', () => {
    closeMenu();
    drawComposer();
    layout();
  });
  const ro = new ResizeObserver(() => layout());
  ro.observe($('#canvasSpace'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      endVoice();
      stopSample();
      reactor.stop();
      flushState();
    } else {
      tick();
      if (S.area === 'jarvis' && assistantPage === 'command' && $('#core')) reactor.start($('#core'));
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || $('#sheet').open) return;
      if (
        e.key === 'Escape' &&
        (menuButton || commandCapture || speaking || document.body.matches('.art-only,.drawer'))
      ) {
        closeMenu(true);
        hideArt();
        closeDrawer();
        endVoice();
        e.preventDefault();
        return;
      }
      if ((systemMac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey) {
        const act = {
          k: palette,
          j: summonJarvis,
          b: S.area === 'station' ? toggleSidebar : null,
          // Tab and Shift-Tab belong to the terminal, so this is the keyboard way back to the
          // shared bar. It only moves focus; nothing is sent.
          l: S.area === 'station' && !document.body.classList.contains('art-only') ? focusPrompt : null,
        }[e.key.toLowerCase()];
        if (act) {
          e.preventDefault();
          e.stopPropagation();
          act();
          return;
        }
      }
      // Command-Shift-] and [ move to the next or previous workspace, like Mac tabs.
      if (
        (systemMac ? e.metaKey : e.ctrlKey) &&
        e.shiftKey &&
        !e.altKey &&
        (e.code === 'BracketRight' || e.code === 'BracketLeft') &&
        S.area === 'station'
      ) {
        e.preventDefault();
        e.stopPropagation();
        const id = cycle(
          S.projects.map((p) => p.id),
          S.current,
          e.code === 'BracketRight' ? 1 : -1
        );
        if (id !== S.current) switchWorkspace(id);
        return;
      }
      // Some layouts type brackets with Option and a digit (German ⌥5 is "["). In a text
      // field outside the terminals, let those characters through instead of the shortcut.
      const typesAscii =
        /^[\x21-\x7e]$/.test(e.key) &&
        !/\d/.test(e.key) &&
        e.target.closest?.('textarea,input,[contenteditable]') &&
        !e.target.classList.contains('xterm-helper-textarea');
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[0-5]$/.test(e.code) && !typesAscii) {
        e.preventDefault();
        e.stopPropagation();
        const key = Number(e.code.slice(-1));
        if (S.area !== 'station') goArea('station');
        if (key === 5) return floorNext();
        if (key === 0) arrange('split');
        else reveal(['claude', 'codex', 'activity', 'floor'][key - 1]);
      }
    },
    true
  );
}
window.jarvEvent = async (e) => {
  if (!mac) return;
  if (e.kind === 'speech') speechEvent(e);
  if (e.kind === 'summon') summonJarvis();
  if (e.kind === 'view' && appViews.includes(e.view)) openView(e.view);
  if (e.kind === 'blur') endVoice();
  if (e.kind === 'bytes' || e.kind === 'exit') await terminalEvent(e);
  if (e.kind === 'notify') {
    if (e.ref?.startsWith('post.')) return openPostReminder(e.ref);
    if ($('#sheet').open)
      return toast(e.brief ? 'Your daily brief is ready in Jarvis.' : 'A task in your planner is due.');
    if (e.brief) showPriorities();
    else {
      examplePlan = null;
      plannerDate = dayKey();
      showPlanner();
    }
  }
  if (e.kind === 'error') problem(e.message);
  return true;
};
async function start() {
  labelAll();
  // A new install has nothing saved yet: on the Mac the boot data is empty, in a browser the
  // storage key is missing (browser-store writes it during initStorage, so look first).
  let browserEmpty = false;
  if (!mac)
    try {
      browserEmpty = localStorage.getItem(storageKey) === null;
    } catch {}
  await initStorage();
  const newInstall = !storageLocked && (mac ? !lastData : browserEmpty);
  register();
  theme(S.night);
  person();
  initTimer();
  document.body.classList.toggle('folded', S.fold);
  if (!openView(mac ? nativeEntry : location.hash.slice(1))) goArea(S.area);
  // A single-app window (a Dock shortcut) can't reach Coding Station, so the welcome waits for
  // the main window.
  if (newInstall && !focusedApp) welcome();
  if (!mac) {
    if (!lastData) save();
    window.addEventListener('hashchange', () => {
      if (!openView(location.hash.slice(1) || 'desktop')) updateAddress();
    });
  }
  setInterval(tick, 1000);
  setInterval(() => {
    if (briefOpen() && !document.hidden && !$('#sheet').open) {
      drawBrief();
      attempt(() => checkBrief());
    }
  }, 60000);
  if (mac)
    await attempt(async () => {
      const init = await api('ready');
      appleAI = init.intelligence;
      alertsOn = init.alerts;
      calendarOn = init.calendar;
      if (init.calendar) await attempt(() => loadCalendar(false));
      if (alertsOn && !storageLocked) await attempt(syncAlerts);
      updateDeck();
      setInterval(() => {
        if (calendarOn && !document.hidden && S.area === 'jarvis') attempt(() => loadCalendar(false));
      }, 300000);
    });
}
start().catch((e) => statusError('Jarv could not start. ' + String(e.message || e), true));
