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
          ['Jump to the prompt bar', '⌘ L'],
          ['New task', '⌘ N'],
          ['Switch apps', '⌘ 1 – 5'],
          ['Previous or next workspace', '⇧⌘ [  ]'],
        ]
      : []),
    ['Open Jarvis', mod + ' J'],
    ['Show or hide sidebar', mod + ' B'],
    ['Split agents', '⌥ 0'],
    ['Focus Claude Code', '⌥ 1'],
    ['Focus Codex', '⌥ 2'],
    ['All sessions', '⌥ 3'],
    ['Agent floor', '⌥ 4'],
    ['Next agent to check', '⌥ 5'],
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
    ['Keyboard shortcuts', help, 'command'],
    ...(mac ? [] : [null, ['Get the Mac app', macGuide, 'laptop']]),
  ]);
}
function openItems() {
  return presented.map((k) => [
    names[k],
    () => reveal(k),
    k,
    running(proj(), k) ? 'Live' : proj().visible.includes(k) ? '✓' : '',
  ]);
}
function windowMenu(btn) {
  menu(btn, [
    ['Split agents', () => arrange('split'), 'split', '⌥ 0'],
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
    ['Next agent to check', jumpNext, 'bell', '⌥5'],
    ['Agent alerts', agentAlertSettings, 'bell', 'Settings'],
    ['Daily brief', showPriorities, 'sun', 'Jarvis'],
    ['New task', () => taskDialog(), 'plus', 'Jarvis'],
    ['Find time', () => suggestTime(), 'timer', 'Jarvis'],
    ['Weekly review', () => askJarvis('weekly review'), 'receipt', 'Jarvis'],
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
    ...(resumable().length ? [['Start last time’s agents', resumeDialog, 'play', 'Agents']] : []),
    ['Connections', connections, 'connection', 'Setup'],
    ['Settings', settings, 'settings', 'App'],
    ['Keyboard shortcuts', help, 'command', 'Help'],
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
    '<input autofocus id="find" type="search" class="edit" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-label="Find commands" placeholder="Search apps, projects, tasks, and prompts…"><div id="paletteList" role="listbox" aria-label="Results"></div>'
  );
  $('#sheet').classList.add('palette');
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
  const rank = (text) => {
    const q = field.value.trim().toLowerCase(),
      t = text.toLowerCase();
    return t.startsWith(q) ? 0 : t.includes(' ' + q) ? 1 : 2;
  };
  let i = 0;
  const highlightChoice = () => {
    $$('button', list).forEach((x, index) => {
      x.classList.toggle('cur', index === i);
      x.setAttribute('aria-selected', String(index === i));
    });
    field.setAttribute('aria-activedescendant', $('.cur', list)?.id || '');
    list.children[i]?.scrollIntoView({ block: 'nearest' });
  };
  const draw = () => {
    list.replaceChildren();
    i = 0;
    for (const [text, fn, icon, cat] of rows
      .filter((r) => matchesQuery(r[0], field.value))
      .sort((a, b) => rank(a[0]) - rank(b[0]))
      .slice(0, 55)) {
      const b = make(
        'button',
        { class: 'mitem', role: 'option', id: 'hit' + list.childElementCount, tabindex: -1 },
        (typeof icon === 'number' ? chip(icon) : ico(icon)) +
          '<span class="trunc">' +
          esc(text) +
          '</span><span class="cat">' +
          cat +
          '</span>'
      );
      b.onclick = () => {
        hideSheet();
        attempt(fn);
      };
      list.append(b);
    }
    if (!list.childElementCount)
      list.innerHTML = '<div class="emptyState">' + ico('search') + '<h3>No results</h3><p>Try an app, a workspace or a task title.</p></div>';
    highlightChoice();
  };
  field.oninput = draw;
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      $$('button', list)[i]?.click();
    }
    if (/Arrow(Down|Up)/.test(e.key) && list.children.length) {
      e.preventDefault();
      i = (i + list.children.length + (e.key === 'ArrowDown' ? 1 : -1)) % list.children.length;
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
      ['Rename workspace', () => projectDialog(proj()), 'pencil'],
      null,
      ...S.projects.map((p) => [p.name, () => switchWorkspace(p.id), p.hue, S.current === p.id ? '✓' : '']),
    ])
  );
  on('#windowMenu', windowMenu);
  on('#helpMenu', (btn) =>
    menu(btn, [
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
  on('#profile', settings);
  on('#preferences', settings);
  on('#recover', () => arrange('split'));
  on('#addWin', (btn) =>
    menu(btn, [...openItems(), null, ['Tile all terminals', () => arrange('grid'), 'grid']])
  );
  for (const b of $$('[data-layout]')) b.onclick = () => arrange(b.dataset.layout);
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
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      attempt(composerSubmit);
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
            : !e.shiftKey && { l: focusPrompt, n: () => taskDialog() }[e.key.toLowerCase()];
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
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[0-5]$/.test(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        const key = Number(e.code.slice(-1));
        if (key === 5) return jumpNext();
        if (S.area !== 'station') goArea('station');
        if (key === 0) arrange('split');
        else {
          reveal(['claude', 'codex', 'activity', 'floor'][key - 1]);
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
  register();
  theme(S.night);
  person();
  initTimer();
  document.body.classList.toggle('folded', S.fold);
  if (!openView(mac ? nativeEntry : location.hash.slice(1))) goArea(S.area);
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
