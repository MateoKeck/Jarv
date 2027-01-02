'use strict';
// Reading sources changes nothing. Facts are sorted by urgency. Each button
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
// At most one quiet agent, so terminals cannot crowd out the day.
function agentFacts(flags, skip = new Set()) {
  let quiet = false;
  return flags.filter((f) => {
    // rankFacts drops skipped agents. They must not use up the one quiet place.
    if (skip.has('agent' + f.key + ':' + f.turn)) return true;
    if (f.reason === 'failed' || f.reason === 'done') return true;
    if (quiet) return false;
    return (quiet = true);
  });
}
if (typeof module !== 'undefined' && module.exports) module.exports = { rankFacts, agentFacts };

// The order every view uses: the brief, the Jarvis home screen and the spoken brief.
function topFacts(facts) {
  if (skipDay !== dayKey()) {
    skipDay = dayKey();
    skippedPriorities.clear();
  }
  // Dates are slow to format, so only the facts on show get their words.
  const words = (v) => (typeof v === 'function' ? v() : v);
  return rankFacts(facts, skippedPriorities).map((f) => ({ ...f, why: words(f.why), say: words(f.say) }));
}
// A title inside a sentence drops its own full stop.
const sayTitle = (t) => t.trim().replace(/[.!?…]+$/, '') || t.trim();
// One invitation can sit on two calendars. It is still one event.
function eventsToday() {
  const seen = new Set();
  return appointments().filter((e) => {
    const key = [e.title, e.start, e.end].join('\n');
    return eventDay(e) <= dayKey() && !seen.has(key) && seen.add(key);
  });
}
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
  // `say` is the same fact as a sentence, for the spoken brief.
  const add = (key, tier, icon, title, why, put, run, say = 'Start with ' + sayTitle(title) + '.', finish = null) =>
    facts.push({ key, tier, icon, title, why, put, run, say, finish });
  const report = (icon, label, detail, action) => sources.push({ icon, label, detail, action });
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
      () => (p ? p.name : 'Personal') + ' · ' + (late ? 'Overdue · ' : t.due ? 'Due · ' : '') + taskWhen(t),
      'Review task',
      () => reviewPriorityTask(t, p),
      () => 'Start with ' + sayTitle(t.title) + (!t.due ? '' : ', ' + (t.due < today ? 'overdue since ' : 'due ') + taskWhen({ ...t, minutes: 0 }).replace(/^(?:Today|Yesterday)/, (v) => v.toLowerCase())) + '.',
      () => {
        if (!taskOpen(t)) return toast('That task is already done or deleted.');
        toggleTask(t, true);
        toast('Done: ' + t.title);
      }
    );
  }
  for (const h of S.plan.habits) {
    if (h.start <= today && !h.days.includes(today))
      add('habit-' + h.id, 8, 'reset', h.title, 'Habit · No check-in today', 'Review habit', () =>
        !S.plan.habits.includes(h) || h.days.includes(dayKey()) ? toast('That habit is already checked in or deleted.') : ask('Check in today?', h.title, 'Mark done', () => {
          examplePlan = null;
          if (!h.days.includes(dayKey())) toggleHabit(h, dayKey());
        }),
        'Start with ' + sayTitle(h.title) + ', a habit you haven’t checked in today.'
      );
  }

  const events = calendarOn ? eventsToday() : [];
  report(
    'calendar',
    'Calendar',
    calendarOn
      ? events.length +
          (events.length === 1 ? ' event left · ' : ' events left · ') +
          (agenda.length >= 300 ? 'Partial' : displayTime(new Date(calendarReadAt)))
      : 'Unavailable · ' + (mac ? 'Connect Calendar' : 'Mac only'),
    () =>
      calendarOn ? sheet('Agenda', '<p class="lines">' + esc(agendaReport()) + '</p>', [done]) : connections()
  );
  let later = false;
  for (const e of events) {
    if (e.allDay) continue;
    const conflict = events.find(
      (other) => other !== e && !other.allDay && other.start < e.end && other.end > e.start
    );
    const soon = e.start <= now + 1800000;
    // One ordinary event is enough. The rest are in the calendar row, and they aren't work to do now.
    if (!soon && !conflict) {
      if (later) continue;
      later = true;
    }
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
        ),
      // An overlap later today can come before the next event, so it isn't called next.
      (e.start <= now ? 'Now: ' : soon || !conflict ? 'Next up: ' : 'Check ') +
        sayTitle(e.title) +
        (e.start <= now ? '' : ' at ' + displayTime(new Date(e.start))) +
        (conflict ? ', which overlaps ' + sayTitle(conflict.title) : '') +
        '.'
    );
  }

  const sessions = [...sessionMap.values()].filter((s) => s.live).length,
    flags = mac ? Floor.waiting(watch) : [];
  report(
    'floor',
    'Coding agents',
    mac
      ? sessions || flags.length
        ? sessions + ' running · ' + flags.length + ' to check'
        : resumable().length
          ? 'None running · Start last time’s ' + resumable().length
          : 'None running'
      : 'Unavailable · Mac only',
    () => (!sessions && !flags.length && resumable().length ? resumeDialog() : (goArea('station'), reveal('floor')))
  );
  for (const f of agentFacts(flags, skippedPriorities)) {
    const { p, k } = floorDesk(f.key);
    if (p)
      add(
        'agent' + f.key + ':' + f.turn,
        f.reason === 'failed' ? 2 : 6,
        k,
        names[k] + ' in ' + p.name,
        'Coding agent · ' + Floor.why(f),
        'Open agent',
        () => floorOpen(f.key),
        'Check ' + names[k] + ' in ' + p.name + ': ' + Floor.why(f).replace(/^./, (v) => v.toLowerCase()).replaceAll(' · ', ', ').replace(/(\d)h\b/, '$1 hr').replace(/(\d)m\b/, '$1 min').replace(/(\d)s\b/, '$1 sec') + '.'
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
        () => investigate(p, s, pr),
        (pr.ci === 'failed' ? 'Checks failed on ' : 'Changes were requested on ') + s.repo.split('/').pop() + ' number ' + pr.number + '.'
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
  report('pulls', 'GitHub', github, repoOptions);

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
  report('pulse', 'Health', movement, briefHealthOptions);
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
        () => openPostReminder(r.ref),
        'Your ' + r.platform + ' post ' + (r.at < now ? 'was' : 'is') + ' planned for ' + postDate(r.at).replace(' · ', ' at ') + '.'
      );
  }
  const soon = S.markets.events.filter((e) => e.brief && e.day >= today && e.day <= shiftDay(today, 1));
  if (soon.length) {
    report('market', 'Market Desk', soon.length + ' personal catalysts today or tomorrow', openCatalysts);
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
        },
        'Prepare for ' + sayTitle(eventLabel(e)).replace(' · ', ' ') + (e.day === today ? ' today.' : ' tomorrow.')
      );
  }
  return { facts, sources };
}
// An answer can outlive the task it offers.
const taskOpen = (t) => !t.done && allTasks().some(([x]) => x === t);
function reviewPriorityTask(t, p) {
  if (!taskOpen(t)) return toast('That task is already done or deleted.');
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
  ].map(([icon, label, detail]) => ({ icon, label, detail, action: notice }));
  return { facts, sources };
}

function drawBrief() {
  const root = $('#briefPage');
  if (!briefOpen() || !root) return;
  const focused = root.contains(document.activeElement) ? document.activeElement?.dataset.keep : '';
  const demo = sampleBrief;
  const { facts, sources } = demo ? exampleBrief() : collectBrief();
  const ranked = topFacts(facts);
  const hidden = facts.some((f) => skippedPriorities.has(f.key));
  const sample = () => {
    sampleBrief = !sampleBrief;
    drawBrief();
    attempt(() => checkBrief());
  };
  root.innerHTML =
    '<div class="briefHeading"><div><p class="dayline">' +
    ico('sun') +
    displayDay(dayKey(), { weekday: 'long', month: 'long', day: 'numeric' }) +
    '</p><h1>' +
    (demo ? 'Example day' : 'Daily brief') +
    '</h1></div>' +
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
    '<div class="briefColumns"><div><section class="priorityCard"><header><h2>What needs you</h2>' +
    '<button class="mutelink" data-keep="rank">' +
    ico('info') +
    'Why these?</button></header><ol></ol>' +
    (hidden ? '<button class="mutelink" data-keep="restore">Bring back skipped items</button>' : '') +
    '</section><section class="planTimeCard"></section></div>' +
    '<aside class="priorityCard"><header><h2>Sources</h2></header><div class="briefSources"></div></aside></div>';
  const hook = (id, action) => on('[data-keep="' + id + '"]', action, root);
  hook('sample', sample);
  hook('alerts', alertSettings);
  const refresh = hook('refresh', () => checkBrief(true));
  if (refresh) refresh.disabled = checkingBrief;
  hook('rank', () =>
    sheet(
      'What gets priority?',
      '<p>The next three actions come from local rules. Meetings, timed tasks and posting reminders within 30 minutes lead, followed by failed checks, conflicts or requested changes, overdue work and today’s plans. Exercise, habits and undated tasks come last.</p>' +
        '<p>Use Skip to see an alternative until tomorrow or until you reopen the app. Missing readings are excluded. Nothing changes until you confirm it.</p>',
      [done]
    )
  );
  hook('restore', () => {
    facts.forEach((f) => skippedPriorities.delete(f.key));
    drawBrief();
    ($('.doItem', root) || $('[data-keep="rank"]', root))?.focus();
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
        '</button>' +
        (f.finish ? '<button class="mutelink finishItem">' + ico('check') + 'Mark done</button>' : '') +
        '<button class="mutelink skipItem">Skip</button></div></div>'
    );
    if (f.finish)
      on('.finishItem', () => {
        f.finish();
        drawBrief();
        ($('.finishItem', root) || $('.doItem', root) || $('[data-keep="add"]', root))?.focus();
      }, row).dataset.keep = 'finish' + f.key;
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
      '<li class="calmDay"><h3>' +
      (hidden ? 'Suggestions skipped' : 'No priorities from your available sources') +
      '</h3><p>Add a task or connect a source to start building your brief.</p>' +
      (demo ? '' : '<button class="secondary" data-keep="add">' + ico('plus') + 'Add a task</button>') +
      '</li>';
    hook('add', () => taskDialog());
  }
  for (const { icon, label, detail, action } of sources) {
    const b = make(
      'button',
      { 'data-keep': 'source' + label },
      ico(icon) + '<span><b>' + esc(label) + '</b><span>' + esc(detail) + '</span></span>'
    );
    b.onclick = () => attempt(action);
    $('.briefSources', root).append(b);
  }
  const plan = $('.planTimeCard', root);
  plan.innerHTML =
    '<div><h2>Make room for a focus block</h2>' +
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
