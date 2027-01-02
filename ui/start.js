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
  settleFocus();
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
  // The windows are out of sight, so the keyboard leaves them too.
  if (document.body.classList.toggle('art-only')) {
    document.activeElement?.blur();
    $('#returnDesk').focus({ preventScroll: true });
  }
}
function focusPrompt() {
  if (S.area !== 'station') goArea('station');
  hideArt();
  $('#prompt').focus();
}
function stepWorkspace(by) {
  const at = S.projects.indexOf(proj());
  switchWorkspace(S.projects[(at + by + S.projects.length) % S.projects.length].id);
  toast(proj().name);
}
function summonJarvis() {
  if ($('#sheet').open) return toast('Finish the open dialog to switch to Jarvis.');
  goArea('jarvis', 'command');
  $('#asktext').focus();
}
function help() {
  const rows = [
    ['Search and jump', mod + ' K'],
    ...(mac
      ? [
          ['Jump to the prompt bar', '⌘L'],
          ['New task', '⌘N'],
          ['Settings', '⌘,'],
          ['Switch apps', '⌘1 – ⌘5'],
          ['Previous or next workspace', '⇧⌘ [  ]'],
        ]
      : []),
    ['Open Jarvis', mod + ' J'],
    ['Show or hide sidebar', mod + ' B'],
    ['Split agents', '⌥0'],
    ['Focus Claude Code', '⌥1'],
    ['Focus Codex', '⌥2'],
    ['All sessions', '⌥3'],
    ['Agent floor', '⌥4'],
    ['Next agent to check', '⌥5'],
    ['Notes, Tasks, Prompts, Pull requests', '⌥6 – ⌥9'],
    ['Confirm a dialog', '⌘ Return'],
    ['New line in shared prompt', 'Shift Return'],
    ['Restore wallpaper view', 'Esc'],
  ];
  sheet(
    'Keyboard and windows',
    rows.map(([t, k]) => '<div class="splitrow">' + t + '<kbd>' + k + '</kbd></div>').join('') +
      '<p class="subtext">Drag a title bar to move a window. Resize from the lower right. Double-click the title bar to zoom. The yellow control keeps live sessions running.</p>',
    [done]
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
      (location.protocol === 'file:' ? '' : '<p class="subtext">Sign in to GitHub with repository access before downloading the private source.</p>'),
    [['Data and backup', backups], done]
  );
  if (location.protocol === 'file:') {
    $('.buttonrow', body).innerHTML = '<p>Use Launch.command from this source folder.</p>';
  } else {
    $('#pkgLink', body).href = sourceRepo + '/archive/refs/heads/' + sourceBranch + '.zip';
  }
}
// First run: what each app is for, an optional name, and the first step. It opens by itself
// only on a new install (nothing saved yet); Getting started in the Jarv menu, Help and Search brings it back.
const welcomeApps = {
  station: () =>
    mac
      ? 'Run Claude Code and Codex side by side in a project folder you choose.'
      : 'See how Claude Code and Codex work side by side. Agents are simulated in the browser.',
  jarvis: () => 'Ask about your day, add tasks and reminders, and read a daily brief.',
  health: () => 'Log workouts and daily movement, or import a summary from your iPhone.',
  markets: () =>
    'Keep a watchlist with daily prices you add' + (mac ? ' or fetch from an opt-in provider' : '') + '. No real-time quotes.',
  creator: () => 'Plan reels and photo posts with captions and a posting calendar.',
};
function welcome() {
  const p = proj();
  const body = sheet(
    'Welcome to Jarv',
    '<p class="subtext">' +
      (focusedApp ? 'Part of Jarv’s five apps' : 'Five apps in one window') +
      '. What you add stays ' +
      (mac ? 'on this Mac' : 'in this browser') +
      '.</p>' +
      '<div class="welcomeFields">' +
      field('Your name (optional)', 'welcomeName', S.name, 'maxlength="60" autofocus placeholder="First name or full name"') +
      // Renaming here only fits the single starter workspace; later ones use Edit workspace.
      (S.projects.length === 1
        ? field('Your first workspace', 'welcomeSpace', p.name, 'maxlength="54" placeholder="Name your project"')
        : '') +
      '</div>' +
      '<ul class="welcomeApps">' +
      appViews
        .map((id) => '<li><img src="assets/' + id + '.svg" alt=""><span><b>' + names[id] + '</b>' + esc(welcomeApps[id]()) + '</span></li>')
        .join('') +
      '</ul>' +
      '<p class="welcomeStep"><b>First step</b> ' +
      (focusedApp ? 'Choose Show all apps in the Jarv menu, then open Coding Station. ' : '') +
      (!mac
        ? 'In Coding Station, choose Play demo to watch sample replies. The Mac app runs real agents in your project folder.'
        : (agents.some((k) => binaries[k])
            ? 'In Coding Station, choose your project folder on the Claude Code or Codex pane, then Start.'
            : 'In Coding Station, choose Set up to find your installed Claude Code or Codex, then choose your project folder and Start.') +
          ' Agents start in review mode (Claude in plan mode, Codex in a read-only sandbox) until you choose an editor.') +
      '</p>' +
      '<p class="subtext">Search (' + mod + ' K) for “Getting started” to open this again, or “Keyboard shortcuts” for the keys.</p>',
    [
      [
        'Get started',
        () => {
          const name = $('#welcomeName', body).value.trim(),
            space = $('#welcomeSpace', body)?.value.trim();
          if (space && space !== p.name) {
            if (uniqueName(space, p.id) !== space) throw Error('There is already a workspace with that name.');
            p.name = space;
          }
          S.name = name;
          hideSheet();
          person();
          if (S.area === 'station') chrome();
          else goArea(S.area);
          refreshAssist();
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
    ['Coding Station', () => goArea('station'), 'shell', keyHint.station],
    ['Jarvis', () => goArea('jarvis', 'command'), 'atom', keyHint.jarvis || mod + ' J'],
    ['Weekly planner', showPlanner, 'calendar'],
    ['Health', () => goArea('health'), 'pulse', keyHint.health],
    ['Market Desk', () => goArea('markets'), 'market', keyHint.markets],
    ['Creator Studio', () => goArea('creator'), 'creator', keyHint.creator],
    ['App shortcuts', appShortcuts, 'grid'],
    null,
    ['Search', palette, 'search', mod + ' K'],
    ['Connections', connections, 'connection'],
    ['Settings', settings, 'settings', keyHint.settings],
    ['Data and backup', backups, 'download'],
    ['Full screen', full, 'maximize'],
    ['Getting started', welcome, 'info'],
    ['Keyboard shortcuts', help, 'command'],
    ...(mac ? [] : [null, ['Get the Mac app', macGuide, 'laptop']]),
  ]);
}
function openItems() {
  return presented.map((k) => [
    names[k],
    () => reveal(k),
    k,
    [running(proj(), k) ? 'Live' : proj().visible.includes(k) ? '✓' : '', keyHint[k]].filter(Boolean).join('  '),
  ]);
}
function windowMenu(btn) {
  menu(btn, [
    ['Split agents', () => arrange('split'), 'split', keyHint.split],
    ['Cascade agents', () => arrange('overlap'), 'overlap'],
    ['Tile all terminals', () => arrange('grid'), 'grid'],
    ['Zoom current window', () => zoom(), 'maximize'],
    ['Show wallpaper', wallpaper, 'picture'],
    ['Full screen', full, 'maximize'],
    ['Toggle sidebar', toggleSidebar, 'sidebar', mod + ' B'],
    null,
    ...openItems(),
  ]);
}
// One place for every shortcut shown in menus, Command-K and the shortcut list.
const keyHint = {
  split: '⌥0', claude: '⌥1', codex: '⌥2', activity: '⌥3', floor: '⌥4', next: '⌥5', notes: '⌥6', tasks: '⌥7', prompts: '⌥8', pulls: '⌥9',
  ...(mac ? { station: '⌘1', jarvis: '⌘2', health: '⌘3', markets: '⌘4', creator: '⌘5', task: '⌘N', prompt: '⌘L', settings: '⌘,' } : {}),
};
// The last things opened here, by id. Kept in memory only.
let recentPicks = [];
function paletteRows() {
  const today = dayKey(),
    due = Floor.waiting(watch),
    flagged = new Set(due.map((f) => f.key)),
    row = (id, text, run, icon, cat = '', also = '', group = '') => ({ id, text, run, icon, cat, also, group }),
    agent = (key, cat, group) => {
      const { p, k } = floorDesk(key);
      return p && row('agent' + key, names[k] + ' · ' + p.name, () => floorOpen(key), k, cat, 'agent session', group);
    },
    tasks = openTasks();
  return [
    ...due.map((f) => agent(f.key, Floor.why(f), 'To check')),
    ...[...sessionMap.values()]
      .filter((s) => s.live && !flagged.has(s.p.id + ':' + s.k))
      .map((s) => agent(s.p.id + ':' + s.k, 'Running', 'Running')),
    ...tasks.map(([t, p]) =>
      row('task' + t.id, t.title, () => taskDialog(t, p), 'tasks', !t.due ? 'Task' : t.due < today ? 'Overdue' : taskWhen(t), 'task', t.due && t.due <= today ? 'Due' : '')
    ),
    row('new-task', 'New task', () => taskDialog(), 'plus', keyHint.task || 'Jarvis', 'add todo reminder', 'Actions'),
    row('brief', 'Daily brief', showPriorities, 'sun', 'Jarvis', 'today morning priorities', 'Actions'),
    row('pair', 'Pair agents', () => pairAgents(), 'swap', 'Coding Station', 'both start', 'Actions'),
    ...agents.filter((k) => !running(proj(), k)).map((k) => row('start-' + k, 'Start ' + names[k], () => launchDialog(proj(), [k]), k, proj().name, 'run launch new session', 'Actions')),
    ...(resumable().length ? [row('resume', 'Start last time’s agents', resumeDialog, 'play', 'Agents', 'resume continue', 'Actions')] : []),
    ...S.projects.map((p) => row('ws' + p.id, p.name, () => switchWorkspace(p.id), p.hue, p === proj() ? 'Current workspace' : 'Workspace', 'project repo')),
    row('station', 'Coding Station', () => goArea('station'), 'shell', keyHint.station || 'App', 'agents terminal'),
    row('jarvis', 'Jarvis', () => goArea('jarvis', 'command'), 'atom', keyHint.jarvis || 'App', 'ask assistant'),
    row('planner', 'Planner', showPlanner, 'calendar', 'Jarvis', 'calendar week agenda habits goals journal'),
    row('memory', 'Memory & routines', () => goArea('jarvis', 'memory'), 'layers', 'Jarvis', 'remember notes'),
    row('health', 'Health', () => goArea('health'), 'pulse', keyHint.health || 'App', 'fitness sleep steps'),
    row('markets', 'Market Desk', () => goArea('markets'), 'market', keyHint.markets || 'App', 'stocks watchlist yields'),
    row('creator', 'Creator Studio', () => goArea('creator'), 'creator', keyHint.creator || 'App', 'posts reels photos instagram tiktok'),
    row('find-time', 'Find time', () => suggestTime(), 'timer', 'Jarvis', 'schedule focus block slot'),
    row('log-day', 'Log a day', () => (goArea('health'), logDay(dayKey())), 'pulse', 'Health', 'steps sleep workout'),
    row('review', 'Weekly review', () => askJarvis('weekly review'), 'receipt', 'Jarvis', 'report progress'),
    row('wrap', 'Wrap up my day', () => askJarvis('Wrap up my day'), 'moon', 'Jarvis', 'evening end of day tomorrow good night'),
    row('next', 'Next agent to check', jumpNext, 'bell', keyHint.next, 'attention waiting'),
    row('new-ws', 'New workspace', () => projectDialog(), 'plus', 'Coding Station', 'project add repo folder'),
    ...presented.map((k) => row('win-' + k, names[k], () => reveal(k), k, keyHint[k] || 'Window', { pulls: 'pr github', activity: 'agents running' }[k] || '')),
    row('split', 'Split agents', () => (goArea('station'), arrange('split')), 'split', keyHint.split, 'layout side'),
    row('tile', 'Tile all terminals', () => (goArea('station'), arrange('grid')), 'grid', 'Layout', 'grid'),
    row('settings', 'Settings', settings, 'settings', keyHint.settings || 'App', 'preferences wallpaper theme dark night font opacity name'),
    row('agent-alerts', 'Agent alerts', agentAlertSettings, 'bell', 'Settings', 'notifications sound'),
    row('brief-alerts', 'Briefing and task alerts', alertSettings, 'timer', 'Settings', 'notifications reminder'),
    row('voice', 'Voice settings', voiceSettings, 'dictation', 'Settings', 'speech hey jarvis microphone'),
    row('connections', 'Connections', connections, 'connection', 'Settings', 'calendar github daybook setup'),
    row('backup', 'Data and backup', backups, 'download', 'Settings', 'export restore import back up'),
    row('tools', mac ? 'Coding tools' : 'Get the Mac app', mac ? agentSettings : macGuide, 'laptop', 'Settings', 'cli claude codex path install'),
    row('keys', 'Keyboard shortcuts', help, 'command', 'Help', 'windows'),
    row('welcome', 'Getting started', welcome, 'info', 'Help', 'welcome first run onboarding name'),
    row('shortcuts', 'App shortcuts', appShortcuts, 'grid', 'Help', 'dock icons'),
    ...S.plan.routines.map((r) => row('routine' + r.id, r.title, () => askJarvis('run ' + r.title), 'bolt', 'Routine')),
    ...S.projects.flatMap((p) => p.prompts.map((d) => row('prompt' + p.id + d.target + d.text, d.text, () => stageText(d.text, d.target, p), 'bookmark', 'Prompt'))),
  ].filter(Boolean);
}
// Before typing: what needs you, what runs, where you were, what's due, then actions and places.
function paletteHome(rows) {
  const used = new Set(),
    take = (group, list, n) =>
      list
        .filter((r) => r && !used.has(r.id))
        .slice(0, n)
        .map((r) => (used.add(r.id), { ...r, group }));
  return [
    ...take('To check', rows.filter((r) => r.group === 'To check'), 5),
    ...take('Running', rows.filter((r) => r.group === 'Running'), 4),
    ...take('Recent', recentPicks.map((id) => rows.find((r) => r.id === id && id !== 'ws' + S.current)), 4),
    ...take('Due', rows.filter((r) => r.group === 'Due'), 3),
    ...take('Actions', rows.filter((r) => r.group === 'Actions'), 6),
    ...take('Go to', rows.filter((r) => !r.group && !/^(?:task|prompt|routine)/.test(r.id)), 60),
  ];
}
function palette() {
  const rows = paletteRows();
  const body = sheet(
    'Find in Jarv',
    '<input autofocus id="find" type="search" class="edit" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-label="Find commands" placeholder="Search apps, projects, tasks, and prompts…"><div id="paletteList" role="listbox" tabindex="-1" aria-label="Results"></div>'
  );
  $('#sheet').classList.add('palette');
  // Out of sight here, so out of the Tab order too. Escape closes it.
  $('.sheetTitle button').hidden = true;
  // The close button is hidden here, so a click outside closes it too.
  // Dragging a selection out of the field is not a click outside.
  let pressed = false;
  $('#sheet').onpointerdown = (e) => {
    pressed = e.target === $('#sheet');
  };
  $('#sheet').onclick = (e) => {
    if (pressed && e.target === $('#sheet')) hideSheet();
  };
  const field = $('#find', body),
    list = $('#paletteList', body);
  let i = 0;
  const highlightChoice = () => {
    $$('button', list).forEach((x, index) => {
      x.classList.toggle('cur', index === i);
      x.setAttribute('aria-selected', String(index === i));
    });
    field.setAttribute('aria-activedescendant', $('.cur', list)?.id || '');
    // The first row also shows its heading.
    if (i) $$('button', list)[i]?.scrollIntoView({ block: 'nearest' });
    else list.scrollTop = 0;
  };
  const draw = () => {
    list.replaceChildren();
    i = 0;
    const typed = field.value.trim();
    let heading = '',
      box = list;
    for (const r of typed ? paletteSearch(rows, typed, recentPicks) : paletteHome(rows)) {
      if (!typed && r.group !== heading) {
        heading = r.group;
        box = make('div', { role: 'group', 'aria-label': heading }, '<div class="mhead" aria-hidden="true">' + esc(heading) + '</div>');
        list.append(box);
      }
      const b = make(
        'button',
        { class: 'mitem', role: 'option', id: 'hit' + $$('button', list).length, tabindex: -1 },
        (typeof r.icon === 'number' ? chip(r.icon) : ico(r.icon)) +
          '<span class="trunc">' +
          esc(r.text.slice(0, 200)) +
          '</span><span class="cat">' +
          esc(r.cat) +
          '</span>'
      );
      b.onclick = () => {
        recentPicks = [r.id, ...recentPicks.filter((id) => id !== r.id)].slice(0, 8);
        hideSheet();
        attempt(r.run);
      };
      box.append(b);
    }
    if (!list.childElementCount)
      list.innerHTML = '<div class="emptyState">' + ico('search') + '<h3>No results</h3><p>Try an app, a workspace or a task title.</p></div>';
    highlightChoice();
  };
  field.oninput = draw;
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && !composing(e)) {
      e.preventDefault();
      $$('button', list)[i]?.click();
    }
    const n = $$('button', list).length;
    if (/Arrow(Down|Up)/.test(e.key) && n) {
      e.preventDefault();
      i = (i + n + (e.key === 'ArrowDown' ? 1 : -1)) % n;
      highlightChoice();
    }
  };
  draw();
}
function register() {
  on('#brand', appMenu);
  on('#search', palette);
  on('#newWs', () => projectDialog());
  on('#projectMenu', (btn) =>
    menu(btn, [
      ['New workspace…', () => projectDialog(), 'plus'],
      ['Choose folder…', () => chooseFolder(proj()), 'folder'],
      ['Edit workspace…', () => projectDialog(proj()), 'pencil'],
      null,
      ...S.projects.map((p) => [p.name, () => switchWorkspace(p.id), p.hue, S.current === p.id ? '✓' : '']),
    ])
  );
  on('#windowMenu', windowMenu);
  on('#helpMenu', (btn) =>
    menu(btn, [
      ['Getting started', welcome, 'info'],
      ['Keyboard and windows', help, 'command'],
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
  // Pages and messages leave room for the alert card while it shows.
  new MutationObserver(() => document.body.classList.toggle('cardUp', !!$('#agentNotices').childElementCount)).observe($('#agentNotices'), { childList: true });
  for (const b of $$('[data-space]'))
    b.onclick = () => goArea(b.dataset.space, b.dataset.space === 'jarvis' ? 'command' : undefined);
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
    if (e.key === 'Enter' && !e.shiftKey && !composing(e)) {
      e.preventDefault();
      // A Return still held from choosing a prompt or a button must not paste into agents.
      if (!e.repeat) attempt(composerSubmit);
    }
  };
  $('#composer').onsubmit = (e) => {
    e.preventDefault();
    attempt(composerSubmit);
  };
  $('#sheet').onclose = () => {
    armWake();
    settleFocus();
  };
  window.addEventListener('resize', () => {
    closeMenu(true);
    drawComposer();
    layout();
    placeNotice();
  });
  const ro = new ResizeObserver(() => (layout(), placeNotice()));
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
      if (composing(e) || $('#sheet').open) return;
      if (
        e.key === 'Escape' &&
        (menuButton || (commandCapture && !(commandCapture.wake && e.target.id === 'asktext' && (lastReply || e.target.value))) || speaking || document.body.matches('.art-only,.drawer'))
      ) {
        closeMenu(true);
        hideArt();
        closeDrawer();
        endVoice();
        settleFocus();
        e.preventDefault();
        return;
      }
      if (mac && e.metaKey && !e.ctrlKey && !e.altKey) {
        const app = !e.shiftKey && /^Digit[1-5]$/.test(e.code) && appViews[e.code.slice(-1) - 1];
        const step = e.shiftKey && { BracketLeft: -1, BracketRight: 1 }[e.code];
        const go = app
          ? () => goArea(app, app === 'jarvis' ? 'command' : undefined)
          : step
            ? () => stepWorkspace(step)
            : !e.shiftKey && { l: focusPrompt, n: () => taskDialog(), ',': settings }[e.key.toLowerCase()];
        if (go) {
          e.preventDefault();
          e.stopPropagation();
          closeMenu();
          if (!e.repeat || step) attempt(go);
          return;
        }
      }
      if (!menuButton && ['ArrowDown', 'ArrowUp'].includes(e.key) && e.target.matches?.('[aria-haspopup="menu"]')) {
        e.preventDefault();
        e.target.click();
        return;
      }
      if ((systemMac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey) {
        const act = {
          k: palette,
          j: summonJarvis,
          b: S.area === 'station' ? toggleSidebar : null,
        }[e.key.toLowerCase()];
        if (act) {
          e.preventDefault();
          e.stopPropagation();
          act();
          return;
        }
      }
      // Option 6 to 9 type symbols such as • in a text field, so they open tools only from elsewhere.
      const typingText = e.target.matches?.('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea') && !e.target.matches('.xterm-helper-textarea');
      if (optionSymbol(e) && (typingText || e.target.matches?.('.xterm-helper-textarea'))) return;
      if (e.altKey && !e.metaKey && !e.ctrlKey && (typingText ? /^Digit[0-5]$/ : /^Digit[0-9]$/).test(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        const key = Number(e.code.slice(-1));
        if (key === 5) return jumpNext();
        if (S.area !== 'station') goArea('station');
        if (key === 0) arrange('split');
        else {
          reveal(['', 'claude', 'codex', 'activity', 'floor', '', 'notes', 'tasks', 'prompts', 'pulls'][key]);
          if (key === 4) floorFocus();
        }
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
  if (e.kind === 'pulse') watchAgents();
  if (e.kind === 'focus') {
    appActive = !!e.on;
    if (appActive) lastInput = Date.now();
  }
  if (e.kind === 'agent') return openAlert(e.ref);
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
  await initStorage();
  // A new install has nothing saved yet: on the Mac the boot data is empty; in a browser the store
  // creates the desktop under its Web Lock (newBrowserDesktop). Never over saved or locked data.
  const newInstall = !storageLocked && (mac ? !lastData : newBrowserDesktop);
  register();
  theme(S.night);
  person();
  initTimer();
  document.body.classList.toggle('folded', S.fold);
  if (!openView(mac ? nativeEntry : location.hash.slice(1))) goArea(S.area);
  // A single-app window (a Dock shortcut) can't reach Coding Station, so the welcome waits for the
  // main window. The startup save above must have gone through too.
  if (newInstall && !focusedApp && !storageLocked) welcome();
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
    // Priorities change with the clock too.
    if (S.area === 'jarvis' && assistantPage === 'command' && !document.hidden && !$('#sheet').open) updateDeck();
  }, 60000);
  if (mac)
    await attempt(async () => {
      const init = await api('ready');
      appleAI = init.intelligence;
      alertsOn = init.alerts;
      agentAlerts = init.agentAlerts || agentAlerts;
      appActive = init.active !== false;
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
