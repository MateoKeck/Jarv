'use strict';
let assistantPage = 'command',
  assistantDraft = '',
  lastReply = null,
  currentRun = 0,
  thinking = false;
let daybookOn = false,
  daybookModel = false,
  appleAI = false,
  localHistory = [];
let speakOn = true,
  speaking = false,
  voiceRun = 0,
  commandCapture = null,
  agreedToVoice = false,
  wakeOn = false,
  wakeTimer;
const givenName = () => S.name.trim().split(/\s+/)[0];
// Without a name set (a new install), the greeting stays general instead of "Good morning, ."
const greet = () =>
  'Good ' +
  (new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening') +
  (givenName() ? ', ' + givenName() : '') +
  '.';
const appointments = () => agenda.filter((e) => e.end > Date.now());
function eventInfo(e) {
  if (e.allDay) return 'All day';
  if (e.start <= Date.now() && e.end > Date.now()) return 'Now';
  return displayTime(new Date(e.start));
}
function eventDay(e) {
  return dayKey(new Date(e.start));
}
async function loadCalendar(prompt = true) {
  if (!mac) return macGuide();
  try {
    agenda = await api('calendar', { prompt });
    calendarOn = true;
    if (!Array.isArray(agenda)) throw Error('Unable to read calendars.');
    calendarReadAt = Date.now();
    if (['command', 'brief'].includes(assistantPage)) refreshAssist();
  } catch (err) {
    calendarOn = false;
    agenda = [];
    if (['command', 'brief'].includes(assistantPage)) refreshAssist();
    throw err;
  }
}
function agendaReport() {
  if (!calendarOn)
    return 'Calendar is disconnected. Use Connections on the Mac to include calendars synced with Apple Calendar.';
  const upcoming = appointments();
  if (!upcoming.length) return 'No upcoming events on your connected calendars in the next seven days.';
  return upcoming
    .slice(0, 12)
    .map((e) => displayDay(eventDay(e)) + ' · ' + eventInfo(e) + ' · ' + e.title)
    .join('\n');
}
function openTasks() {
  return allTasks()
    .filter(([t]) => !t.done)
    .sort(([a], [b]) => taskOrder(a, b));
}
function brief() {
  const today = dayKey();
  const open = openTasks(),
    overdue = open.filter(([t]) => t.due && t.due < today),
    due = open.filter(([t]) => t.due === today);
  const next = appointments().filter((e) => eventDay(e) <= today);
  const bits = [greet()];
  if (!calendarOn) bits.push('Your calendar isn’t connected.');
  else if (next.length) {
    bits.push(
      next
        .slice(0, 3)
        .map((e) => eventInfo(e) + ' · ' + e.title)
        .join('\n')
    );
    const timed = next.filter((e) => !e.allDay);
    if (timed.some((e, i) => i && e.start < timed[i - 1].end))
      bits.push('Two calendar events overlap today.');
  } else bits.push('No more events today.');
  bits.push(
    overdue.length +
      (overdue.length === 1 ? ' overdue task and ' : ' overdue tasks and ') +
      due.length +
      ' due today.'
  );
  const posts = Creator.briefPlans(S.posts, today).length;
  if (posts)
    bits.push('Check Creator Studio for ' + posts + ' posting reminder' + (posts === 1 ? '.' : 's.'));
  if (open.length) {
    const [t, p] = open[0];
    bits.push(
      'First open task' +
        (p ? ' in ' + p.name : '') +
        ' — ' +
        t.title +
        (t.due ? ' (' + taskWhen(t) + ')' : '') +
        '.'
    );
  }
  const habits = S.plan.habits.filter((h) => !h.days.includes(today));
  if (habits.length)
    bits.push(
      'Still to check in — ' +
        habits
          .slice(0, 4)
          .map((h) => h.title)
          .join(', ') +
        '.'
    );
  const live = [...sessionMap.values()].filter((s) => s.live).length;
  const waiting = floorQueue.length;
  if (waiting)
    bits.push(
      (waiting === 1 ? '1 agent needs you: ' : waiting + ' agents need you, first ') +
        deskName(floorQueue[0].key) +
        '.'
    );
  if (live) bits.push(live + ' terminal sessions running.');
  return bits.join('\n');
}
// "Wrap up my day": what is still running or waiting, what is left today and what tomorrow
// holds. Agent rows use the floor's own labels, like "What did I miss?".
function wrapReport() {
  const today = dayKey(),
    tomorrow = shiftDay(today, 1),
    open = openTasks(),
    rows = mac ? agentRoster() : [],
    lines = rows.length ? Floor.digest(rows, deskName, (t) => displayTime(new Date(t)), Date.now()) : [];
  return dayWrap({
    headline: lines[0] || '',
    agents: lines.slice(1),
    left: open
      .filter(([t]) => t.due && t.due <= today)
      .map(([t, p]) => ({
        title: t.title,
        note: [p?.name, t.due < today ? 'Overdue' : t.time ? taskClock(t) : ''].filter(Boolean).join(' · '),
      })),
    // Timed tasks first, in clock order, then the ones with no time.
    tomorrow: open
      .filter(([t]) => t.due === tomorrow)
      .sort(([a], [b]) => !a.time - !b.time)
      .map(([t]) => ({ title: t.title, when: t.time ? taskClock(t) : '' })),
    events: calendarOn
      ? appointments()
          .filter((e) => eventDay(e) === tomorrow)
          .map((e) => eventInfo(e) + ' ' + e.title)
      : null,
    habits: S.plan.habits.filter((h) => h.start <= today && !h.days.includes(today)).map((h) => h.title),
  });
}
async function connections() {
  const opts = mac
    ? [
        [
          'calendar',
          'Apple Calendar',
          calendarOn ? 'Reading synced calendars' : 'Optional · events for the next 7 days',
          calendarOn ? 'Disconnect' : 'Connect',
          async () => {
            if (calendarOn) {
              await api('calendarOff');
              agenda = [];
              calendarOn = false;
              eraseReply();
              refreshAssist();
              return connections();
            }
            const b = ask(
              'Include your calendars?',
              'macOS asks for full calendar access so Jarv can read events. Jarv displays titles and times from all synced calendars. It does not edit events or send them to coding agents.',
              'Connect',
              async () => {
                await loadCalendar(true);
                await connections();
              }
            );
            return b;
          },
        ],
        [
          'atom',
          'Apple Intelligence',
          appleAI
            ? 'On-device answers available'
            : 'Requires a supported Mac, macOS 26 or later, and the matching SDK',
          'Check',
          async () => {
            appleAI = await api('intelligence');
            refreshAssist();
            connections();
          },
        ],
        [
          'studio',
          'Daybook',
          daybookOn
            ? 'Connected' + (daybookModel ? ' · model enabled' : ' · built-in tools')
            : 'Optional · the Daybook assistant app on this Mac (port 8765)',
          daybookOn ? 'Disconnect' : 'Connect',
          async () => {
            if (daybookOn) {
              await api('daybook', { type: 'off' });
              daybookOn = false;
              eraseReply();
            } else {
              const s = await api('daybook', { type: 'status' });
              daybookOn = true;
              daybookModel = !!s.model;
            }
            refreshAssist();
            connections();
          },
        ],
        ['shell', 'Coding tools', 'Claude Code, Codex and CodeRabbit', 'Manage', agentSettings],
        [
          'pulls',
          'GitHub',
          'Open pull requests · one repository per workspace',
          'Manage',
          () => linkGitHub(proj()),
        ],
        [
          'timer',
          'Briefing and task alerts',
          alertsOn ? 'Mac notifications enabled' : 'In-app cues only',
          'Manage',
          alertSettings,
        ],
      ]
    : [
        [
          'monitor',
          'Mac features',
          'Live terminals, Apple Calendar, optional Apple Intelligence and Daybook',
          'Setup',
          macGuide,
        ],
        ['timer', 'Briefing and task alerts', 'Cues while this page is open', 'Manage', alertSettings],
      ];
  opts.push([
    'dictation',
    'Voice',
    mac ? 'On-device recognition and wake phrase' : 'Tap to talk in a supported browser',
    'Manage',
    voiceSettings,
  ]);
  opts.push(['phone', 'Health', 'Import daily summaries or log a day', 'Setup', healthConnect]);
  // Which rows report a live connection (green dot), which are off (hollow) and which are settings.
  const live = {
    'Apple Calendar': calendarOn,
    'Apple Intelligence': appleAI,
    Daybook: daybookOn,
    'Briefing and task alerts': mac ? alertsOn : null,
  };
  const count = Object.values(live).filter(Boolean).length;
  const b = sheet(
    'Connections',
    '<p class="provSummary">' +
      (mac
        ? count
          ? count + (count === 1 ? ' source connected. ' : ' sources connected. ')
          : 'Nothing connected yet. '
        : '') +
      'Built-in commands, the planner and memory work without any of these.</p>' +
      '<div class="integrations"></div>' +
      (mac
        ? '<p class="subtext">Daybook must be running locally on this Mac. Connect only if you recognize the service. Disconnecting Calendar stops reads here. Revoke OS access in System Settings.</p>'
        : ''),
    [done]
  );
  const root = $('.integrations', b);
  for (const [sym, title, status, name, action] of opts) {
    const state = live[title];
    const row = make(
      'div',
      { class: 'provider' + (state === true ? ' on' : state === false ? ' off' : '') },
      '<span class="provIcon">' +
        ico(sym) +
        '</span><div><b>' +
        title +
        '</b><small>' +
        esc(status) +
        '</small></div><button class="secondary">' +
        name +
        '</button>'
    );
    on(
      'button',
      async (e) => {
        e.disabled = true;
        try {
          await action();
        } finally {
          e.disabled = false;
        }
      },
      row
    );
    root.append(row);
  }
}
function openDaybook() {
  return api('link', { target: 'daybook' });
}
function daybookTurn(text = '') {
  if (!mac) return macGuide();
  if (!daybookOn) return connections();
  const body = sheet(
    'Ask Daybook',
    '<p>Send just this message to your existing Daybook conversation on this Mac. Daybook may store the request and use its connected services. Review any approvals there.</p>' +
      '<textarea autofocus id="daybookDraft" class="edit" aria-label="Message for Daybook" maxlength="4000"></textarea>',
    [
      cancel,
      [
        'Send to Daybook',
        async () => {
          const message = $('textarea', body).value.trim();
          if (!message || message.length > 4000) throw Error('Enter a message of at most 4,000 characters.');
          hideSheet();
          goArea('jarvis', 'command');
          const id = beginRun(message, true);
          try {
            const result = await api('daybook', { type: 'send', text: message });
            if (id === currentRun)
              showReply(message, result.spoken || 'See your conversation in Daybook.', false, [
                'Open Daybook',
                openDaybook,
              ]);
            else toast('Daybook received a reply. Open Daybook to review it.');
          } catch (e) {
            if (id === currentRun)
              showReply(message, String(e.message || e) + ' Check Daybook before trying again.');
          }
        },
        'primary',
      ],
    ]
  );
  $('textarea', body).value = text.slice(0, 4000);
}
function refreshAssist() {
  if (S.area !== 'jarvis') return;
  if (assistantPage === 'command') updateDeck();
  if (assistantPage === 'brief') drawBrief();
  if (assistantPage === 'planner') renderPlanner($('#planPage'));
  if (assistantPage === 'memory') memoryPage($('#memoryPage'));
}
function renderAssist() {
  const root = $('#assistantSpace'),
    isCommand = assistantPage === 'command';
  root.className = 'altspace ' + (isCommand ? 'command' : 'life');
  root.innerHTML =
    '<div class="subheader"><nav class="viewlinks" aria-label="Jarvis views">' +
    [
      ['command', 'Command', 'atom'],
      ['brief', 'Brief', 'sun'],
      ['planner', 'Planner', 'calendar'],
      ['memory', 'Memory', 'layers'],
    ]
      .map(
        ([id, name, sym]) =>
          '<button data-page="' +
          id +
          '" class="' +
          (assistantPage === id ? 'chosen' : '') +
          '">' +
          ico(sym) +
          name +
          '</button>'
      )
      .join('') +
    '</nav><button class="mutelink links-app" title="Connections">' +
    ico('connection') +
    '<span>Connections</span></button></div>';
  on('.links-app', connections, root);
  $$('[data-page]', root).forEach((b) => (b.onclick = () => goArea('jarvis', b.dataset.page)));
  if (!isCommand) {
    const sec = make('main', {
      class: 'dashboard',
      id: { planner: 'planPage', memory: 'memoryPage', brief: 'briefPage' }[assistantPage],
    });
    root.append(sec);
    refreshAssist();
    if (assistantPage === 'brief') attempt(() => checkBrief());
    return;
  }
  const deck = make('main', { id: 'deck' });
  deck.innerHTML =
    '<header id="greeting"><h1>JARVIS</h1><p></p></header>' +
    '<section class="hudpane left" aria-label="Today"></section>' +
    '<section id="centerField"><button id="orbButton" title="Talk to Jarvis" aria-label="Talk to Jarvis"><canvas id="core" aria-hidden="true"></canvas></button>' +
    '<div id="coreStatus" aria-live="polite"></div></section>' +
    '<section class="hudpane right" aria-label="Agents and shortcuts"></section>' +
    '<div id="answer" hidden></div>' +
    '<div class="voicebar"><nav class="starters" aria-label="Suggestions"></nav>' +
    '<form id="askbar"><button type="button" id="talk" class="iconbutton"></button><input id="asktext" placeholder="Ask Jarvis…" autocomplete="off" aria-label="Ask Jarvis" maxlength="4000">' +
    iconbtn('audio', 'Voice settings', 'voicebuttons') +
    '<button id="askbtn" type="submit" class="primary">Ask</button></form>' +
    '<div class="voicefoot"><button id="capabilities">What can I ask?</button><span></span><button id="speaker"></button></div>' +
    '</div>';
  root.append(deck);
  $('#asktext').value = assistantDraft;
  $('#asktext').oninput = (e) => {
    assistantDraft = e.target.value;
    if (commandCapture) stopCapture();
    syncStarters();
  };
  // A Return held down elsewhere (the commands sheet, a reply button) must not run the draft.
  $('#asktext').onkeydown = (e) => {
    if (e.key === 'Enter' && (imeEnter(e) || (e.repeat && enterFrom !== e.target))) e.preventDefault();
  };
  $('#askbar').onsubmit = (e) => {
    e.preventDefault();
    if (!assistantDraft.trim()) return showCommands();
    attempt(() => askJarvis(assistantDraft));
  };
  on('#orbButton', () => captureToggle('jarvis'));
  on('#talk', () => captureToggle('jarvis'));
  on('#capabilities', showCommands);
  on('.voicebuttons', voiceSettings);
  on('#speaker', toggleVoice);
  reactor.start($('#core'));
  updateDeck();
  renderReply();
  captureUI();
}
function updateDeck() {
  if (!$('#deck')) return;
  setText('#greeting p', greet());
  const left = $('.hudpane.left'),
    right = $('.hudpane.right'),
    today = dayKey();
  const top = appointments().slice(0, 2);
  const open = openTasks(),
    items = open.slice(0, 2);
  left.innerHTML =
    '<article class="hudtile"><header>' +
    ico('calendar') +
    'Agenda' +
    iconbtn('more', 'Agenda options', 'a-options') +
    '</header>' +
    '<h2>' +
    displayDay(today, { weekday: 'long' }) +
    '<small>' +
    displayDay(today, { month: 'long', day: 'numeric' }) +
    '</small></h2>' +
    (calendarOn
      ? top.length
        ? top
            .map(
              (e) =>
                '<button class="appointment"><time>' +
                (eventDay(e) > today ? displayDay(eventDay(e)) + ' · ' : '') +
                esc(eventInfo(e)) +
                '</time><span class="trunc">' +
                esc(e.title) +
                '</span></button>'
            )
            .join('')
        : '<p class="text-small">No upcoming events</p>'
      : '<button class="thinButton plugCal">' + ico('plus') + 'Connect calendar</button>') +
    '</article>' +
    '<article class="hudtile"><header>' +
    ico('tasks') +
    'Priorities' +
    iconbtn('plus', 'New task', 'add-t') +
    '</header>' +
    (items.length
      ? items
          .map(
            ([t, p], i) =>
              '<button class="hudrow twoLine' +
              (t.due && t.due < dayKey() ? ' late' : '') +
              '" data-t="' +
              i +
              '"><span class="trunc">' +
              esc(t.title) +
              '</span><small class="trunc">' +
              esc((p ? p.name : 'Personal') + ' · ' + (dueLabel(t) || 'No date')) +
              '</small></button>'
          )
          .join('')
      : '<p class="text-small">Nothing open. Press + or say “Remind me to…”</p>') +
    '<button class="thinButton toPlan">' +
    ico('grid') +
    'Weekly planner' +
    (open.length > 2 ? '<small>' + (open.length - 2) + ' more</small>' : '') +
    '</button></article>';
  on('.plugCal', connections, left);
  on(
    '.a-options',
    (btn) =>
      menu(btn, [
        ['Upcoming events', () => askJarvis('agenda'), 'calendar'],
        ['Connections', connections, 'connection'],
        ['Set briefing time', alertSettings, 'timer'],
      ]),
    left
  );
  $$('.appointment', left).forEach((b) => (b.onclick = () => attempt(() => askJarvis('calendar'))));
  $$('[data-t]', left).forEach((btn) => (btn.onclick = () => taskDialog(...items[Number(btn.dataset.t)])));
  on('.add-t', () => taskDialog(), left);
  on('.toPlan', showPlanner, left);
  // The Agents tile is drawn by assist.js (drawAgentTile) and kept current every tick.
  right.innerHTML =
    '<article class="hudtile agentTile"></article><article class="hudtile"><header>' +
    ico('bolt') +
    'Quick actions</header>' +
    // From 5 PM the first row is the evening check; the Brief tab stays one click away.
    (evening()
      ? '<button class="hudrow" id="wrapUp">' + ico('moon') + 'Wrap up my day</button>'
      : '<button class="hudrow" id="daily">' + ico('sun') + 'Daily brief</button>') +
    '<button class="hudrow" id="recap">' +
    ico('receipt') +
    'Weekly review</button>' +
    '<button class="hudrow" id="focusRow">' +
    ico('timer') +
    'Focus timer<small class="mono" id="assistTimer">' +
    formatLeft(remaining) +
    '</small></button>' +
    '</article>';
  drawAgentTile();
  on('#daily', showPriorities);
  on('#wrapUp', () => askJarvis('Wrap up my day'));
  on('#recap', () => askJarvis('Weekly review'));
  on('#focusRow', timerMenu);
  drawStarters();
  updateActivity();
  captureUI();
}
const evening = (d = new Date()) => d.getHours() >= 17;
// Suggestions above the ask bar: the next step on a fresh planner, then everyday requests.
function drawStarters() {
  const nav = $('.starters');
  if (!nav) return;
  const list = [
    allTasks().length
      ? ['tasks', 'What’s next?', () => askJarvis('What should I work on next?')]
      : ['plus', 'Add a task', () => taskDialog()],
    ['timer', 'Plan a study block', () => askJarvis('Plan a 50 minute study')],
    evening()
      ? ['moon', 'Wrap up my day', () => askJarvis('Wrap up my day')]
      : S.plan.habits.length
        ? ['sun', 'Morning briefing', () => askJarvis('Give me my morning briefing')]
        : ['reset', 'Track a habit', () => goalDialog('habit')],
  ];
  nav.replaceChildren(
    ...list.map(([sym, label, fn]) => {
      const b = make('button', { type: 'button' }, ico(sym) + esc(label));
      b.onclick = () => attempt(fn);
      return b;
    })
  );
  syncStarters();
}
function syncStarters() {
  const nav = $('.starters');
  if (nav) nav.hidden = !!(lastReply || commandCapture || speaking || thinking || assistantDraft.trim());
}

// Examples grouped the way you plan a day. Selecting one drafts it in the ask bar to edit first.
// {here} and {other} become the person's own workspace names (see exampleText).
const commandGroups = [
  [
    'Your day',
    'sun',
    [
      'Give me my morning briefing',
      'What should I work on next?',
      'What’s on my calendar?',
      'Wrap up my day',
      'What’s due tomorrow?',
      'Weekly review',
    ],
  ],
  [
    'Plan and focus',
    'calendar',
    [
      'Plan a 90 minute study tomorrow',
      'Plan a study block',
      'Find time for a 30 minute workout tomorrow',
      'Remind me to review the pull request tomorrow at 9 am',
      'Remind me in 20 minutes to take a walk',
      'Start a 25 minute focus timer',
    ],
  ],
  [
    'Habits, goals and journal',
    'reset',
    ['Add a habit Read', 'Check off Read', 'Add a goal Ship the first release', 'Journal Today I learned…'],
  ],
  [
    'Memory and routines',
    'layers',
    ['Remember that my best focus time is the morning', 'Recall focus', 'Run deep work'],
  ],
  [
    'Agents and code',
    'activity',
    [
      'Agent status',
      'What needs me?',
      'What did I miss?',
      'What’s still running?',
      'Show the agent floor',
      'Open Codex in {here}',
      'Start both agents in {other}',
      'Tell Codex in {here} to run the tests',
      'Hand off from Claude to Codex',
      'Switch to {other}',
      'Ask both agents to plan a new feature',
      'Pair agents to add a voice shortcut',
      'Check my pull requests',
      'Review my changes',
      'Open CodeRabbit',
      'Open Coding Station',
    ],
  ],
  [
    'Markets',
    'market',
    [
      'Read my market brief',
      'How did NVIDIA do versus SPY?',
      'What is the ten-year Treasury yield?',
      'Quote Bitcoin',
      'Open Market Desk',
    ],
  ],
  ['Health', 'pulse', ['Log a workout', 'How did I sleep?', 'How many steps did I take yesterday?']],
  [
    'Creator and Daybook',
    'creator',
    ['Draft a post', 'Open Creator Studio', 'Ask Daybook to prepare a meeting brief'],
  ],
];
// Each example works as written: workspace names are real ones, and the Daybook example
// (an optional local service) shows only once Daybook is connected. '' leaves a line out.
function exampleText(ex) {
  const here = proj().name,
    other = S.projects.find((p) => p !== proj())?.name;
  if ((/Daybook/.test(ex) && !daybookOn) || (ex === 'Switch to {other}' && !other)) return '';
  return ex.replaceAll('{here}', here).replaceAll('{other}', other || here);
}
function showCommands() {
  const b = sheet(
    'Ask Jarvis',
    '<label class="cmdFind">' +
      ico('search') +
      '<input autofocus id="cmdFilter" type="search" class="edit" placeholder="Filter commands, or type a request" aria-label="Filter commands" maxlength="4000"></label>' +
      '<p class="cmdHint">Select a line to edit it in the ask bar before running.</p>' +
      '<div id="choices" class="cmdGroups"></div>' +
      '<p class="cmdNone" hidden>No matching command. Press Return to draft it as your own request.</p>' +
      '<p class="subtext">' +
      (appleAI
        ? 'On-device Apple Intelligence can answer other questions.'
        : 'Open-ended answers need Apple Intelligence on a supported Mac, or a model connected through Daybook.') +
      '</p>',
    [['Connections', connections], done]
  );
  const list = $('#choices', b),
    filter = $('#cmdFilter', b);
  for (const [title, sym, items] of commandGroups) {
    const heading = daybookOn ? title : title.replace(' and Daybook', '');
    const group = make('section', { class: 'cmdGroup' }, '<h3>' + ico(sym) + esc(heading) + '</h3>');
    for (const ex of items.map(exampleText).filter(Boolean)) {
      const btn = onRelease(make('button', { class: 'mitem', 'data-text': ex.toLowerCase() }, esc(ex)));
      btn.onclick = () => draftQuestion(ex);
      group.append(btn);
    }
    list.append(group);
  }
  const visible = () => $$('.mitem:not([hidden])', list);
  filter.oninput = () => {
    const words = filter.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    for (const group of $$('.cmdGroup', list)) {
      let shown = 0;
      for (const btn of $$('.mitem', group)) {
        btn.hidden = !words.every((w) => btn.dataset.text.includes(w));
        if (!btn.hidden) shown++;
      }
      group.hidden = !shown;
    }
    $('.cmdNone', b).hidden = !!visible().length;
  };
  // Return drafts on release, like the palette, so a held key can't go on to run the draft.
  let armed = false;
  const pick = () => {
    const first = visible()[0];
    if (first) first.click();
    else if (filter.value.trim()) draftQuestion(filter.value.trim());
  };
  filter.onkeydown = (e) => {
    if (imeEnter(e)) return;
    if (e.key === 'ArrowDown' && visible().length) {
      e.preventDefault();
      visible()[0].focus();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.metaKey) return pick();
      armed = true;
    }
  };
  filter.onkeyup = (e) => {
    if (e.key !== 'Enter' || !armed) return;
    armed = false;
    pick();
  };
  filter.onblur = () => (armed = false);
  list.onkeydown = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const all = visible(),
      i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) filter.focus();
    else all[Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))].focus();
  };
}
function draftQuestion(q) {
  hideSheet();
  goArea('jarvis', 'command');
  assistantDraft = q;
  $('#asktext').value = q;
  $('#asktext').focus();
}
function beginRun(q, wait = false) {
  const id = ++currentRun;
  stopCapture();
  silence();
  assistantDraft = '';
  if ($('#asktext')) $('#asktext').value = '';
  lastReply = wait ? { question: q, reply: 'Waiting for an answer…' } : null;
  thinking = wait;
  renderReply();
  captureUI();
  return id;
}
function eraseReply() {
  ++currentRun;
  thinking = false;
  silence();
  lastReply = null;
  localHistory = [];
  renderReply();
  captureUI();
  armWake();
}
// Reply text as readable blocks: a lead line over a list for multi-line reports (brief, weekly
// review, agent status), paragraphs for notes, and a command chip for a suggested command.
function replyBlocks(el, reply) {
  const text = String(reply),
    put = (tag, cls, value) => {
      const node = make(tag, cls ? { class: cls } : {});
      node.textContent = value;
      el.append(node);
      return node;
    };
  if (text.startsWith('Suggested command\n')) {
    put('p', 'replyLead', 'Suggested command');
    put('code', 'replyCmd', text.slice('Suggested command\n'.length));
    return;
  }
  const lines = text.split('\n');
  if (!/\n\s*\n/.test(text) && lines.length >= 3) {
    // Agenda lines ("Jan 2 · 9:00 AM · Title") and "- item" lists are all rows; other
    // reports open with a lead line. A model's own bullets are dropped for ours.
    const bullet = /^\s*[-•*]\s+/;
    const lead = !/ · .* · /.test(lines[0]) && !bullet.test(lines[0]) && !/^\s*\d{1,2}[.)]\s/.test(lines[0]);
    if (lead) put('p', 'replyLead', lines[0]);
    const ul = make('ul', { class: 'replyList' });
    for (const line of lead ? lines.slice(1) : lines) {
      const li = make('li');
      li.textContent = line.replace(bullet, '');
      ul.append(li);
    }
    el.append(ul);
    return;
  }
  for (const block of text.split(/\n\s*\n/)) put('p', '', block);
}
function renderReply() {
  const e = $('#answer');
  if (!e) return;
  const open = !!lastReply;
  e.hidden = !open;
  $('#deck').classList.toggle('has-reply', open);
  e.classList.toggle('waiting', open && thinking);
  syncStarters();
  if (!open) {
    e.replaceChildren();
    return;
  }
  const { question, reply, button, tag } = lastReply;
  e.innerHTML =
    '<div class="splitrow"><span class="replyAsk">' +
    ico('chat') +
    '<span class="trunc question"></span></span>' +
    iconbtn('close', 'Clear answer and local conversation') +
    '</div>' +
    '<div class="replyText lines" aria-live="polite"></div><div class="replyFoot"><span class="replyTag"></span>' +
    (!thinking
      ? iconbtn('copy', 'Copy answer', 'copyAnswer') + iconbtn('volume', 'Read answer aloud', 'readAnswer')
      : '') +
    (button ? '<button class="thinButton act"></button>' : '') +
    '</div>';
  $('.question', e).textContent = question;
  $('.question', e).title = question;
  const body = $('.replyText', e);
  if (thinking) {
    body.innerHTML = '<p class="replyWait"><i></i><i></i><i></i><span></span></p>';
    $('.replyWait span', body).textContent = reply;
  } else replyBlocks(body, reply);
  if (tag) $('.replyTag', e).innerHTML = ico(/daybook/i.test(tag) ? 'studio' : 'atom') + esc(tag);
  // The reply's action can draft or open something; it acts on release, like menu items.
  if (button) onRelease(on('.act', button[1], e)).textContent = button[0];
  on('.splitrow button', eraseReply, e);
  on('.copyAnswer', () => copy(reply), e);
  on(
    '.readAnswer',
    () => {
      if (!speaking) return speakReply(reply);
      silence();
      armWake();
    },
    e
  );
}
function showReply(q, reply, aloud = false, button = null, tag = '') {
  thinking = false;
  lastReply = { question: q, reply, button, tag };
  renderReply();
  captureUI();
  if (speakOn && aloud && S.area === 'jarvis' && assistantPage === 'command' && !document.hidden)
    speakReply(reply);
  else armWake();
}
function navigateTo(text) {
  const key = text.toLowerCase();
  const p = S.projects.find(
    (x) => x.name.toLowerCase() === key || key === x.name.toLowerCase() + ' in coding station'
  );
  // A new app alias must not take over a preexisting workspace command.
  const target = ['markets', 'market desk', 'stocks', 'market tracker'].includes(key)
    ? 'markets'
    : ['creator', 'creator studio', 'social', 'social media manager'].includes(key)
      ? 'creator'
      : '';
  if (p && target) {
    return sheet(
      'Open ' + text,
      '<p>Choose the app or your Coding Station workspace. Add “in Coding Station” to the command to go straight to the workspace.</p>',
      [
        cancel,
        [
          names[target],
          () => {
            hideSheet();
            goArea(target);
          },
        ],
        [
          'Open workspace',
          () => {
            hideSheet();
            switchWorkspace(p.id);
          },
          'primary',
        ],
      ]
    );
  }
  if (key === 'coding station' || key === 'agents') goArea('station');
  else if (['brief', 'the brief', 'daily brief', 'morning brief'].includes(key)) showPriorities();
  else if (['jarvis', 'command', 'jarvis command', 'home'].includes(key)) summonJarvis();
  else if (key === 'planner' || key === 'tasks' || key === 'goals' || key === 'habits' || key === 'journal')
    showPlanner();
  else if (key === 'memory' || key === 'routines') goArea('jarvis', 'memory');
  else if (key === 'health' || key === 'fitness') goArea('health');
  else if (target) goArea(target);
  else if (key === 'agenda' || key === 'calendar') return askJarvis('agenda');
  else if (key === 'coderabbit') reveal('coderabbit');
  else if (['github', 'pull requests', 'prs'].includes(key)) reveal('pulls');
  else if (p) switchWorkspace(p.id);
  else if (['agent floor', 'agents floor', 'floor', 'office', 'agent office', 'the office'].includes(key))
    reveal('floor');
  else if (['claude', 'codex', 'claude code'].includes(key)) reveal(key === 'codex' ? 'codex' : 'claude');
  else
    showReply('Open ' + text, 'I couldn’t match an app or workspace by that name.', false, [
      'Search',
      palette,
    ]);
}
function confirmCheck(q, key) {
  const matches = [
    ...openTasks()
      .filter(([t]) => t.title.toLowerCase() === key.toLowerCase())
      .map(([t, p]) => ({
        label: (p?.name || 'Personal') + ' · ' + t.title,
        complete: () => toggleTask(t, true),
      })),
    ...S.plan.habits
      .filter((h) => h.title.toLowerCase() === key.toLowerCase() && !h.days.includes(dayKey()))
      .map((h) => ({ label: 'Today · ' + h.title, complete: () => toggleHabit(h, dayKey()) })),
  ];
  if (!matches.length) {
    showReply(q, 'There’s no open task or unchecked habit with that exact name.', false, [
      'Open planner',
      showPlanner,
    ]);
    return;
  }
  const b = sheet('Mark complete?', '<p>Choose the item to check off.</p>', [cancel]);
  matches.forEach((item) => {
    const btn = make('button', { class: 'mitem secondary' }, ico('check') + esc(item.label));
    btn.onclick = () => {
      hideSheet();
      item.complete();
      showReply(q, 'Checked off ' + item.label + '.');
    };
    b.append(btn);
  });
}
// "Open Codex in Jarv": the workspace by name, or the current one for "here" and similar.
function agentWorkspace(name) {
  const named = (t) => S.projects.find((p) => p.name.toLowerCase() === t);
  const t = String(name || '')
    .trim()
    .toLowerCase();
  // An exact name wins, so "Client Workspace" is never read as "Client".
  if (named(t)) return named(t);
  const short = t.replace(/\s+workspace$/, '');
  if (/^(?:here|this|this one|the current one|current|coding station|the coding station)$/.test(short))
    return proj();
  return named(short);
}
async function askJarvis(input, fromVoice = false, depth = 0) {
  if (!input.trim()) return;
  if (input.length > 4000) throw Error('Keep a Jarvis request under 4,000 characters.');
  const q = input.trim(),
    c = parseCommand(q.replaceAll('’', "'"));
  if (S.area !== 'jarvis' || assistantPage !== 'command') goArea('jarvis', 'command');
  const id = beginRun(q);
  const answer = (v, b, priv = false) => showReply(q, v, fromVoice && !priv, b);
  try {
    switch (c.kind) {
      case 'priorities':
        showPriorities();
        break;
      case 'block':
        suggestTime(slotNames[c.body], c.minutes, null, null, c.day);
        break;
      case 'brief':
      case 'agenda':
        if (calendarOn)
          try {
            await loadCalendar(false);
          } catch {
            toast('Check calendar access in Connections.');
          }
        if (id === currentRun)
          answer(
            c.kind === 'agenda' ? agendaReport() : brief(),
            c.kind === 'agenda' ? ['Connections', connections] : ['Show priorities', showPriorities]
          );
        break;
      case 'agents':
        answer(
          activeBrief(),
          floorQueue.length ? ['Open next desk', floorNext] : ['All sessions', () => reveal('activity')]
        );
        break;
      case 'nextAgent': {
        if (!mac) {
          answer('Agents run in the Mac app. The floor here is a simulation.', ['Get the Mac app', macGuide]);
          break;
        }
        const first = floorQueue[0],
          desk = first && floorDesk(first.key);
        if (!desk?.p) {
          const live = [...sessionMap.values()].filter((s) => s.live).length;
          answer(live ? 'No agent needs you. ' + live + ' sessions running.' : 'No sessions are running.');
          break;
        }
        const more = floorQueue.length - 1;
        answer(
          names[desk.k] +
            ' in ' +
            desk.p.name +
            ' · ' +
            first.label +
            (more ? '. ' + more + ' more need' + (more === 1 ? 's' : '') + ' you.' : '.'),
          ['Open floor', floorNext]
        );
        break;
      }
      case 'openAgent':
      case 'startAgent':
      case 'stopAgent': {
        const place = agentWorkspace(c.body);
        if (!place) {
          answer(
            'No workspace called “' +
              c.body +
              '”. Workspaces: ' +
              S.projects.map((p) => p.name).join(', ') +
              '.'
          );
          break;
        }
        const kinds = c.target === 'both' ? agents : [c.target];
        if (c.kind === 'openAgent') {
          switchWorkspace(place.id);
          goArea('station');
          if (kinds.length === 2) arrange('split');
          else reveal(kinds[0]);
          break;
        }
        if (!mac) {
          macGuide();
          break;
        }
        // Start and stop always go through the usual review dialogs in that workspace.
        if (c.kind === 'startAgent') {
          const idle = kinds.filter((k) => !running(place, k));
          if (!idle.length) {
            answer(kinds.map((k) => names[k]).join(' and ') + ' already running in ' + place.name + '.');
            break;
          }
          switchWorkspace(place.id);
          goArea('station');
          await launchDialog(place, idle);
          break;
        }
        const live = kinds.filter((k) => running(place, k));
        // Each stop has its own confirmation, so a request for both stops one agent at a time.
        if (live.length > 1) {
          answer(
            'Both agents are running in ' +
              place.name +
              '. Stop them one at a time: say "Stop Claude in ' +
              place.name +
              '" or "Stop Codex in ' +
              place.name +
              '".'
          );
          break;
        }
        if (!live.length) {
          answer(kinds.map((k) => names[k]).join(' and ') + ' is not running in ' + place.name + '.');
          break;
        }
        switchWorkspace(place.id);
        goArea('station');
        await stopDialog(place, live[0]);
        break;
      }
      case 'pair':
        pairAgents(proj(), c.body || proj().draft);
        break;
      case 'theme': {
        // A workspace named like the theme ("Moonrise") keeps its command.
        if (S.projects.some((p) => p.name.toLowerCase() === c.name)) {
          await navigateTo(c.name);
          break;
        }
        const night = c.body === 'night',
          label = night ? 'Moonrise' : 'Golden Hour';
        if (!!S.night === night) {
          answer(label + ' is already on.');
          break;
        }
        theme(night);
        save();
        answer('Switched to ' + label + '.');
        break;
      }
      case 'wrap': {
        const tomorrow = shiftDay(dayKey(), 1),
          needs = floorQueue.length;
        answer(
          wrapReport(),
          needs
            ? ['Open next desk', floorNext]
            : [
                'Plan tomorrow',
                () => {
                  examplePlan = null;
                  plannerDate = tomorrow;
                  showPlanner();
                },
              ]
        );
        break;
      }
      case 'passAgent': {
        // The window's own Handoff dialog for this workspace: it drafts into the shared bar
        // for review and never pastes or presses Return.
        const from = c.target === 'codex' ? 'claude' : 'codex',
          place = proj();
        if (!mac) {
          macGuide();
          break;
        }
        if (!running(place, from)) {
          answer(names[from] + ' isn’t running in ' + place.name + ', so there is nothing to hand off.', [
            'Open ' + place.name,
            () => goArea('station'),
          ]);
          break;
        }
        goArea('station');
        reveal(from);
        handoffDialog(place, from);
        break;
      }
      case 'logHealth':
        showSampleHealth = false;
        healthDate = dayKey();
        goArea('health');
        logDay(dayKey());
        break;
      case 'post':
        goArea('creator');
        if (c.body) createDraft(c.body);
        else
          sheet('Draft a post', '<p>Start a photo post or a reel. Drafts stay on this device.</p>', [
            cancel,
            [
              'New photo',
              () => {
                hideSheet();
                createDraft('photo');
              },
            ],
            [
              'New reel',
              () => {
                hideSheet();
                createDraft('reel');
              },
              'primary',
            ],
          ]);
        break;
      case 'review':
        answer(weekReview(), ['Open planner', showPlanner]);
        break;
      case 'fitness': {
        const result = fitnessReply(c.body);
        answer(result.message, ['Open Health', result.show], true);
        break;
      }
      case 'market': {
        const result = marketAnswer(S.markets, c);
        answer(result.message, ['Open Market Desk', () => openSavedMarket(result.symbol)]);
        break;
      }
      case 'open':
        await navigateTo(c.body);
        break;
      case 'help':
        showCommands();
        break;
      case 'daybook':
        daybookTurn(c.body);
        break;
      case 'handoff': {
        const hit = addressed(
          c.body,
          S.projects.map((p) => p.name)
        );
        const place = hit && S.projects.find((p) => p.name === hit.name);
        if (!place) stageText(c.body, c.target);
        else if (c.target === 'both') stageText(hit.ask, 'both', place);
        else floorAsk(place, c.target, hit.ask);
        break;
      }
      case 'focus': {
        const mins = +c.body || S.duration;
        if (mins < 1 || mins > 180) throw Error('Use a duration from 1 to 180 minutes.');
        const start = () => {
          initTimer(mins);
          toggleTimer();
          save();
          answer(mins + '-minute focus timer started.');
        };
        if (timerEnd || fromVoice)
          ask(
            'Start a focus timer?',
            (timerEnd ? 'This resets the running timer. ' : '') + 'Duration is ' + mins + ' minutes.',
            'Start',
            start
          );
        else start();
        break;
      }
      case 'task':
        taskDialog(null, null, extractTask(c.body), (t) =>
          answer('Saved “' + t.title + '” · ' + taskWhen(t) + '.', ['Open planner', showPlanner])
        );
        break;
      case 'complete':
        confirmCheck(q, c.body);
        break;
      case 'habit':
      case 'goal':
        goalDialog(c.kind, null, c.body);
        break;
      case 'remember':
        saveMemory(null, c.body);
        break;
      case 'journal':
        textDialog(
          'Add to today’s journal',
          'Review your entry',
          c.body,
          10000,
          (v) => {
            const d = dayKey(),
              j = S.plan.journal[d] || { energy: 0, text: '' };
            const text = (j.text ? j.text + '\n\n' : '') + v;
            if (text.length > 10000) {
              draftQuestion(q);
              throw Error('The day’s entry is full. Edit it in Planner.');
            }
            j.text = text;
            S.plan.journal[d] = j;
            plannerDate = d;
            examplePlan = null;
            planChanged();
            answer('Added to your journal.', ['Open planner', showPlanner]);
          },
          true,
          'Add entry'
        );
        break;
      case 'recall': {
        const matches = S.plan.memory.filter((m) => matchesQuery(m.text, c.body));
        answer(
          matches
            .slice(0, 5)
            .map((m) => m.text)
            .join('\n\n') || 'No saved memories match that search.',
          ['Open memory', () => goArea('jarvis', 'memory')],
          true
        );
        break;
      }
      case 'routine': {
        if (depth > 0) throw Error('A routine cannot call another routine.');
        const r = S.plan.routines.find(
          (r) => r.title.toLowerCase() === c.body.replace(/[.!?]+$/, '').toLowerCase()
        );
        if (!r)
          answer('Save a named command in Memory first.', [
            'Create routine',
            () => editRoutine(null, c.body),
          ]);
        else ask('Run ' + r.title + '?', r.text, 'Run', () => askJarvis(r.text, fromVoice, 1));
        break;
      }
      default:
        if (!c.body) {
          answer('Ready when you are.', ['Commands', showCommands]);
          break;
        }
        if (appleAI) {
          thinking = true;
          captureUI();
          const result = await api('answer', { text: q, history: localHistory.slice(-2) });
          if (id !== currentRun) break;
          const proposal = String(result).match(/^COMMAND:\s*([^\r\n]{1,900})\s*$/i);
          const proposed = proposal?.[1]?.trim();
          const allowed = proposed && !['ask', 'daybook', 'routine'].includes(parseCommand(proposed).kind);
          if (allowed) {
            showReply(
              q,
              'Suggested command\n' + proposed,
              false,
              ['Edit command', () => draftQuestion(proposed)],
              'Apple Intelligence'
            );
          } else {
            localHistory.push({ question: q.slice(0, 900), answer: String(result).slice(0, 950) });
            localHistory = localHistory.slice(-2);
            showReply(q, String(result), fromVoice, null, 'Apple Intelligence');
          }
        } else if (daybookOn) daybookTurn(q);
        else
          answer(
            'This request needs a language model. Use a built-in command, or connect Daybook on your Mac for broader requests.',
            [mac ? 'Connections' : 'See commands', mac ? connections : showCommands]
          );
    }
  } catch (e) {
    if (id === currentRun) {
      showReply(
        q,
        String(e.message || e),
        false,
        daybookOn ? ['Ask Daybook', () => daybookTurn(q)] : ['See commands', showCommands]
      );
      // A command that already left Jarvis (a handoff, a new reel) says it where Mateo is looking.
      if (S.area !== 'jarvis' || assistantPage !== 'command') problem(String(e.message || e));
    }
  } finally {
    if (id === currentRun && !thinking) armWake();
  }
}
function matchesQuery(text, query) {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word));
}
function saveMemory(item, initial = '') {
  textDialog(
    item ? 'Edit memory' : 'Remember this',
    'Private note · saved on this device',
    item?.text || initial,
    4000,
    (text) => {
      if (item) item.text = text;
      else S.plan.memory.unshift({ id: uid(), day: dayKey(), text });
      save();
      refreshAssist();
      toast('Saved to Memory');
    },
    true
  );
}
function exportMemory() {
  if (!S.plan.memory.length) {
    problem('Save a memory first.');
    return;
  }
  ask(
    'Export memory?',
    'This writes every saved memory in plain Markdown. Choose a private location or your own Obsidian vault.',
    'Export',
    () => {
      const md =
        '# Jarvis memory\n\n' + S.plan.memory.map((m) => '## ' + m.day + '\n\n' + m.text).join('\n\n');
      return download(md, 'memory');
    }
  );
}
function editRoutine(item, initial = '') {
  const b = sheet(
    item ? 'Edit routine' : 'New routine',
    field(
      'Routine name',
      'routineName',
      item?.title || initial,
      'maxlength="80" autofocus placeholder="Deep work"'
    ) +
      '<label class="field"><span>Request to reuse</span><textarea class="edit" maxlength="4000" placeholder="Start a 45 minute focus timer"></textarea></label>' +
      '<p class="subtext">Say “run” followed by the name. Jarvis asks you to confirm the full request. Routines never run shell commands directly.</p>',
    [
      cancel,
      [
        'Save',
        () => {
          const name = $('#routineName', b).value.trim(),
            text = $('textarea', b).value.trim();
          if (!name || !text || name.length > 80 || text.length > 4000)
            throw Error('Enter a short name and one request.');
          if (S.plan.routines.some((r) => r !== item && r.title.toLowerCase() === name.toLowerCase()))
            throw Error('That name is already in use.');
          if (parseCommand(text).kind === 'routine') throw Error('A routine cannot run another routine.');
          const val = { title: name, text };
          if (item) Object.assign(item, val);
          else S.plan.routines.push({ id: uid(), ...val });
          hideSheet();
          save();
          refreshAssist();
          toast('Routine saved');
        },
        'primary',
      ],
    ]
  );
  $('textarea', b).value = item?.text || '';
}
function skillFile(item) {
  const slug =
    item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 64)
      .replace(/^-|-$/g, '') || 'routine';
  return (
    '---\nname: ' +
    slug +
    '\ndescription: ' +
    JSON.stringify('Use when asked to run ' + item.title) +
    '\n---\n\nRead the request below to the user. Confirm before acting. Calendar, messaging, booking and spending actions require separate approval.\n\n' +
    item.text +
    '\n'
  );
}
function memoryPage(root) {
  root.innerHTML =
    '<header class="dashTitle"><div><h1>Memory &amp; routines</h1></div><div class="buttonrow"><button id="mdOut" class="secondary" title="Export memory as Markdown">' +
    ico('download') +
    'Export</button>' +
    '<button id="addMemory" class="primary">' +
    ico('plus') +
    'New memory</button></div></header>' +
    '<p class="helptext">Private notes and reusable requests. Only what you explicitly save appears here.</p>' +
    '<label class="memFind">' +
    ico('search') +
    '<input id="msearch" type="search" class="edit" placeholder="Find a memory or routine" aria-label="Filter memories and routines"></label>' +
    '<div class="memoColumns"></div>';
  on('#mdOut', exportMemory);
  on('#addMemory', () => saveMemory(null));
  const redraw = () => {
    const cols = $('.memoColumns');
    cols.replaceChildren();
    const query = $('#msearch').value;
    for (const [key, title] of [
      ['memory', 'Memory'],
      ['routines', 'Routines'],
    ]) {
      const mem = key === 'memory',
        list = S.plan[key],
        edit = mem ? saveMemory : editRoutine,
        add = () => edit(null);
      const card = dashboardCard(
        title,
        mem ? 'layers' : 'bolt',
        mem ? 'memcard' : 'routinecard',
        'Add ' + (mem ? 'memory' : 'routine'),
        'h2'
      );
      on('.iconbutton', add, card);
      cols.append(card);
      const host = $('.cardplace', card);
      const rows = list.filter((m) => matchesQuery([m.title || '', m.text].join(' '), query));
      cardCount(
        card,
        list.length ? (query.trim() ? rows.length + ' of ' + list.length : String(list.length)) : ''
      );
      if (!rows.length) {
        if (query.trim()) emptyLine(host, 'No matches for “' + query.trim() + '”.');
        else if (mem)
          emptyState(
            host,
            'layers',
            'Nothing saved yet',
            'Say “Remember that my best focus time is the morning.” Find it here later, or ask “Recall focus.”',
            [['Save a memory', add]]
          );
        else
          emptyState(
            host,
            'bolt',
            'No routines yet',
            'Name a request you repeat, like “Start a 50 minute focus timer,” then say “Run” and its name.',
            [['New routine', add]]
          );
      }
      rows.forEach((r) => {
        const row = make(
          'div',
          { class: 'memrow' + (mem ? '' : ' routine') },
          '<div class="splitrow"><b>' +
            esc(mem ? relDay(r.day) : r.title) +
            '</b>' +
            iconbtn('more', 'Options') +
            '</div>' +
            (mem
              ? '<p class="lines">' + esc(r.text) + '</p>'
              : '<code class="routineText lines">' +
                esc(r.text) +
                '</code><div class="routineFoot"><button class="thinButton runRoutine">' +
                ico('play') +
                'Run</button><small>Say “run ' +
                esc(r.title.toLowerCase()) +
                '”</small></div>')
        );
        on('.runRoutine', () => askJarvis('run ' + r.title), row);
        on(
          '.iconbutton',
          (b) =>
            menu(b, [
              ['Edit', () => edit(r), 'pencil'],
              ['Copy text', () => copy(r.text), 'copy'],
              mem
                ? ['Draft a Jarvis question', () => draftQuestion(r.text), 'chat']
                : ['Export SKILL.md', () => download(skillFile(r), 'skill'), 'download'],
              [
                'Delete…',
                () =>
                  ask(
                    'Delete ' + (mem ? 'memory' : 'routine') + '?',
                    r.text.slice(0, 175),
                    'Delete',
                    () => {
                      S.plan[key] = list.filter((q) => q !== r);
                      eraseReply();
                      save();
                      redraw();
                    },
                    true
                  ),
                'trash',
                '',
                'danger',
              ],
            ]),
          row
        );
        host.append(row);
      });
    }
  };
  $('#msearch').oninput = redraw;
  redraw();
}

function captureUI() {
  const record = commandCapture?.place === 'station' && !commandCapture.field;
  for (const b of $$('.floorMic')) {
    const live = !!commandCapture?.field && b.closest('.instruct')?.contains(commandCapture.field);
    b.classList.toggle('listening', live);
    b.setAttribute('aria-pressed', String(live));
  }
  if ($('#dictate')) {
    buttonLabel(
      $('#dictate'),
      record ? 'stop' : 'dictation',
      record ? 'Stop dictation' : 'Dictate a prompt',
      false
    );
    $('#dictate').classList.toggle('listening', record);
  }
  if (!$('#deck')) return;
  const hot = commandCapture?.place === 'jarvis';
  const state = hot ? 'listening' : speaking ? 'speaking' : thinking ? 'thinking' : 'ready';
  const wake = hot && commandCapture.wake;
  const label = wake
    ? 'Say “Hey Jarvis”'
    : hot
      ? 'Listening'
      : speaking
        ? 'Speaking'
        : thinking
          ? 'Working'
          : 'Tap to speak';
  const control = hot ? 'Stop listening' : speaking ? 'Stop speaking' : 'Talk to Jarvis';
  reactor.mode(state);
  $('#deck').dataset.state = state;
  $('#deck').classList.toggle('wake', !!wake);
  $('#coreStatus').innerHTML = (hot ? ico('dictation') : speaking ? ico('audio') : ico('atom')) + label;
  buttonLabel($('#talk'), hot || speaking ? 'stop' : 'dictation', control, false);
  $('#orbButton').title = control;
  $('#orbButton').setAttribute('aria-label', control);
  // The field says what the microphone is doing before the first words arrive.
  $('#asktext').placeholder = wake
    ? 'Say “Hey Jarvis”, then your request'
    : hot
      ? 'Listening… speak your request'
      : 'Ask Jarvis…';
  setText(
    '.voicefoot>span',
    daybookOn ? 'Daybook connected' : appleAI ? 'Apple Intelligence' : 'Built-in commands'
  );
  $('.voicefoot>span').classList.toggle('on', daybookOn || appleAI);
  buttonLabel($('#speaker'), speakOn ? 'volume' : 'mute', speakOn ? 'Voice on' : 'Voice off');
  syncStarters();
}
function silence() {
  voiceRun++;
  speaking = false;
  if (mac) api('quiet').catch(() => {});
  else window.speechSynthesis?.cancel();
  captureUI();
}
function toggleVoice() {
  speakOn = !speakOn;
  if (!speakOn) silence();
  captureUI();
  armWake();
}
async function speakReply(msg) {
  stopCapture();
  silence();
  const run = voiceRun;
  speaking = true;
  captureUI();
  try {
    const text = msg.slice(0, 980);
    if (mac) {
      await api('speak', { text, voice: S.voice });
    } else {
      const synth = window.speechSynthesis;
      if (!synth) throw Error('Spoken replies aren’t available in this browser.');
      let available = synth.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
      if (!available.length) {
        await new Promise((r) => setTimeout(r, 350));
        available = synth.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
      }
      if (run !== voiceRun) return;
      if (!available.length) throw Error('Install a local English speech voice or use the Mac app.');
      const say = new SpeechSynthesisUtterance(text);
      say.voice =
        available.find((v) => v.voiceURI === S.voice) ||
        available.find((v) => v.lang === 'en-GB') ||
        available[0];
      say.lang = say.voice.lang;
      say.rate = 1.04;
      await new Promise((resolve, reject) => {
        say.onend = resolve;
        say.onerror = () => reject(Error('Speech stopped. Tap the speaker on the answer to retry.'));
        synth.speak(say);
      });
    }
  } catch (e) {
    if (run === voiceRun) toast(String(e.message || e));
  } finally {
    if (run === voiceRun) {
      speaking = false;
      captureUI();
      armWake();
    }
  }
}
async function voiceSettings() {
  silence();
  const b = sheet(
    'Voice settings',
    '<label class="choiceRow"><input type="checkbox" id="readAloud" ' +
      (speakOn ? 'checked' : '') +
      '> Speak replies to voice commands</label>' +
      '<label class="field"><span>Local speech voice</span><select class="select" id="voiceid"><option value="">Automatic · English</option></select></label>' +
      (mac
        ? '<label class="choiceRow"><input type="checkbox" id="wake" ' +
          (wakeOn ? 'checked' : '') +
          '> Listen for “Hey Jarvis”</label>' +
          '<p class="subtext">Opt in for this session. This keeps the microphone active on the Command page while Jarv is in front. English speech must be available on-device. Leaving Command or switching apps turns it off.</p>'
        : '<p class="subtext">Tap the microphone to dictate. Browser recognition may send audio to your browser’s speech service. The Mac version supports a foreground “Hey Jarvis” mode.</p>') +
      '<p class="subtext">Health totals and saved memories are silent unless you explicitly play the answer. Written prompts in Coding Station are never submitted by voice.</p>',
    [
      cancel,
      [
        'Apply',
        () => {
          speakOn = $('#readAloud', b).checked;
          S.voice = $('#voiceid', b).value;
          save();
          const wake = mac && $('#wake', b).checked;
          hideSheet();
          if (wake) {
            goArea('jarvis', 'command');
            wakeOn = true;
            agreedToVoice = true;
            armWake();
          } else {
            wakeOn = false;
            stopCapture();
          }
          captureUI();
        },
        'primary',
      ],
    ]
  );
  const voices = mac
    ? await api('voices')
    : (window.speechSynthesis?.getVoices() || [])
        .filter((v) => v.localService && /^en/i.test(v.lang))
        .map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang }));
  if (!b.isConnected) return;
  for (const v of voices) $('#voiceid', b).append(new Option(v.name + ' · ' + v.lang, v.id));
  $('#voiceid', b).value = S.voice;
}
function armWake() {
  clearTimeout(wakeTimer);
  const ok = () =>
    mac &&
    wakeOn &&
    S.area === 'jarvis' &&
    assistantPage === 'command' &&
    !document.hidden &&
    !$('#sheet').open &&
    !speaking &&
    !thinking &&
    !commandCapture;
  if (ok())
    wakeTimer = setTimeout(() => {
      if (ok()) attempt(() => beginCapture('jarvis', true));
    }, 600);
}
function stopCapture() {
  clearTimeout(wakeTimer);
  const prior = commandCapture;
  commandCapture = null;
  if (prior) {
    try {
      prior.recognizer?.abort();
    } catch {}
    if (mac) api('micOff', { id: prior.id }).catch(() => {});
    if ($('#asktext')) $('#asktext').value = assistantDraft;
  }
  captureUI();
}
function endVoice() {
  wakeOn = false;
  stopCapture();
  silence();
}
// A target field takes dictation in place of the shared prompt, as on the agent floor.
function captureToggle(place, target = null) {
  if (commandCapture || speaking) {
    endVoice();
    return;
  }
  const field = target || (place === 'station' ? $('#prompt') : $('#asktext'));
  if (!agreedToVoice) {
    ask(
      'Use the microphone?',
      (mac
        ? 'Jarv requires English on-device speech recognition. '
        : 'Your browser may send audio to its speech service. ') +
        'In Jarvis, spoken commands can read information aloud or prepare an action for review. In Coding Station, dictation only fills the draft. Tap again to stop.',
      'Start listening',
      () => {
        agreedToVoice = true;
        field.focus();
        return beginCapture(place, false, target);
      }
    );
    return;
  }
  return beginCapture(place, false, target);
}
async function beginCapture(place, wake = false, target = null) {
  if (
    commandCapture ||
    document.hidden ||
    S.area !== place ||
    (place === 'jarvis' && assistantPage !== 'command')
  )
    return;
  silence();
  const id = uid();
  commandCapture = { id, place, project: proj(), wake, field: target };
  captureUI();
  try {
    if (mac) {
      await api('listen', { id, wake });
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw Error('Voice input isn’t supported here. Try your device’s keyboard dictation.');
    const rec = new SR();
    commandCapture.recognizer = rec;
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      const result = e.results[e.resultIndex];
      speechEvent({ id, type: result.isFinal ? 'final' : 'partial', value: result[0].transcript });
    };
    rec.onerror = (e) =>
      speechEvent({
        id,
        type: 'error',
        value: 'Voice input stopped (' + e.error + '). Check microphone access or use keyboard dictation.',
      });
    rec.onend = () => {
      if (commandCapture?.id === id) stopCapture();
    };
    rec.start();
  } catch (e) {
    speechEvent({ id, type: 'error', value: String(e.message || e) });
  }
}
function speechEvent(e) {
  const job = commandCapture;
  if (!job || job.id !== e.id) return;
  let q = String(e.value || '')
    .slice(0, 4000)
    .trim();
  if (e.type === 'error') {
    endVoice();
    problem(q);
    return;
  }
  if (e.type === 'timeout') {
    stopCapture();
    armWake();
    return;
  }
  if (job.wake) {
    // A passive voice session discards phrases without its wake word.
    const match = q.match(/\bhey[,\s]+jarvis\b[,.!\s]*(.*)/i);
    if (!match) {
      if (e.type === 'final') {
        stopCapture();
        armWake();
      }
      return;
    }
    q = match[1];
  }
  if (e.type === 'partial') {
    if (job.place === 'jarvis' && $('#asktext')) $('#asktext').value = q;
    return;
  }
  if (e.type !== 'final') return;
  stopCapture();
  if (document.hidden || S.area !== job.place || $('#sheet').open) return;
  if (!q) {
    if (job.wake && wakeOn) attempt(() => beginCapture('jarvis', false));
    else armWake();
    return;
  }
  if (job.place === 'station' && job.field) {
    if (job.project !== proj() || !job.field.isConnected) return;
    const text = [job.field.value.trim(), q].filter(Boolean).join(' ');
    if (text.length > 24000) {
      toast('The instruction is too long.');
      return;
    }
    job.field.value = text;
    job.field.oninput?.();
    job.field.focus();
  } else if (job.place === 'station') {
    if (job.project !== proj()) return;
    const text = [job.project.draft, q].filter(Boolean).join(' ');
    if (text.length > 24000) {
      toast('The draft is too long.');
      return;
    }
    job.project.draft = text;
    $('#prompt').value = text;
    save();
    drawComposer();
  } else if (/^(?:stop listening|go to sleep|mic off)\W*$/i.test(q)) {
    endVoice();
  } else attempt(() => askJarvis(q, true));
}
