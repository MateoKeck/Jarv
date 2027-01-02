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
// Jarv reads at most 300 events. A full list may be missing some.
const calendarPartial = () => calendarOn && agenda.length >= 300;
const dayParts = { morning: [0, 12], afternoon: [12, 17], evening: [17, 24], '': [0, 24] };
function freeReport({ day, time = '', part = '' }) {
  if (!calendarOn)
    return 'I can’t tell. Calendar is disconnected. Use Connections on the Mac to include calendars synced with Apple Calendar.';
  const today = dayKey();
  if (day < today || day > shiftDay(today, 6)) return 'I can’t tell. Jarv reads the next seven days of your calendar.';
  const at = (h) => {
      const d = fromKey(day);
      d.setHours(h, 0, 0, 0);
      return d.getTime();
    },
    [from, to] = dayParts[part],
    now = Date.now(),
    start = time ? Date.parse(day + 'T' + time) : Math.max(at(from), day === today ? now : 0),
    end = time ? start + 30 * 60000 : at(to),
    clock = (ms) => displayTime(new Date(ms)),
    when = time ? nearDay(day) + ' at ' + clock(start) : nearDay(day) + (part ? ' ' + part : '');
  if (end <= now || start >= end) return when + ' has already passed.';
  const items = [
    ...appointments(),
    ...openTasks()
      .filter(([t]) => t.time && t.due)
      .map(([t]) => {
        const s = Date.parse(t.due + 'T' + t.time);
        return { title: t.title, start: s, end: s + (t.minutes || 15) * 60000 };
      }),
  ];
  const { clash, next, allDay } = timeUse(start, end, items, at(24)),
    line = (e) => clock(e.start) + ' – ' + clock(e.end) + ' · ' + e.title,
    lines = [];
  if (clash.length) lines.push(when + (time ? ' is taken.' : ' has ' + clash.length + (clash.length === 1 ? ' thing' : ' things') + ' on it.'), ...clash.slice(0, 6).map(line));
  else if (calendarPartial()) lines.push('I can’t be sure. I see nothing for ' + when[0].toLowerCase() + when.slice(1) + ', but your calendar holds more events than Jarv reads.');
  else {
    lines.push(when + ' looks free.');
    if (next) lines.push('Next: ' + line(next));
  }
  for (const e of allDay.slice(0, 3)) lines.push('All day · ' + e.title);
  return lines.join('\n');
}
function agendaReport({ day = '', next = false } = {}) {
  if (!calendarOn)
    return 'Calendar is disconnected. Use Connections on the Mac to include calendars synced with Apple Calendar.';
  const more = calendarPartial() ? '\nYour calendar holds more events than Jarv reads. Some may be missing.' : '';
  let upcoming = appointments();
  if (next) {
    upcoming = upcoming.filter((e) => !e.allDay && e.start > Date.now()).slice(0, 1);
    if (!upcoming.length)
      return calendarPartial()
        ? 'I can’t be sure. I see no timed events in the next seven days, but your calendar holds more events than Jarv reads.'
        : 'No timed events on your connected calendars in the next seven days.';
  }
  if (day) {
    if (day > shiftDay(dayKey(), 6)) return 'Jarv reads the next seven days of your calendar.';
    upcoming = upcoming.filter((e) => eventDay(e) <= day && dayKey(new Date(Math.max(e.start, e.end - 1))) >= day);
    if (!upcoming.length) return 'Nothing on your connected calendars for ' + displayDay(day) + '.' + more;
  }
  if (!upcoming.length) return 'No upcoming events on your connected calendars in the next seven days.';
  const line = (e) => {
    const last = dayKey(new Date(Math.max(e.start, e.end - 1)));
    // A trip already under way reads by when it ends.
    if (eventDay(e) < dayKey() || (day && eventDay(e) < day)) return 'Until ' + displayDay(last) + ' · ' + e.title;
    return displayDay(eventDay(e)) + ' · ' + eventInfo(e) + ' · ' + e.title;
  };
  return upcoming.slice(0, 12).map(line).join('\n') + more;
}
function openTasks() {
  return allTasks()
    .filter(([t]) => !t.done)
    .sort(([a], [b]) => taskOrder(a, b));
}
// The one thing to start with comes first, then the next event, then counts. Exercise is never spoken.
function brief() {
  const today = dayKey(),
    facts = collectBrief().facts.filter((f) => f.key !== 'move'),
    [first] = topFacts(facts),
    open = openTasks(),
    own = open.find(([t]) => t.id === first?.key)?.[0],
    count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's'),
    bits = [greet() + ' ' + (first ? first.say : facts.length ? 'You skipped everything on your list.' : 'Nothing needs you right now.')],
    rest = [],
    // The opening line already named one of these.
    tally = (n, named, one, tail = '') => n - named > 0 && rest.push(count(n - named, (named ? 'more ' : '') + one) + tail);
  if (calendarOn) {
    const events = eventsToday(),
      timed = events.filter((e) => !e.allDay && 'event' + e.start + ':' + e.title !== first?.key),
      // An event under way never hides the one still to come.
      next = timed.find((e) => e.start > Date.now()) || timed[0],
      allDay = events.find((e) => e.allDay),
      led = first?.key.startsWith('event') ? 1 : 0;
    if (next) bits.push((next.start <= Date.now() ? 'On now: ' + sayTitle(next.title) : 'Next: ' + sayTitle(next.title) + ' at ' + displayTime(new Date(next.start))) + '.');
    else if (allDay) bits.push('All day: ' + sayTitle(allDay.title) + '.');
    else if (!led) bits.push('No more events today.');
    tally(events.length - (next || allDay ? 1 : 0) - led, 0, 'more event');
    const hours = events.filter((e) => !e.allDay);
    if (!(led && /, which overlaps /.test(first.say)) && hours.some((e, i) => i && e.start < hours[i - 1].end)) bits.push('Two calendar events overlap today.');
  }
  const flagged = first?.key.startsWith('agent') ? 1 : 0;
  tally(Floor.waiting(watch).length, flagged, 'agent', ' to check');
  const late = open.filter(([t]) => t.due && t.due < today && t !== own).length,
    due = open.filter(([t]) => t.due === today && t !== own).length;
  if (late) rest.push(late + (own?.due && own.due < today ? ' more' : '') + ' overdue');
  if (due) rest.push(due + (own?.due === today ? ' more' : '') + ' due today');
  tally(Creator.briefPlans(S.posts, today).length, first?.icon === 'creator' ? 1 : 0, 'posting reminder');
  tally(S.plan.habits.filter((h) => h.start <= today && !h.days.includes(today)).length, first?.key.startsWith('habit-') ? 1 : 0, 'habit', ' left');
  if (rest.length) bits.push((rest.length > 1 ? rest.slice(0, -1).join(', ') + ' and ' + rest.at(-1) : rest[0]) + '.');
  return { text: bits.join('\n'), button: first ? [first.put, first.run] : ['Show priorities', showPriorities] };
}
// The end of the day: what got done, what's left, what starts tomorrow, and who is still running.
function evening() {
  const today = dayKey(),
    tomorrow = shiftDay(today, 1),
    count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's'),
    finished = allTasks().filter(([t]) => t.done && t.completed === today),
    left = openTasks().filter(([t]) => t.due && t.due <= today),
    habits = S.plan.habits.filter((h) => h.start <= today),
    missed = habits.filter((h) => !h.days.includes(today)),
    live = [...sessionMap.values()].filter((s) => s.live).length,
    due = Floor.waiting(watch).length,
    bits = [finished.length ? 'You finished ' + count(finished.length, 'task') + ' today.' : 'No tasks checked off today.'];
  if (left.length)
    bits.push('Still open: ' + left.slice(0, 3).map(([t]) => t.title).join(', ') + (left.length > 3 ? ' and ' + (left.length - 3) + ' more' : '') + '.');
  if (S.plan.focus?.[today]) bits.push('You focused for ' + spanText(S.plan.focus[today]) + '.');
  if (habits.length)
    bits.push(missed.length ? 'Habits left: ' + missed.slice(0, 4).map((h) => h.title).join(', ') + '.' : 'Every habit is checked in.');
  if (calendarOn) {
    const timed = appointments().filter((e) => !e.allDay),
      next = timed.filter((e) => eventDay(e) === tomorrow),
      dawn = fromKey(tomorrow).setHours(0, 0, 0, 0),
      over = timed.find((e) => e.start < dawn && e.end > dawn);
    if (over)
      bits.push(sayTitle(over.title) + (dayKey(new Date(over.end)) === tomorrow ? ' runs until ' + displayTime(new Date(over.end)) + ' tomorrow.' : ' runs through tomorrow.'));
    if (next.length || !over) bits.push(
      next.length
        ? 'Tomorrow starts with ' + next[0].title + ' at ' + displayTime(new Date(next[0].start)) + (next.length > 1 ? ', then ' + (next.length - 1) + ' more' : '') + '.'
        : calendarPartial()
          ? 'I see nothing timed tomorrow, but your calendar holds more events than Jarv reads.'
          : 'Nothing timed on your calendar tomorrow.'
    );
  }
  // Tomorrow's tasks, timed ones first in clock order.
  const next = openTasks()
    .filter(([t]) => t.due === tomorrow)
    .sort(([a], [b]) => !a.time - !b.time);
  if (!next.length) bits.push('Nothing due tomorrow.');
  else
    bits.push(
      'Due tomorrow: ' +
        next.slice(0, 3).map(([t]) => t.title + (t.time ? ' at ' + taskClock(t) : '')).join(', ') +
        (next.length > 3 ? ' and ' + (next.length - 3) + ' more' : '') +
        '.'
    );
  // Agents still running or waiting on him, in the floor's own words. Never terminal output.
  if (live || due) bits.push((live ? count(live, 'agent') + ' still running' + (due ? ', ' + due + ' to check' : '') : count(due, 'agent') + ' to check') + '.', ...wrapAgents());
  if (!S.plan.journal[today]?.text) bits.push('Your journal is empty today. Say “journal” and what you want to remember.');
  return {
    text: bits.join('\n'),
    button: left.length ? ['Move to tomorrow', () => moveToTomorrow(left)] : ['Open planner', showPlanner],
  };
}
// One line per live agent: "Codex in AINA · Quiet · 12m". Only names, floor labels and times.
function wrapAgents() {
  if (!mac) return [];
  const rows = [...sessionMap.values()].map((x) => ({
    ...sessionFacts(x),
    key: x.p.id + ':' + x.k,
    pid: x.p.id,
    place: x.p.name,
    label: names[x.k],
  }));
  // The ones to check first (an ended one too), in ⌥5 order, then the rest still running.
  const lines = (scope) => Floor.report(rows, watch, { scope }).text.split('\n').slice(1),
    head = (v) => v.split(' · ')[0],
    needs = Floor.waiting(watch).length ? lines('needs') : [],
    all = [...needs, ...lines('all').filter((v) => !needs.some((n) => head(n) === head(v)))];
  return all.length > 6 ? [...all.slice(0, 5), 'And ' + (all.length - 5) + ' more on the agent floor.'] : all;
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
            : 'Optional · local service on port 8765',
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
      ]
    : [
        [
          'monitor',
          'Mac features',
          'Live terminals, Apple Calendar, optional Apple Intelligence and Daybook',
          'Set up',
          macGuide,
        ],
      ];
  opts.push(['phone', 'Health', 'Import daily summaries or log a day', 'Set up', healthConnect]);
  const b = sheet(
    'Connections',
    '<div class="integrations"></div>' +
      (mac
        ? '<p class="subtext">Daybook must be running locally on this Mac. Connect only if you recognize the service. Disconnecting Calendar stops reads here. Revoke OS access in System Settings.</p>'
        : ''),
    [done]
  );
  const root = $('.integrations', b);
  for (const [sym, title, status, name, action] of opts) {
    const row = make(
      'div',
      { class: 'provider' },
      ico(sym) +
        '<div><b>' +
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
  keepFocus($('#assistantSpace'), drawAssist, false);
}
function drawAssist() {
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
          '<button ' +
          (assistantPage === id ? 'aria-current="page" ' : '') +
          'data-page="' +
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
    '<div class="voicebar">' +
    '<form id="askbar"><button type="button" id="talk" class="iconbutton"></button><input id="asktext" placeholder="Ask Jarvis…" autocomplete="off" aria-label="Ask Jarvis" maxlength="4000">' +
    iconbtn('audio', 'Voice settings', 'voicebuttons') +
    '<button id="askbtn" type="submit" class="primary">Ask</button></form>' +
    '<div class="askchips" role="group" aria-label="Quick questions"></div>' +
    '<div class="voicefoot"><button id="capabilities">What can I ask?</button><span></span><button id="speaker"></button></div>' +
    '</div>';
  root.append(deck);
  $('#asktext').value = assistantDraft;
  $('#asktext').oninput = (e) => {
    assistantDraft = e.target.value;
    if (commandCapture) stopCapture();
  };
  // Up brings the last question back to edit. Escape clears the draft, then closes the answer.
  $('#asktext').onkeydown = (e) => {
    if (composing(e) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key === 'ArrowUp' && !e.target.value && lastReply?.question) {
      e.preventDefault();
      if (commandCapture) stopCapture();
      e.target.value = assistantDraft = lastReply.question;
      e.target.setSelectionRange(assistantDraft.length, assistantDraft.length);
    } else if (e.key === 'Escape' && !e.defaultPrevented && (!commandCapture || commandCapture.wake) && !speaking && (e.target.value || lastReply)) {
      e.preventDefault();
      e.stopPropagation();
      // Waiting for the wake phrase isn't listening to you, so it stays on.
      if (e.target.value) {
        e.target.value = assistantDraft = '';
        armWake();
      } else eraseReply();
      $('#asktext')?.focus();
    }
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
const eveningNow = (d = new Date()) => d.getHours() >= 17;
function updateDeck() {
  keepFocus($('#deck'), drawDeck);
}
function drawDeck() {
  if (!$('#deck')) return;
  setText('#greeting p', greet());
  const late = eveningNow();
  const chips = [late ? 'Wrap up my day' : 'Brief me', Floor.waiting(watch).length ? 'Who needs me?' : 'What are my agents doing?', 'What’s next?'];
  const row = $('.askchips');
  if (row && row.textContent !== chips.join('')) {
    row.replaceChildren(
      ...chips.map((text) => {
        const b = make('button', { type: 'button', class: 'thinButton' }, esc(text));
        b.onclick = () => attempt(() => askJarvis(text));
        return b;
      })
    );
  }
  const left = $('.hudpane.left'),
    right = $('.hudpane.right'),
    today = dayKey();
  const top = appointments().slice(0, 2);
  // Events are in Agenda above. Exercise stays in the brief.
  const items = topFacts(collectBrief().facts.filter((f) => !f.key.startsWith('event') && f.key !== 'move')).slice(0, 2);
  left.innerHTML =
    '<article class="hudtile"><header>' +
    ico('calendar') +
    'Agenda' +
    iconbtn('more', 'Agenda options', 'a-options') +
    '</header>' +
    '<h3>' +
    displayDay(today, { weekday: 'long' }) +
    '<small>' +
    displayDay(today, { month: 'long', day: 'numeric' }) +
    '</small></h3>' +
    (calendarOn
      ? top.length
        ? top
            .map(
              (e) =>
                '<button class="appointment"><time>' +
                (eventDay(e) > today ? nearDay(eventDay(e)) + ' · ' : '') +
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
            (f, i) =>
              '<button class="hudrow twoLine" data-t="' +
              i +
              '"><span class="trunc">' +
              esc(f.title) +
              '</span><small class="trunc">' +
              esc(f.why) +
              '</small></button>'
          )
          .join('')
      : '<p class="text-small">Nothing needs you right now</p>') +
    '<button class="thinButton toPlan">' +
    ico('grid') +
    'Weekly planner</button></article>';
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
  $$('[data-t]', left).forEach((btn) => (btn.onclick = () => attempt(items[Number(btn.dataset.t)].run)));
  on('.add-t', () => taskDialog(), left);
  on('.toPlan', showPlanner, left);
  const active = [...sessionMap.values()].filter((s) => s.live);
  const agentList = active.length ? active.slice(0, 3) : agents.map((k) => ({ k, p: proj() }));
  right.innerHTML =
    '<article class="hudtile"><header>' +
    ico('activity') +
    'Agents' +
    iconbtn('floor', 'Agent floor', 'agentsFloor') +
    iconbtn('grid', 'All sessions', 'agentsAll') +
    '</header>' +
    agentList
      .map(
        ({ k, id, p, live }, i) =>
          '<button class="hudrow" data-a="' +
          i +
          '">' +
          ico(k) +
          '<span>' +
          names[k] +
          (live ? '<small class="trunc">' + esc(p.name) + '</small>' : '') +
          '</span>' +
          (id
            ? '<small data-status="' + id + '"></small>'
            : '<small>' + (mac ? 'Idle' : 'Preview') + '</small>') +
          '</button>'
      )
      .join('') +
    '</article><article class="hudtile"><header>' +
    ico('bolt') +
    'Quick actions</header>' +
    // From 5 PM the first row is the evening check. The brief stays in the Jarvis menu and ⌘K.
    (late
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
  on('.agentsAll', () => reveal('activity'), right);
  on('.agentsFloor', () => reveal('floor'), right);
  $$('[data-a]', right).forEach(
    (btn) =>
      (btn.onclick = () => {
        const { p, k } = agentList[+btn.dataset.a];
        switchWorkspace(p.id);
        reveal(k, 'frame');
      })
  );
  on('#daily', showPriorities);
  on('#wrapUp', () => attempt(() => askJarvis('Wrap up my day')));
  on('#recap', () => askJarvis('Weekly review'));
  on('#focusRow', timerMenu);
  updateActivity();
  captureUI();
}

function showCommands() {
  const b = sheet(
    'Jarvis commands',
    '<input class="edit" id="commandFilter" type="search" placeholder="Filter commands" aria-label="Filter commands" autofocus>' +
      '<div id="choices"></div><p class="subtext">' +
      (appleAI
        ? 'Select a line to edit it first. On-device Apple Intelligence can answer other questions.'
        : 'Select a line to edit it first. Open-ended answers need Apple Intelligence on a supported Mac, or a model connected through Daybook.') +
      '</p>',
    [['Connections', connections], done]
  );
  const draw = (q = '') => {
    const box = $('#choices', b);
    box.replaceChildren();
    for (const [group, lines] of Object.entries(commandGroups)) {
      const shown = lines.filter((v) => (group + ' ' + v).toLowerCase().includes(q.toLowerCase()));
      if (!shown.length) continue;
      box.append(make('div', { class: 'mhead' }, esc(group)));
      for (const ex of shown) {
        const btn = make('button', { class: 'mitem' }, esc(ex));
        btn.onclick = () => draftQuestion(ex);
        box.append(btn);
      }
    }
    if (!box.children.length) box.append(make('p', { class: 'helptext' }, 'No matching commands.'));
  };
  $('#commandFilter', b).oninput = (e) => draw(e.target.value.trim());
  draw();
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
  voiceDraft = null;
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
// A spoken reminder waits for a spoken or clicked answer. Nothing saves by itself.
let voiceDraft = null;
function confirmVoiceTask(q, draft) {
  const when = draft.due ? taskWhen(draft) : 'No date',
    card = { draft, heard: false };
  showReply(
    q,
    draft.title + '\n' + when + ' · Personal' + (draft.assumed ? '\nYou didn’t say am or pm.' : ''),
    true,
    null,
    'Say “save”, “edit” or “cancel”',
    draft.title + ', ' + when + '. Save it?'
  );
  card.reply = lastReply;
  voiceDraft = card;
  renderReply();
}
// Drawn with the reply, so leaving the page and returning keeps them.
function voiceChoices(card) {
  const foot = $('#answer .replyFoot');
  for (const [text, word] of [['Cancel', 'cancel'], ['Edit', 'edit'], ['Save', 'save']]) {
    const b = make('button', { class: 'thinButton' }, text);
    b.onclick = () => attempt(() => answerVoiceTask(card, word));
    foot?.append(b);
  }
}
function answerVoiceTask(card, word) {
  // An old card can never act on a newer request.
  if (lastReply !== card.reply) return;
  // A save that fails leaves the card, so nothing said is lost.
  const item = word === 'save' ? saveTask(card.draft) : null;
  voiceDraft = null;
  const q = card.reply.question;
  // The microphone was open for this answer only.
  stopCapture();
  silence();
  if (word === 'cancel') return showReply(q, 'Nothing saved.');
  const done = (t) => showReply(q, 'Saved “' + t.title + '” · ' + taskWhen(t) + '.', false, ['Open planner', showPlanner]);
  if (word === 'edit') {
    showReply(q, 'Nothing saved yet. Finish it in the window.');
    return taskDialog(null, null, card.draft, done);
  }
  showReply(q, 'Saved “' + item.title + '” · ' + taskWhen(item) + '.', true, [
    'Undo',
    () => {
      // It may have moved to a workspace since.
      for (const home of [S.plan, ...S.projects]) home.tasks = home.tasks.filter((t) => t.id !== item.id);
      planChanged();
      showReply(q, 'Removed “' + item.title + '”.');
    },
  ]);
}
function eraseReply() {
  lastAsk = { command: null, at: 0 };
  if (voiceDraft) stopCapture();
  voiceDraft = null;
  ++currentRun;
  thinking = false;
  silence();
  lastReply = null;
  localHistory = [];
  renderReply();
  captureUI();
  armWake();
}
function renderReply() {
  drawReply();
  settleFocus();
}
function drawReply() {
  const e = $('#answer');
  if (!e) return;
  const open = !!lastReply;
  e.hidden = !open;
  $('#deck').classList.toggle('has-reply', open);
  if (!open) {
    e.replaceChildren();
    return;
  }
  const { question, reply, button, tag, spoken } = lastReply;
  e.innerHTML =
    '<div class="splitrow"><span class="trunc question"></span>' +
    iconbtn('close', 'Clear answer and local conversation') +
    '</div>' +
    '<div class="replyText lines" aria-live="polite"></div><div class="replyFoot"><span></span>' +
    (!thinking ? iconbtn('volume', 'Read answer aloud', 'readAnswer') : '') +
    (button ? '<button class="thinButton act"></button>' : '') +
    '</div>';
  $('.question', e).textContent = question;
  $('.replyText', e).textContent = reply;
  $('.replyFoot span', e).textContent = tag || '';
  if (button) {
    on('.act', button[1], e).textContent = button[0];
  }
  if (voiceDraft && voiceDraft.reply === lastReply) voiceChoices(voiceDraft);
  for (const line of lastReply.near || []) {
    const b = make('button', { class: 'thinButton' }, esc(line));
    b.onclick = () => draftQuestion(line);
    $('.replyText', e).append(b);
  }
  on('.splitrow button', eraseReply, e);
  on(
    '.readAnswer',
    () => {
      if (!speaking) return speakReply(spoken || reply);
      silence();
      armWake();
    },
    e
  );
}
// spoken replaces the reply for speech when it holds terminal text.
function showReply(q, reply, aloud = false, button = null, tag = '', spoken = '') {
  thinking = false;
  lastReply = { question: q, reply, button, tag, spoken };
  renderReply();
  captureUI();
  if (speakOn && aloud && S.area === 'jarvis' && assistantPage === 'command' && !document.hidden)
    speakReply(spoken || reply);
  else armWake();
}
// soft: say nothing when no place matches, so the words can be a question.
function navigateTo(text, soft = false) {
  const key = text.toLowerCase();
  // Only an exact workspace name may take over one of Jarv's own places.
  const reserved = [
    'jarvis', 'command', 'claude', 'claude code', 'codex', 'agent floor', 'agents floor', 'floor', 'office',
    'agent office', 'the office', 'markets', 'market desk', 'stocks', 'market tracker', 'creator', 'creator studio',
    'social', 'social media manager', 'coding station', 'agents', 'planner', 'tasks', 'goals', 'habits', 'journal',
    'memory', 'routines', 'health', 'fitness', 'agenda', 'calendar', 'coderabbit', 'github', 'pull requests', 'prs',
  ].includes(key);
  const close = reserved ? '' : matchWorkspace(text, S.projects.map((x) => x.name));
  const p = S.projects.find(
    (x) => x.name.toLowerCase() === key || key === x.name.toLowerCase() + ' in coding station' || x.name === close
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
  if (!p && ['settings', 'preferences'].includes(key)) settings();
  else if (!p && key === 'voice settings') return voiceSettings();
  else if (!p && ['to-do list', 'todo list', 'to do list', 'todos', 'task list', 'list'].includes(key)) showPlanner();
  else if (key === 'coding station' || key === 'agents') goArea('station');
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
  else if (soft) return false;
  else
    showReply('Open ' + text, 'I couldn’t match an app or workspace by that name.', false, [
      'Search',
      palette,
    ]);
}
// The exact name first. Otherwise every item that holds all the words, and the person picks.
function namedItems(rows, said, title) {
  const plain = (v) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(),
    words = plain(said).split(' ').filter((w) => w && !['the', 'my', 'a', 'an', 'that'].includes(w)),
    exact = rows.filter((r) => title(r).toLowerCase() === said.toLowerCase());
  if (exact.length || !words.length) return exact;
  return rows.filter((r) => {
    const own = plain(title(r)).split(' ');
    return words.every((w) => own.includes(w));
  });
}
// "Move gym to Friday" opens the task with the new date filled in. Save is still a click.
function moveTask(q, c) {
  const found = namedItems(openTasks(), c.body, ([t]) => t.title);
  if (!found.length)
    return showReply(q, 'There’s no open task called “' + c.body + '”. Jarv can’t move calendar events.', false, ['Open planner', showPlanner]);
  const edit = ([t, p]) => {
    const due = c.day || (t.due >= dayKey() ? t.due : dayKey());
    taskDialog(t, p || null, { due, ...(c.time ? { time: c.time } : {}), ...(c.assumed ? { assumed: true } : {}) }, (v) =>
      showReply(q, 'Moved “' + v.title + '” · ' + taskWhen(v) + '.', false, ['Open planner', showPlanner])
    );
  };
  if (found.length === 1) return edit(found[0]);
  const b = sheet('Which task?', '<p>Choose the task to move.</p>', [cancel]);
  for (const row of found.slice(0, 12)) {
    const btn = make('button', { class: 'mitem secondary' }, esc((row[1]?.name || 'Personal') + ' · ' + row[0].title));
    btn.onclick = () => edit(row);
    b.append(btn);
  }
}
// Platforms and times only. Titles and captions stay in Creator Studio.
function postingPlan(range) {
  const today = dayKey(),
    last = { today, tomorrow: shiftDay(today, 1), week: shiftDay(today, 6) }[range] || '9999',
    first = range === 'tomorrow' ? last : today,
    rows = Creator.queue(S.posts).filter((v) => v.day >= first && v.day <= last && (range !== 'next' || v.at > Date.now())),
    shown = rows.slice(0, range === 'next' ? 1 : 8),
    when = { today: ' today', tomorrow: ' tomorrow', week: ' in the next seven days' }[range] || '';
  if (!rows.length) return 'No posts planned' + when + '.';
  return (
    shown.map((v) => nearDay(v.day) + ' at ' + displayTime(new Date(v.at)) + ' · ' + (v.k === 'ig' ? 'Instagram' : 'TikTok')).join('\n') +
    (range !== 'next' && rows.length > shown.length ? '\n' + (rows.length - shown.length) + ' more in Creator Studio.' : '') +
    '\nJarv reminds you. It doesn’t post for you.'
  );
}
// soft: say nothing when nothing has that name, so the words can be a question.
function confirmCheck(q, key, soft = false) {
  const matches = [
    ...namedItems(openTasks(), key, ([t]) => t.title)
      .map(([t, p]) => ({
        label: (p?.name || 'Personal') + ' · ' + t.title,
        complete: () => toggleTask(t, true),
      })),
    ...namedItems(S.plan.habits.filter((h) => !h.days.includes(dayKey())), key, (h) => h.title)
      .map((h) => ({ label: 'Today · ' + h.title, complete: () => toggleHabit(h, dayKey()) })),
  ];
  if (!matches.length && soft) return false;
  if (!matches.length) {
    showReply(q, 'There’s no open task or unchecked habit with that name.', false, [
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
// The question before this one, for follow-ups such as "and Friday?". Kept in memory for ten minutes.
let lastAsk = { command: null, at: 0 };
async function askJarvis(input, fromVoice = false, depth = 0) {
  if (!input.trim()) return;
  if (input.length > 4000) throw Error('Keep a Jarvis request under 4,000 characters.');
  const q = input.trim(),
    plain = q.replaceAll('’', "'");
  // "Open it" presses the Open button under the answer on screen.
  if (/^(?:open|show)(?: me)? (?:it|that|them)[.!?]*$/i.test(plain) && /^Open /.test(lastReply?.button?.[0] || '')) {
    silence();
    assistantDraft = '';
    if ($('#asktext')) $('#asktext').value = '';
    return lastReply.button[1]();
  }
  let c = parseCommand(plain);
  if (c.kind === 'ask' && Date.now() - lastAsk.at < 600000)
    c = followUp(plain, lastAsk.command, S.projects.map((p) => p.name)) || c;
  lastAsk = ['agenda', 'agents'].includes(c.kind) ? { command: c, at: Date.now() } : { command: null, at: 0 };
  if (S.area !== 'jarvis' || assistantPage !== 'command') goArea('jarvis', 'command');
  const id = beginRun(q);
  const answer = (v, b, priv = false, spoken = '') => showReply(q, v, fromVoice && !priv, b, '', spoken);
  const openQuestion = async () => {
    if (appleAI) {
      thinking = true;
      captureUI();
      const result = await api('answer', { text: q, history: localHistory.slice(-2) });
      if (id !== currentRun) return;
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
    {
      const near = suggestCommands(q);
      showReply(
        q,
        near.length
          ? 'I didn’t catch a command in that. Did you mean one of these?'
          : 'That isn’t a built-in command. Open questions need Apple Intelligence or Daybook.',
        false,
        near.length ? ['All commands', showCommands] : mac ? ['Connections', connections] : ['See commands', showCommands]
      );
      lastReply.near = near;
      renderReply();
    }
  };
  try {
    switch (c.kind) {
      case 'priorities':
        showPriorities();
        break;
      case 'study':
        studyDialog(null, c.body);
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
        if (id === currentRun) {
          const r = c.kind === 'brief' ? brief() : null;
          answer(
            r ? r.text : c.free ? freeReport(c) : agendaReport(c),
            r
              ? r.button
              : !calendarOn
                ? ['Connections', connections]
                : c.free
                  ? ['Find a time', () => suggestTime('Focus block', S.duration, null, null, c.day || '')]
                  : ['Open planner', showPlanner]
          );
        }
        break;
      case 'log':
        // The numbers go straight to the form, never into the reply or speech.
        showReply(q, 'Check the day and the total, then save.', false, ['Open Health', () => goArea('health')]);
        logDay(shiftDay(dayKey(), -c.ago), c.values, ['minutes', 'distance']);
        break;
      case 'idea': {
        const post = saveIdea(c.format, c.body);
        answer('Saved as a draft ' + c.format + '. Nothing is planned or posted.', [
          'Open it',
          () => (goArea('creator'), compose(post)),
        ]);
        break;
      }
      case 'focused': {
        const days = c.body === 'week' ? weekDays(dayKey()) : [dayKey()],
          total = days.reduce((n, d) => n + (S.plan.focus?.[d] || 0), 0),
          when = c.body === 'week' ? ' this week' : ' today';
        answer(
          total ? spanText(total) + ' of finished focus sessions' + when + '.' : 'No finished focus sessions' + when + '. Start one with “start a 25 minute focus timer”.',
          ['Open planner', showPlanner]
        );
        break;
      }
      case 'evening':
        if (calendarOn) await loadCalendar(false).catch(() => toast('Check calendar access in Connections.'));
        if (id === currentRun) {
          const r = evening();
          answer(r.text, r.button);
        }
        break;
      case 'agent':
        await agentCommand(c);
        break;
      case 'agents':
        {
          const r = agentReport(c);
          if (!r) {
            await openQuestion();
            break;
          }
          answer(
            r.text,
            r.key
              ? ['Open ' + names[floorDesk(r.key).k], () => floorOpen(r.key)]
              : ['Agent floor', () => (goArea('station'), reveal('floor'))],
            false,
            r.spoken
          );
        }
        break;
      case 'pair':
        pairAgents(proj(), c.body || proj().draft);
        break;
      case 'theme': {
        // A workspace named like the theme ("Moonrise") keeps its command.
        const named = matchWorkspace(c.name, S.projects.map((p) => p.name));
        if (named) {
          if ((await navigateTo(named, true)) === false) await openQuestion();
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
      case 'passAgent': {
        // The window's own Handoff dialog, in this workspace only. It makes a draft to review and
        // put on the desk with its own click. Nothing is pasted and Return is never pressed.
        const from = c.target === 'codex' ? 'claude' : 'codex',
          place = proj();
        if (!mac) {
          macGuide();
          break;
        }
        if (!running(place, from)) {
          answer(names[from] + ' isn’t running in ' + place.name + ', so there is nothing to hand off.', [
            'Coding Station',
            () => goArea('station'),
          ]);
          break;
        }
        goArea('station');
        // Focus rests on the window frame, so closing the dialog never leaves it in the terminal.
        reveal(from, 'frame');
        handoffDialog(place, from);
        break;
      }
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
        if ((await navigateTo(c.body, c.soft)) === false) await openQuestion();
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
      case 'timer': {
        const left = formatLeft(remaining);
        if (c.body === 'left') answer(timerEnd ? left + ' left on the focus timer.' : 'The focus timer isn’t running.');
        else if (c.body === 'pause') {
          if (timerEnd) toggleTimer();
          answer(remaining ? 'Focus timer paused at ' + formatLeft(remaining) + '.' : 'That focus session has finished.');
        } else {
          if (!timerEnd) toggleTimer();
          answer('Focus timer running. ' + formatLeft(remaining) + ' left.');
        }
        break;
      }
      case 'clock':
        answer('It’s ' + displayTime(new Date()) + ' on ' + displayDay(dayKey(), { weekday: 'long', month: 'long', day: 'numeric' }) + '.');
        break;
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
        if (fromVoice && extractTask(c.body).title && !extractTask(c.body).unclear) {
          confirmVoiceTask(q, extractTask(c.body));
          break;
        }
        taskDialog(null, null, extractTask(c.body), (t) =>
          answer('Saved “' + t.title + '” · ' + taskWhen(t) + '.', ['Open planner', showPlanner])
        );
        break;
      case 'complete':
        if (confirmCheck(q, c.body, c.soft) === false) await openQuestion();
        break;
      case 'move':
        moveTask(q, c);
        break;
      case 'posts':
        answer(postingPlan(c.range), ['Open Creator Studio', () => goArea('creator')]);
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
        // "What do you know about duration" is a question unless a memory answers it.
        if (!matches.length && c.soft) {
          await openQuestion();
          break;
        }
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
        await openQuestion();
    }
  } catch (e) {
    if (id === currentRun) {
      showReply(
        q,
        String(e.message || e),
        false,
        daybookOn ? ['Ask Daybook', () => daybookTurn(q)] : ['See commands', showCommands]
      );
      // A command that already left Jarvis (a handoff) says it where he is looking.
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
    '<header class="dashTitle"><div><h1>Memory &amp; routines</h1></div><div class="buttonrow"><button id="mdOut" class="secondary">' +
    ico('download') +
    'Export</button>' +
    '<button id="addMemory" class="primary">' +
    ico('plus') +
    'New memory</button></div></header>' +
    '<p class="helptext">Private notes and reusable requests. Only what you explicitly save appears here.</p>' +
    '<input id="msearch" type="search" class="edit" placeholder="Find a memory or routine" aria-label="Filter memories and routines">' +
    '<div class="memoColumns"></div>';
  on('#mdOut', exportMemory);
  on('#addMemory', () => saveMemory(null));
  $('#msearch').hidden = $('#mdOut').hidden = !S.plan.memory.length && !S.plan.routines.length;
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
      const card = dashboardCard(title, mem ? 'layers' : 'bolt', '', 'Add ' + (mem ? 'memory' : 'routine'));
      on('.iconbutton', add, card);
      cols.append(card);
      const host = $('.cardplace', card);
      const rows = list.filter((m) => matchesQuery([m.title || '', m.text].join(' '), query));
      if (!rows.length)
        emptyLine(
          host,
          query
            ? 'No matches.'
            : mem
              ? 'Try “remember that my best focus time is the morning.” Search it here, or say “recall focus.”'
              : 'Save a command like “Start a 25 minute focus timer.” Give it a name and use it by voice.',
          query ? null : add,
          mem ? 'Save a memory' : 'New routine'
        );
      rows.forEach((r) => {
        const row = make(
          'div',
          { class: 'memrow' },
          '<div class="splitrow"><b>' +
            esc(mem ? displayDay(r.day) : r.title) +
            '</b>' +
            iconbtn('more', 'Options') +
            '</div>' +
            '<p class="lines">' +
            esc(r.text) +
            '</p>' +
            (mem ? '' : '<button class="thinButton runRoutine">' + ico('play') + 'Run</button>')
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
  $('#coreStatus').innerHTML = (hot ? ico('dictation') : speaking ? ico('audio') : ico('atom')) + label;
  buttonLabel($('#talk'), hot || speaking ? 'stop' : 'dictation', control, false);
  $('#orbButton').title = control;
  $('#orbButton').setAttribute('aria-label', control);
  setText(
    '.voicefoot>span',
    daybookOn ? 'Daybook connected' : appleAI ? 'Apple Intelligence' : 'Built-in commands'
  );
  buttonLabel($('#speaker'), speakOn ? 'volume' : 'mute', speakOn ? 'Voice on' : 'Voice off');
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
        'Save',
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
  // Listen once for the answer to a spoken reminder.
  if (
    voiceDraft &&
    !voiceDraft.heard &&
    agreedToVoice &&
    !speaking &&
    !commandCapture &&
    !document.hidden &&
    S.area === 'jarvis' &&
    !$('#sheet').open
  ) {
    voiceDraft.heard = true;
    wakeTimer = setTimeout(() => voiceDraft && !commandCapture && attempt(() => beginCapture('jarvis', false)), 250);
    return;
  }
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
  } else {
    const word = voiceDraft && confirmWord(q);
    if (word) attempt(() => answerVoiceTask(voiceDraft, word));
    else attempt(() => askJarvis(q, true));
  }
}
