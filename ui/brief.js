'use strict';
// Scout reads only. Advisor sorts facts by urgency. Each Operator button
// opens a review surface, never a terminal or an external service.
let sampleBrief = false,
  checkingBrief = false,
  calendarReadAt = 0;
const skippedPriorities = new Set();
let skipDay;
const briefOpen = () => S.area === 'jarvis' && assistantPage === 'brief';
const connectedRepos = () => S.projects.filter((p) => watched[p.id]);

// Stable tie-breaking preserves calendar start times, task dates and GitHub's
// update order within a tier. Never pad a short list with imaginary work.
function rankFacts(facts, skip) {
  return facts
    .filter((f) => !skip.has(f.key))
    .sort((a, b) => a.tier - b.tier)
    .slice(0, 3);
}

// The evening wrap-up ("Wrap up my day"): a lead sentence over a few rows, for replyBlocks.
// Every input is already a label: desk names and states from the floor, task titles and
// clock times. Terminal output never reaches this. events is null without a calendar.
function dayWrap({ headline = '', agents = [], left = [], tomorrow = [], events = null, habits = [] }) {
  const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const some = (list, max) =>
    list.slice(0, max).join(', ') + (list.length > max ? ' and ' + (list.length - max) + ' more' : '');
  const rows = [
    ...agents.slice(0, 3),
    ...(agents.length > 3 ? ['And more in All sessions'] : []),
    ...(left.length
      ? [
          'Left today · ' +
            some(
              left.map((t) => t.title + (t.note ? ' (' + t.note + ')' : '')),
              3
            ),
        ]
      : []),
    ...(tomorrow.length
      ? [
          'Tomorrow · ' +
            some(
              tomorrow.map((t) => (t.when ? t.when + ' ' : '') + t.title),
              3
            ),
        ]
      : []),
    ...(events?.length ? ['Tomorrow’s calendar · ' + some(events, 2)] : []),
    ...(habits.length ? ['Habits not checked in today · ' + some(habits, 4)] : []),
  ];
  // A sentence, not "a · b · c", so replyBlocks reads it as the lead line.
  const lead =
    (headline ? headline.replaceAll(' · ', ', ') : 'No agents running') +
    '. ' +
    count(left.length, 'task') +
    ' left today, ' +
    tomorrow.length +
    ' tomorrow.';
  if (!rows.length) rows.push('Nothing left for today and nothing planned for tomorrow yet.');
  return [lead, ...rows].join('\n');
}
if (typeof module !== 'undefined' && module.exports) module.exports = { rankFacts, dayWrap };

function showPriorities() {
  sampleBrief = false;
  goArea('jarvis', 'brief');
}
function goPlanner() {
  examplePlan = null;
  plannerDate = dayKey();
  showPlanner();
}
async function checkBrief(force = false) {
  if (!briefOpen() || sampleBrief || checkingBrief || !mac) return;
  checkingBrief = true;
  try {
    if (calendarOn && (force || Date.now() - calendarReadAt >= pullsTTL))
      await loadCalendar(false).catch(() => {});
    for (const p of connectedRepos()) {
      if (!briefOpen() || sampleBrief || document.hidden) break;
      await refreshPull(p, force);
    }
  } finally {
    checkingBrief = false;
    if (briefOpen()) drawBrief();
  }
}
function collectBrief() {
  const today = dayKey(),
    now = Date.now(),
    tasks = openTasks(),
    facts = [],
    sources = [];
  const add = (key, tier, icon, title, why, put, run) =>
    facts.push({ key, tier, icon, title, why, put, run });
  // state is on, off or error. Sources that don't say are off when they report Unavailable or Hidden.
  const report = (icon, label, detail, action, state) =>
    sources.push({
      icon,
      label,
      detail,
      action,
      state: state || (/^(Unavailable|Hidden)\b/.test(detail) ? 'off' : 'on'),
    });
  const due = tasks.filter(([t]) => t.due && t.due <= today);
  report('tasks', 'Planner', due.length + ' due or overdue · ' + tasks.length + ' open', goPlanner);
  for (const [t, p] of tasks) {
    if (t.due > today) continue;
    const late = t.due && (t.due < today || (t.time && Date.parse(t.due + 'T' + t.time) < now));
    const soon = t.time && !late && Date.parse(t.due + 'T' + t.time) <= now + 1800000;
    add(
      t.id,
      soon ? 1 : late ? 4 : t.due ? 6 : 9,
      'tasks',
      t.title,
      (p ? p.name : 'Personal') + ' · ' + (late ? 'Overdue · ' : t.due ? 'Due · ' : '') + taskWhen(t),
      'Review task',
      () => reviewPriorityTask(t, p)
    );
  }
  for (const h of S.plan.habits) {
    if (h.start <= today && !h.days.includes(today))
      add('habit-' + h.id, 8, 'reset', h.title, 'Habit · No check-in today', 'Review habit', () =>
        ask('Check in today?', h.title, 'Mark done', () => {
          examplePlan = null;
          if (!h.days.includes(dayKey())) toggleHabit(h, dayKey());
        })
      );
  }

  const events = calendarOn ? appointments().filter((e) => eventDay(e) <= today) : [];
  report(
    'calendar',
    'Calendar',
    calendarOn
      ? events.length +
          ' events left · ' +
          (agenda.length >= 300 ? 'Partial' : displayTime(new Date(calendarReadAt)))
      : 'Unavailable · ' + (mac ? 'Connect Calendar' : 'Mac only'),
    () =>
      calendarOn ? sheet('Agenda', '<p class="lines">' + esc(agendaReport()) + '</p>', [done]) : connections()
  );
  for (const e of events) {
    if (e.allDay) continue;
    const conflict = events.find(
      (other) => other !== e && !other.allDay && other.start < e.end && other.end > e.start
    );
    const soon = e.start <= now + 1800000;
    add(
      'event' + e.start + ':' + e.title,
      soon ? 0 : conflict ? 3 : 5,
      'calendar',
      e.title,
      'Calendar · ' + eventInfo(e) + (conflict ? ' · Overlaps ' + conflict.title : ''),
      'Review event',
      () =>
        sheet(
          e.title,
          '<p>' +
            esc(displayTime(new Date(e.start)) + ' – ' + displayTime(new Date(e.end))) +
            '</p>' +
            (conflict
              ? '<p>Overlaps ' + esc(conflict.title) + '. Check Apple Calendar to change an event.</p>'
              : ''),
          [
            cancel,
            [
              'Draft follow-up',
              () => taskDialog(null, null, { title: 'Follow up on ' + e.title, due: today }),
              'primary',
            ],
          ]
        )
    );
  }

  const projects = connectedRepos();
  let inspected = 0,
    total = 0,
    unavailable = 0,
    waiting = 0;
  for (const p of projects) {
    const s = pullStates.get(p.id);
    if (!s || s.busy) {
      waiting++;
      continue;
    }
    if (s.error || now - s.at >= pullsTTL || s.repo !== watched[p.id]) {
      unavailable++;
      continue;
    }
    total += s.total;
    inspected += s.rows.length;
    for (const pr of s.rows) {
      // A requested review can refer to an older revision. Keep it in the
      // monitor, but only rank it alongside checks observed on this head.
      if (pr.ci === 'unknown' || (pr.ci !== 'failed' && !pr.changes)) continue;
      add(
        'pr' + p.id + ':' + pr.number + pr.head,
        pr.ci === 'failed' ? 2 : 3,
        'pulls',
        pr.title,
        s.repo +
          ' #' +
          pr.number +
          ' · ' +
          pr.head.slice(0, 7) +
          ' · ' +
          (pr.ci === 'failed' ? 'Checks failed' : 'Changes requested'),
        'Draft handoff',
        () => investigate(p, s, pr)
      );
    }
  }
  const github = !projects.length
    ? 'Unavailable · ' + (mac ? 'Link repository' : 'Mac only')
    : [
        inspected || projects.length > waiting + unavailable ? inspected + ' of ' + total + ' open PRs' : '',
        waiting ? waiting + ' waiting' : '',
        unavailable ? unavailable + ' unavailable' : '',
      ]
        .filter(Boolean)
        .join(' · ');
  // Linked repositories that all failed to load are not a working source.
  report(
    'pulls',
    'GitHub',
    github,
    repoOptions,
    projects.length && unavailable >= projects.length ? 'error' : ''
  );
  briefAgents(add, report);

  let movement = 'Hidden · Show exercise progress';
  if (S.briefHealth) {
    const row = S.health[today]?.minutes;
    movement = row
      ? measurement('minutes', row.value) + ' / ' + S.goals.minutes + ' min · ' + row.source
      : 'Exercise unavailable today';
    if (
      row &&
      row.value < S.goals.minutes &&
      !due.some(([t]) => /^(walk|workout|run|exercise)$/i.test(t.title))
    )
      add('move', 7, 'pulse', 'Make time for movement', movement + ' · May be partial', 'Find time', () =>
        suggestTime('Workout', 30)
      );
  }
  report(
    'pulse',
    'Health',
    movement,
    briefHealthOptions,
    S.briefHealth && !S.health[today]?.minutes ? 'off' : ''
  );
  const reminders = Creator.briefPlans(S.posts, today);
  if (reminders.length) {
    report('creator', 'Creator Studio', reminders.length + ' due today or earlier', () => {
      openView('creator');
      studio.stats = false;
      compose();
    });
    for (const r of reminders)
      add(
        r.ref,
        r.at < now ? 4 : r.at <= now + 1800000 ? 1 : 6,
        'creator',
        'Review planned ' + r.platform + ' post',
        'Local reminder · ' + postDate(r.at),
        'Open draft',
        () => openPostReminder(r.ref)
      );
  }
  const soon = S.markets.events.filter((e) => e.brief && e.day >= today && e.day <= shiftDay(today, 1));
  // Market Desk is always a source, so the brief is one click from the yields and SPY he
  // watches. It names only the date of his own saved readings, never a live number.
  const saved = Object.values(S.markets.tape).filter((x) => x.via !== 'Simulation' && x.points.length),
    through = saved.reduce((d, x) => (x.points.at(-1)[0] > d ? x.points.at(-1)[0] : d), '');
  report(
    'market',
    'Market Desk',
    soon.length
      ? soon.length + ' personal catalysts today or tomorrow'
      : through
        ? 'Readings to ' + displayDay(through) + ' · Market brief'
        : 'Unavailable · Add readings',
    soon.length ? openCatalysts : () => openSavedMarket()
  );
  if (soon.length) {
    for (const e of soon)
      add(
        'market' + e.id,
        e.day === today ? 4 : 6,
        'market',
        eventLabel(e),
        'Personal catalyst · ' + marketDay(e.day),
        'Prepare',
        () => {
          openCatalysts();
          catalystDetails(e);
        }
      );
  }
  return { facts, sources };
}
function reviewPriorityTask(t, p) {
  sheet(t.title, '<p>' + esc((p ? p.name : 'Personal') + ' · ' + taskWhen(t)) + '</p>', [
    ['Details', () => taskDialog(t, p)],
    ['Find time', () => suggestTime(t.title, t.minutes || 25, t, p)],
    [
      'Mark done',
      () => {
        hideSheet();
        toggleTask(t, true);
      },
      'primary',
      'check',
    ],
  ]);
}
function briefHealthOptions() {
  sheet(
    'Health in your brief',
    '<p>Optionally show today’s recorded exercise minutes, source and target on this screen. These readings are excluded from spoken briefs, examples and agent handoffs.</p>',
    [
      cancel,
      [
        'Open Health',
        () => {
          hideSheet();
          showSampleHealth = false;
          healthDate = dayKey();
          goArea('health');
        },
      ],
      [
        S.briefHealth ? 'Hide exercise' : 'Show exercise',
        () => {
          S.briefHealth = !S.briefHealth;
          hideSheet();
          save();
          drawBrief();
        },
        'primary',
      ],
    ]
  );
}
function repoOptions() {
  if (!mac) return macGuide();
  const b = sheet('Pull requests', '<div class="slotTimes"></div>', [done]);
  for (const p of S.projects) {
    const s = pullStates.get(p.id);
    const label =
      p.name +
      ' · ' +
      (watched[p.id] || 'Link repository') +
      (s?.error ? ' · Unavailable' : s?.at ? ' · ' + displayTime(new Date(s.at)) : '');
    const btn = make('button', { class: 'secondary repo-option' }, esc(label));
    btn.onclick = () => {
      hideSheet();
      if (!watched[p.id]) return linkGitHub(p);
      switchWorkspace(p.id);
      reveal('pulls');
    };
    $('.slotTimes', b).append(btn);
  }
}
function exampleBrief() {
  const notice = () => toast('Example only. Choose Use my day to work with your records.');
  const facts = [
    ['calendar', 'Weekly planning call', 'Calendar · In 15 minutes', 'Review event'],
    ['pulls', 'Restore the calendar build', 'example/desk #12 · a72eadb · Checks failed', 'Preview handoff'],
    ['tasks', 'Review the earnings calendar', 'Personal · Due today', 'Review task'],
    ['pulse', 'Make time for movement', 'Exercise · Below the current target', 'Find time'],
  ].map(([icon, title, why, put], i) => ({
    key: 'example-' + i,
    tier: i,
    icon,
    title,
    why,
    put,
    run:
      i === 1
        ? () =>
            sheet(
              'Example agent draft',
              '<p class="lines">' +
                esc(pullGoal('example/desk', { head: 'a72eadb' + '0'.repeat(33), number: 12 })) +
                '</p><p class="subtext">Nothing is sent or saved.</p>',
              [done]
            )
        : notice,
  }));
  const sources = [
    ['tasks', 'Planner', '1 due today · 2 open'],
    ['calendar', 'Calendar', '1 event left'],
    ['pulls', 'GitHub', '1 of 1 open PRs'],
    ['pulse', 'Health', '17 / 30 min · Example'],
  ].map(([icon, label, detail]) => ({ icon, label, detail, action: notice, state: 'on' }));
  return { facts, sources };
}

function drawBrief() {
  const root = $('#briefPage');
  if (!briefOpen() || !root) return;
  const focused = root.contains(document.activeElement) ? document.activeElement?.dataset.keep : '';
  if (skipDay !== dayKey()) {
    skipDay = dayKey();
    skippedPriorities.clear();
  }
  const demo = sampleBrief;
  const { facts, sources } = demo ? exampleBrief() : collectBrief();
  const ranked = rankFacts(facts, skippedPriorities);
  const hidden = facts.some((f) => skippedPriorities.has(f.key));
  const sample = () => {
    sampleBrief = !sampleBrief;
    drawBrief();
    attempt(() => checkBrief());
  };
  // Display only: only a working source gets the live dot and counts as connected.
  const offline = ({ state }) => state !== 'on';
  const live = sources.filter((x) => !offline(x)).length;
  const summary =
    (ranked.length
      ? ranked.length + (ranked.length === 1 ? ' priority' : ' priorities')
      : hidden
        ? 'All suggestions skipped'
        : 'Nothing urgent') +
    ' · ' +
    live +
    ' of ' +
    sources.length +
    ' sources connected';
  root.innerHTML =
    '<div class="briefHeading"><div><p class="dayline">' +
    ico('sun') +
    displayDay(dayKey(), { weekday: 'long', month: 'long', day: 'numeric' }) +
    '</p><h1>' +
    (demo ? 'Example day' : 'Daily brief') +
    '</h1><p class="briefSummary">' +
    esc(summary) +
    '</p></div>' +
    '<div class="buttonrow"><button class="' +
    (demo ? 'example' : 'secondary') +
    '" data-keep="sample">' +
    (demo ? 'Use my day' : 'Example day') +
    '</button>' +
    (demo ? '' : '<button class="secondary" data-keep="alerts">' + ico('timer') + 'Briefing time</button>') +
    (demo || !mac
      ? ''
      : '<button class="secondary" data-keep="refresh">' +
        ico('reset') +
        (checkingBrief ? 'Checking…' : 'Refresh') +
        '</button>') +
    '</div></div>' +
    '<div class="briefColumns"><div><section class="priorityCard"><header><div><span class="briefLabel">Advisor</span><h2>What needs you</h2></div>' +
    '<button class="iconbutton" data-keep="rank" aria-label="What gets priority?" title="What gets priority?">' +
    ico('info') +
    '</button></header><ol></ol>' +
    (hidden ? '<button class="mutelink" data-keep="restore">Bring back skipped items</button>' : '') +
    '</section><section class="planTimeCard"></section></div>' +
    '<aside class="priorityCard"><header><div><span class="briefLabel">Scout</span><h2>Sources</h2></div></header><div class="briefSources"></div></aside></div>';
  const hook = (id, action) => on('[data-keep="' + id + '"]', action, root);
  hook('sample', sample);
  hook('alerts', alertSettings);
  const refresh = hook('refresh', () => checkBrief(true));
  if (refresh) refresh.disabled = checkingBrief;
  hook('rank', () =>
    sheet(
      'What gets priority?',
      '<p>The next three actions come from local rules. Meetings, timed tasks and posting reminders within 30 minutes lead, followed by failed checks or agent exits, conflicts, requested changes or an unsent paste, overdue work, then agents with new output and today’s plans. Exercise, habits and undated tasks come last.</p>' +
        '<p>Use Skip to see an alternative until tomorrow or until you reopen the app. Missing readings are excluded. The Operator prepares changes for your approval.</p>',
      [done]
    )
  );
  hook('restore', () => {
    facts.forEach((f) => skippedPriorities.delete(f.key));
    drawBrief();
  });
  const list = $('ol', root);
  for (const f of ranked) {
    const row = make(
      'li',
      { class: 'briefItem' },
      '<div class="taskIcon">' +
        ico(f.icon) +
        '</div>' +
        '<div><span>' +
        esc(f.why) +
        '</span><h3>' +
        esc(f.title) +
        '</h3>' +
        '<div class="buttonrow"><button class="doItem secondary">' +
        esc(f.put) +
        '</button><button class="mutelink skipItem">Skip</button></div></div>'
    );
    on('.doItem', f.run, row).dataset.keep = 'do' + f.key;
    on(
      '.skipItem',
      () => {
        skippedPriorities.add(f.key);
        drawBrief();
        ($('.skipItem', root) || $('[data-keep="restore"]', root))?.focus();
      },
      row
    ).dataset.keep = 'skip' + f.key;
    list.append(row);
  }
  if (!ranked.length) {
    list.innerHTML =
      '<li class="calmDay"><span class="emptyBadge">' +
      ico('check') +
      '</span><h3>' +
      (hidden ? 'Suggestions skipped' : 'No priorities from your available sources') +
      '</h3><p>Add a task or connect a source to start building your brief.</p>' +
      (demo ? '' : '<button class="secondary" data-keep="add">' + ico('plus') + 'Add a task</button>') +
      '</li>';
    hook('add', () => taskDialog());
  }
  for (const source of sources) {
    const { icon, label, detail, action } = source,
      off = offline(source);
    // "Unavailable · Connect Calendar" reads as status + next step, not as an error.
    const [state, ...next] = detail.split(' · ');
    const text = off
      ? '<span class="srcState">' +
        esc(state === 'Unavailable' ? 'Not connected' : state) +
        '</span>' +
        (next.length ? ' · <span class="srcAction">' + esc(next.join(' · ')) + '</span>' : '')
      : esc(detail);
    const b = make(
      'button',
      { 'data-keep': 'source' + label, class: off ? 'off' : 'on' },
      '<i class="srcIcon">' +
        ico(icon) +
        '</i><span><b>' +
        esc(label) +
        '</b><span>' +
        text +
        '</span></span>' +
        ico('next')
    );
    b.onclick = () => attempt(action);
    $('.briefSources', root).append(b);
  }
  const plan = $('.planTimeCard', root);
  plan.innerHTML =
    '<div><span class="briefLabel">Operator</span><h2>Make room for a focus block</h2>' +
    '<p>' +
    (demo
      ? 'Switch back to your day to plan a block.'
      : 'Review three time options around your commitments.') +
    '</p></div>' +
    '<button class="primary" data-keep="block">' +
    ico('timer') +
    (demo ? 'Use my day' : 'Find time') +
    '</button>';
  hook('block', demo ? sample : () => suggestTime('Focus block', S.duration));
  if (focused)
    $$('[data-keep]', root)
      .find((b) => b.dataset.keep === focused)
      ?.focus({ preventScroll: true });
}
