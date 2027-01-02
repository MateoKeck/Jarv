'use strict';
let plannerDate = dayKey(),
  examplePlan = null,
  agenda = [],
  calendarOn = false,
  alertsOn = false;
const selectedPlan = () => examplePlan || S.plan;
const allTasks = () => [
  ...S.plan.tasks.map((t) => [t, null]),
  ...S.projects.flatMap((p) => p.tasks.map((t) => [t, p])),
];
const taskOrder = (x, y) =>
  x.done - y.done || (x.due || '9999').localeCompare(y.due || '9999') || x.time.localeCompare(y.time);
const orderedTasks = (list) => [...list].sort(taskOrder);
// "13:30" as "1:30 PM". Times are never shown in 24-hour form, even for a skipped local time.
const clock12 = (hhmm) => {
  const m = /^(\d\d):(\d\d)$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return ((h + 11) % 12) + 1 + ':' + m[2] + (h < 12 ? ' AM' : ' PM');
};
const taskClock = (t) =>
  localTimeExists(t.due, t.time)
    ? displayTime(new Date(t.due + 'T' + t.time + ':00'))
    : clock12(t.time) + ' (choose another local time)';
const taskWhen = (t) =>
  t.due
    ? displayDay(t.due) +
      (t.time ? ' at ' + taskClock(t) : '') +
      (t.minutes ? ' · ' + t.minutes + ' min' : '')
    : 'No date';
// Today, Tomorrow, Yesterday, a weekday name within the coming week, else "Jan 5".
function relDay(day, today = dayKey()) {
  if (day === today) return 'Today';
  if (day === shiftDay(today, 1)) return 'Tomorrow';
  if (day === shiftDay(today, -1)) return 'Yesterday';
  if (day > today && day <= shiftDay(today, 6)) return displayDay(day, { weekday: 'long' });
  return displayDay(day);
}
// The short due line for planner rows and the Jarvis tile: "Today at 9:00 AM · 90 min",
// "Overdue · Yesterday". dayless drops the day when a group header already says it.
function dueLabel(t, dayless = false) {
  if (!t.due) return '';
  const late = !t.done && t.due < dayKey();
  const day = dayless ? '' : relDay(t.due);
  // Built from parts so a task with minutes but no day or time never starts with a separator.
  const when = day ? day + (t.time ? ' at ' + taskClock(t) : '') : t.time ? taskClock(t) : '';
  return [late && 'Overdue', when, t.minutes && t.minutes + ' min'].filter(Boolean).join(' · ');
}
function planChanged() {
  save();
  nav();
  for (const p of S.projects) if (getPane(p, 'tasks')) fillPane(p, 'tasks');
  refreshAssist();
  if (alertsOn) attempt(syncAlerts);
}
function toggleTask(t, checked) {
  t.done = checked;
  t.completed = checked ? dayKey() : '';
  planChanged();
}
function taskRow(list, t, p, opts = {}) {
  const isSample = !!opts.sample;
  const row = make(
    'li',
    { class: 'taskrow' + (t.done ? ' done' : '') },
    '<input type="checkbox" aria-label="' +
      esc(t.title) +
      '"' +
      (t.done ? ' checked' : '') +
      '>' +
      '<button class="checktext"></button>' +
      (isSample ? '' : iconbtn('more', 'Options for ' + t.title))
  );
  // Under a group header ("Today", "Overdue") the row leaves out what the header already says.
  const when = !t.due
    ? ''
    : isSample
      ? taskWhen(t)
      : opts.grouped
        ? // Done rows sit under "Done", which names no day, so they keep theirs.
          dueLabel(t, !t.done && t.due === dayKey()).replace(/^Overdue · /, '')
        : dueLabel(t);
  const due =
    t.due || (p && opts.cross) ? [opts.cross && p ? p.name : '', when].filter(Boolean).join(' · ') : '';
  const btn = $('.checktext', row);
  $('input', row).dataset.focus = t.id;
  btn.innerHTML =
    '<span>' +
    esc(t.title) +
    '</span>' +
    (due
      ? '<small class="' +
        (!isSample && !t.done && t.due && t.due < dayKey() ? 'warn' : '') +
        '">' +
        esc(due) +
        '</small>'
      : '');
  $('input', row).onchange = (e) => {
    if (isSample) {
      t.done = e.target.checked;
      t.completed = t.done ? plannerDate : '';
      refreshAssist();
      return;
    }
    toggleTask(t, e.target.checked);
  };
  btn.onclick = () =>
    isSample ? toast('Example task. Use My planner to edit your tasks.') : taskDialog(t, p);
  on(
    '.iconbutton',
    (b) =>
      menu(b, [
        ['Edit details', () => taskDialog(t, p), 'pencil'],
        ...(!t.done ? [['Find time', () => suggestTime(t.title, t.minutes || 25, t, p), 'timer']] : []),
        ['Draft prompt', () => stageText(t.title, 'both', p || proj()), 'both'],
        [
          'Remove task…',
          () =>
            ask(
              'Delete task?',
              t.title,
              'Delete',
              () => {
                const owner = p || S.plan;
                owner.tasks = owner.tasks.filter((q) => q !== t);
                planChanged();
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
  list.append(row);
  return row;
}
function taskDialog(existing = null, project = null, seed = {}, after = () => {}) {
  const t = {
    title: '',
    due: dayKey(),
    time: '',
    goal: '',
    ...existing,
    ...seed,
  };
  const body = sheet(
    existing ? 'Task details' : 'New task',
    field('What needs doing?', 'taskTitle', t.title, 'maxlength="500" autofocus') +
      '<div class="grid2">' +
      field('Due date', 'due', t.due, 'type="date"') +
      field('Local time', 'dueTime', t.time, 'type="time"') +
      '</div>' +
      field(
        'Length in minutes (optional)',
        'taskLength',
        t.minutes || '',
        'type="number" min="1" max="480" step="1" placeholder="Reminder only"'
      ) +
      '<label class="field"><span>List</span><select id="taskProject" class="select"><option value="">Personal</option>' +
      S.projects
        .map(
          (p) =>
            '<option value="' +
            p.id +
            '" ' +
            (p === project ? 'selected' : '') +
            '>' +
            esc(p.name) +
            '</option>'
        )
        .join('') +
      '</select></label>' +
      '<label class="field"><span>Goal</span><select id="taskGoal" class="select"><option value="">No goal</option>' +
      S.plan.goals
        .map(
          (g) =>
            '<option value="' +
            g.id +
            '" ' +
            (t.goal === g.id ? 'selected' : '') +
            '>' +
            esc(g.title) +
            '</option>'
        )
        .join('') +
      '</select></label>' +
      '<p class="subtext">' +
      (alertsOn ? 'Mac notifications are on for timed tasks.' : 'Timed tasks alert while Jarv is open.') +
      ' This saves a Jarv task. Your calendar stays unchanged.</p>',
    [
      cancel,
      [
        existing ? 'Save' : 'Add task',
        () => {
          const title = $('#taskTitle', body).value.trim(),
            due = $('#due', body).value,
            time = $('#dueTime', body).value;
          if (!title || title.length > 500) throw Error('Enter a task with 1 to 500 characters.');
          if (
            !$('#due', body).validity.valid ||
            !$('#dueTime', body).validity.valid ||
            (due && !isDay(due)) ||
            (time && !due)
          )
            throw Error('Choose a valid date for a timed task.');
          if (time && !localTimeExists(due, time))
            throw Error('That local time doesn’t exist on this date. Choose another time.');
          const len = $('#taskLength', body);
          if (!len.validity.valid || (len.value && !time))
            throw Error('Add a start time and use 1 to 480 minutes, or clear the length.');
          const goal = $('#taskGoal', body).value;
          const owner = S.projects.find((p) => p.id === $('#taskProject', body).value) || S.plan;
          const prior = project || S.plan;
          const item = existing || planTask(title);
          if (existing && owner !== prior) prior.tasks = prior.tasks.filter((x) => x !== item);
          if (!existing || owner !== prior) owner.tasks.unshift(item);
          Object.assign(item, { title, due, time, goal });
          if (len.value) item.minutes = Number(len.value);
          else delete item.minutes;
          hideSheet();
          examplePlan = null;
          if (due) plannerDate = due;
          planChanged();
          toast('Saved in ' + (owner === S.plan ? 'Personal' : owner.name));
          after(item);
        },
        'primary',
      ],
    ]
  );
  enterSubmit($('#taskTitle', body));
}
function goalDialog(type, item = null, initial = '') {
  const habit = type === 'habit';
  textDialog(
    (item ? 'Edit ' : 'New ') + type,
    habit ? 'What do you want to do each day?' : 'What do you want to achieve?',
    item?.title || initial,
    200,
    (v) => {
      examplePlan = null;
      if (item) item.title = v;
      else
        S.plan[type + 's'].push(
          habit ? { id: uid(), title: v, days: [], start: dayKey() } : { id: uid(), title: v, done: false }
        );
      planChanged();
      toast((habit ? 'Habit' : 'Goal') + ' saved.');
    }
  );
}
function planMenu(anchor, mode) {
  const add = () => taskDialog(null, null, { due: examplePlan ? dayKey() : plannerDate });
  menu(anchor, [
    ['New task', add, 'tasks'],
    ['Find time for a task', () => suggestTime(), 'timer'],
    ['New daily habit', () => goalDialog('habit'), 'reset'],
    ['New goal', () => goalDialog('goal'), 'target'],
    [
      'Journal entry',
      () => {
        examplePlan = null;
        plannerDate = dayKey();
        showPlanner();
        $('#journal').focus();
      },
      'pencil',
    ],
    null,
    [
      'Today',
      () => {
        plannerDate = dayKey();
        showPlanner();
      },
      'calendar',
    ],
    [examplePlan ? 'My planner' : 'View example week', togglePlanExample, 'sample'],
    ['Daily briefing and alerts', alertSettings, 'timer'],
    ['Export journal', exportJournal, 'download'],
  ]);
}
function habitMenu(h, btn) {
  if (examplePlan) {
    toast('Example habit. Use My planner to edit your habits.');
    return;
  }
  menu(btn, [
    h.title,
    [streak(h.days, dayKey()) + ' day streak', null, 'bolt'],
    ['Rename', () => goalDialog('habit', h), 'pencil'],
    [
      'Remove habit…',
      () =>
        ask(
          'Remove habit?',
          'This also removes the check-ins for ' + h.title + '.',
          'Remove',
          () => {
            S.plan.habits = S.plan.habits.filter((x) => x !== h);
            planChanged();
          },
          true
        ),
      'trash',
      '',
      'danger',
    ],
  ]);
}
function toggleHabit(h, d) {
  if (d > dayKey()) return;
  if (h.days.includes(d)) h.days = h.days.filter((x) => x !== d);
  else {
    h.days.push(d);
    if (d < h.start) h.start = d;
  }
  examplePlan ? refreshAssist() : planChanged();
}
function goalMenu(g, btn) {
  if (examplePlan) {
    toast('Example goal. Use My planner to edit your goals.');
    return;
  }
  menu(btn, [
    ['Add task to goal', () => taskDialog(null, null, { goal: g.id, due: plannerDate }), 'plus'],
    [
      g.done ? 'Reopen' : 'Mark achieved',
      () => {
        g.done = !g.done;
        planChanged();
      },
      'check',
    ],
    ['Rename', () => goalDialog('goal', g), 'pencil'],
    [
      'Remove goal…',
      () =>
        ask(
          'Remove goal?',
          'Its tasks will remain in your lists.',
          'Remove',
          () => {
            allTasks().forEach(([t]) => {
              if (t.goal === g.id) t.goal = '';
            });
            S.plan.goals = S.plan.goals.filter((x) => x !== g);
            planChanged();
          },
          true
        ),
      'trash',
      '',
      'danger',
    ],
  ]);
}
function rollup(plan, pairs, dates) {
  const week = dates.filter((d) => d <= dayKey());
  const tasks = pairs.filter(([t]) => t.done && dates.includes(t.completed)).length;
  const marks = plan.habits.reduce((total, h) => total + week.filter((d) => h.days.includes(d)).length, 0);
  const slots = plan.habits.reduce((total, h) => total + week.filter((d) => h.start <= d).length, 0);
  const entries = dates.map((d) => plan.journal[d]).filter(Boolean);
  const journals = entries.filter((j) => j.text.trim()).length;
  const ratings = entries.map((e) => e.energy).filter((n) => n > 0);
  const energy = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : '—';
  return { tasks, marks, slots, journals, energy };
}
function weekReview(p = S.plan, day = dayKey()) {
  const days = weekDays(day),
    pairs = p === S.plan ? allTasks() : p.tasks.map((t) => [t, null]);
  const { tasks, marks, slots, journals, energy } = rollup(p, pairs, days);
  const due = pairs.filter(([t]) => !t.done && days.includes(t.due));
  const bits = [
    displayDay(days[0]) + ' – ' + displayDay(days[6]),
    tasks + ' tasks completed. ' + due.length + ' still due this week.',
    slots ? marks + ' of ' + slots + ' daily habit check-ins recorded.' : 'No habit check-ins due yet.',
    journals + ' journal entries.' + (energy === '—' ? '' : ' Average energy ' + energy + ' out of 5.'),
  ];
  if (due.length) bits.push('Next up, ' + due.sort(([a], [b]) => taskOrder(a, b))[0][0].title + '.');
  return bits.join('\n');
}
function showPlanner() {
  goArea('jarvis', 'planner');
}
function makeExample(day) {
  const ds = weekDays(day);
  const gh = ['Launch the daily briefing', 'Stay consistent with training', 'Read six books'].map(
    (title) => ({ id: uid(), title, done: false })
  );
  const tasks = [
    'Review the voice shortcut',
    'Test the weekly planner',
    'Write a demo script',
    'Finish a long run',
    'Choose the next book',
  ].map((t, i) => {
    const date = ds[i],
      task = planTask(t, date, '', gh[[0, 0, 0, 1, 2][i]].id);
    if (i === 0 || i === 1 || i === 3) {
      task.done = true;
      task.completed = date;
    }
    return task;
  });
  const dates = daysEnding(ds[6], 113);
  const habits = ['Walk outside', 'Read', 'Stretch', 'Journal'].map((title, i) => ({
    id: uid(),
    title,
    start: dates[0],
    days: dates.filter((_, j) => Math.sin(j + i * 1.9) > -0.5),
  }));
  const journal = {};
  ds.forEach(
    (x, i) =>
      (journal[x] = {
        text: [
          'Started the week with a walk.',
          '',
          'A quieter morning helped me focus.',
          '',
          '',
          'Walked by the bay.',
          'Make more time to read next week.',
        ][i],
        energy: [3, 4, 4, 2, 4, 5, 3][i],
      })
  );
  return { tasks, habits, goals: gh, journal };
}
function togglePlanExample() {
  if (examplePlan) {
    examplePlan = null;
    plannerDate = dayKey();
  } else {
    plannerDate = shiftDay(weekDays(dayKey())[0], -1);
    examplePlan = makeExample(plannerDate);
  }
  showPlanner();
}
// level: the card title's heading tag; Memory's cards are top-level sections (h2), Planner's sit under an h2.
function dashboardCard(label, icon, cls, plusLabel, level = 'h3') {
  const el = make(
    'article',
    { class: 'dashCard ' + (cls || '') },
    '<div class="cardtop"><' +
      level +
      '>' +
      ico(icon) +
      esc(label) +
      '</' +
      level +
      '>' +
      (plusLabel ? iconbtn('plus', plusLabel) : '') +
      '</div><div class="cardplace"></div>'
  );
  return el;
}
// A quiet count next to a card title ("5 open", "3 saved").
function cardCount(card, text) {
  if (text) $('.cardtop :is(h2, h3)', card).append(make('small', { class: 'cardCount' }, esc(text)));
}
function emptyLine(parent, msg) {
  parent.append(make('p', { class: 'helptext empty' }, esc(msg)));
}
// One empty state for Planner and Memory cards: badge, a short title, one line, next steps.
function emptyState(parent, icon, title, text, actions = []) {
  const box = make(
    'div',
    { class: 'cardEmpty' },
    '<span class="emptyBadge">' + ico(icon) + '</span><b>' + esc(title) + '</b><p>' + esc(text) + '</p>'
  );
  if (actions.length) {
    const row = make('div', { class: 'buttonrow' });
    for (const [label, fn, sym = 'plus', cls = 'secondary'] of actions) {
      const b = make('button', { class: cls }, (sym ? ico(sym) : '') + esc(label));
      b.onclick = () => attempt(fn);
      row.append(b);
    }
    box.append(row);
  }
  parent.append(box);
  return box;
}
const planIsEmpty = () =>
  !allTasks().length && !S.plan.habits.length && !S.plan.goals.length && !Object.keys(S.plan.journal).length;
function weekTag(days, today, sample) {
  if (sample) return 'Example';
  const monday = weekDays(today)[0];
  if (days.includes(today)) return 'This week';
  if (days[0] === shiftDay(monday, 7)) return 'Next week';
  if (days[0] === shiftDay(monday, -7)) return 'Last week';
  return '';
}
function renderPlanner(root) {
  const active = document.activeElement;
  const focusKey = root.contains(active) && (active.dataset.focus || active.id);
  const plan = selectedPlan(),
    days = weekDays(plannerDate),
    today = dayKey(),
    sample = !!examplePlan,
    fresh = !sample && planIsEmpty();
  const pairs = sample ? plan.tasks.map((t) => [t, null]) : allTasks();
  const stats = rollup(plan, pairs, days);
  const tag = weekTag(days, today, sample);
  root.innerHTML =
    '<header class="dashTitle"><div><h1>Weekly planner</h1></div><div class="buttonrow">' +
    // The example is a first-run preview. Once you have a plan it stays in the New menu.
    (sample || fresh
      ? '<button id="exampleWeek" class="' +
        (sample ? 'example' : 'secondary') +
        '">' +
        (sample ? ico('sample') + 'Example week · Use mine' : 'Example week') +
        '</button>'
      : '') +
    '<button class="secondary" id="review">' +
    ico('receipt') +
    'Report</button>' +
    '<button class="secondary" id="planFind">' +
    ico('timer') +
    'Find time</button>' +
    '<button id="planAdd" class="primary">' +
    ico('plus') +
    'New</button></div></header>' +
    '<div class="period">' +
    iconbtn('prev', 'Previous week') +
    '<strong>' +
    displayDay(days[0]) +
    ' – ' +
    displayDay(days[6], { month: 'short', day: 'numeric', year: 'numeric' }) +
    '</strong>' +
    iconbtn('next', 'Next week') +
    '<button class="mutelink go-today" data-focus="today">Today</button>' +
    (tag ? '<span class="weekTag' + (sample ? ' sample' : '') + '">' + tag + '</span>' : '') +
    '</div>' +
    '<div class="weekdash"><div class="dashCard snapshot"></div></div>';
  on('#review', () =>
    sheet(
      sample ? 'Example report' : 'Weekly report',
      '<p class="lines reportLines">' + esc(weekReview(plan, plannerDate)) + '</p>',
      [done]
    )
  );
  on('#planAdd', planMenu);
  on('#planFind', () => suggestTime());
  on('#exampleWeek', togglePlanExample);
  const select = (d) => {
    plannerDate = d;
    renderPlanner(root);
  };
  on('.period .iconbutton', () => select(shiftDay(plannerDate, -7)), root).dataset.focus = 'prev';
  on('.period .iconbutton:nth-of-type(2)', () => select(shiftDay(plannerDate, 7)), root).dataset.focus =
    'next';
  const goToday = on(
    '.go-today',
    () => {
      examplePlan = null;
      select(today);
    },
    root
  );
  goToday.disabled = !sample && plannerDate === today;
  const grid = $('.weekdash', root),
    summary = $('.snapshot', root);
  const adding = () => taskDialog(null, null, { due: sample ? today : plannerDate });
  if (fresh) {
    // First run: one clear start instead of a row of zeros.
    summary.classList.add('welcome');
    summary.innerHTML =
      '<span class="emptyBadge">' +
      ico('calendar') +
      '</span><div class="welcomeCopy"><h2>Plan your week</h2><p>Add what’s due, block out time to study, and check in on a daily habit. Give a task a time and Jarv reminds you.</p></div>' +
      '<div class="buttonrow"></div>';
    const row = $('.buttonrow', summary);
    for (const [label, fn, sym, cls] of [
      ['Add a task', adding, 'plus', 'primary'],
      ['Find time', () => suggestTime(), 'timer', 'secondary'],
      ['Track a habit', () => goalDialog('habit'), 'reset', 'secondary'],
      ['See an example', togglePlanExample, 'sample', 'mutelink'],
    ]) {
      const b = make('button', { class: cls }, ico(sym) + esc(label));
      b.onclick = () => attempt(fn);
      row.append(b);
    }
  } else {
    const open = pairs.filter(([t]) => !t.done && days.includes(t.due)).length;
    const rate = stats.slots
      ? Math.round((100 * stats.marks) / stats.slots) + '% of check-ins'
      : 'No habits due';
    const numbers = [
      ['Completed tasks', stats.tasks, 'tasks', open ? open + ' still due this week' : 'Nothing else due'],
      ['Habit check-ins', stats.marks + ' / ' + stats.slots, 'reset', rate],
      ['Journal entries', stats.journals, 'notes', 'of 7 days'],
      ['Average energy', stats.energy === '—' ? '' : stats.energy + ' / 5', 'bolt', 'From journal ratings'],
    ];
    summary.innerHTML = numbers
      .map(
        ([lbl, value, sym, note]) =>
          '<div><span>' +
          ico(sym) +
          esc(lbl) +
          '</span>' +
          (value === '' ? '<b class="novalue">No ratings</b>' : '<b>' + esc(value) + '</b>') +
          '<small>' +
          esc(note) +
          '</small></div>'
      )
      .join('');
  }
  const map = dashboardCard('Recent activity', 'grid', 'heatcard');
  grid.append(map);
  activityCalendar($('.cardplace', map), plan, pairs, days[6], select);
  const taskBox = dashboardCard('Tasks', 'tasks', 'duecard', 'Add task');
  grid.append(taskBox);
  on('.iconbutton', adding, taskBox);
  const todays = pairs.filter(([t]) =>
    t.done
      ? days.includes(t.completed)
      : !t.due || days.includes(t.due) || (days.includes(today) && t.due < today)
  );
  const openCount = todays.filter(([t]) => !t.done).length;
  cardCount(taskBox, openCount ? openCount + ' open' : '');
  const taskList = make('ul', { class: 'taskList' });
  $('.cardplace', taskBox).append(taskList);
  if (!todays.length)
    emptyState(
      $('.cardplace', taskBox),
      'tasks',
      days.includes(today) ? 'Nothing due this week' : 'Nothing due that week',
      'Tasks due this week show here, with anything undated. Give a task a time to block it out.',
      [['New task', adding]]
    );
  // In the current week, rows sit under Overdue, Today, Later this week, No date and Done.
  const group = ([t]) =>
    t.done
      ? 'Done'
      : !t.due
        ? 'No date'
        : t.due < today
          ? 'Overdue'
          : t.due === today
            ? 'Today'
            : 'Later this week';
  const sorted = todays.sort(([a], [b]) => taskOrder(a, b));
  const grouped = !sample && days.includes(today) && new Set(sorted.map(group)).size > 1;
  let last = '';
  for (const pair of sorted) {
    if (grouped && group(pair) !== last) {
      last = group(pair);
      taskList.append(
        make(
          'li',
          { class: 'taskGroup' + (last === 'Overdue' ? ' late' : '') },
          esc(last) + '<small>' + sorted.filter((x) => group(x) === last).length + '</small>'
        )
      );
    }
    taskRow(taskList, pair[0], pair[1], { cross: true, sample, grouped });
  }
  const hs = dashboardCard('Daily habits', 'reset', 'habitscard', 'Add habit');
  grid.append(hs);
  on('.iconbutton', () => goalDialog('habit'), hs);
  habitGrid($('.cardplace', hs), plan, days);
  const gs = dashboardCard('Goals', 'target', 'goalscard', 'Add goal');
  grid.append(gs);
  on('.iconbutton', () => goalDialog('goal'), gs);
  goalList($('.cardplace', gs), plan, pairs);
  const energy = dashboardCard('Daily energy', 'bolt', 'energycard');
  grid.append(energy);
  energyBars($('.cardplace', energy), days, plan, select);
  const journal = dashboardCard('Journal', 'pencil', 'journalcard');
  grid.append(journal);
  journalView(journal, plan, select, () => renderPlanner(root));
  if (focusKey) {
    const key = CSS.escape(focusKey);
    const target = $('[data-focus="' + key + '"], #' + key, root);
    // Today disables itself once you're on today; keep the keyboard in the date controls.
    (target?.disabled ? $('button[aria-label="Next week"]', root) : target)?.focus({ preventScroll: true });
  }
}

function habitGrid(area, plan, days) {
  if (!plan.habits.length) {
    emptyState(
      area,
      'reset',
      'Track a daily habit',
      'Check off each day. Tap a past day to fill in a missed one.',
      [['New habit', () => goalDialog('habit')]]
    );
    return;
  }
  const today = dayKey(),
    // Streaks count back from today. The example week counts back from its own Sunday.
    ref = plan === examplePlan && days[6] < today ? days[6] : today;
  const grid = make('div', { class: 'habitgrid' });
  grid.append(make('span'));
  for (const d of days)
    grid.append(
      make(
        'b',
        { class: d === today ? 'today-mark' : '' },
        displayDay(d, { weekday: 'narrow' }) + '<small>' + fromKey(d).getDate() + '</small>'
      )
    );
  area.append(grid);
  for (const h of plan.habits) {
    const run = streak(h.days, ref);
    const title = make(
      'button',
      { class: 'habitName', title: h.title + (run ? ' · ' + run + ' day streak' : '') },
      '<span class="trunc">' +
        esc(h.title) +
        '</span>' +
        (run > 1 ? '<small>' + ico('fire') + run + '-day streak</small>' : '')
    );
    title.onclick = () => habitMenu(h, title);
    grid.append(title);
    for (const day of days) {
      const on = h.days.includes(day),
        disabled = day > dayKey();
      const label = h.title + ' · ' + displayDay(day);
      const b = make(
        'button',
        {
          class: 'checkHabit' + (on ? ' checked' : '') + (day === today ? ' today' : ''),
          title: label,
          'aria-label': label,
          'aria-pressed': String(on),
          'data-focus': h.id + '-' + day,
        },
        on ? ico('check') : ''
      );
      b.disabled = disabled;
      b.onclick = () => toggleHabit(h, day);
      grid.append(b);
    }
  }
}
function goalList(area, plan, pairs) {
  for (const g of plan.goals) {
    const work = pairs.filter(([t]) => t.goal === g.id);
    const n = work.filter(([t]) => t.done).length;
    const tag = g.done ? 'Achieved' : work.length ? n + ' / ' + work.length : 'No tasks';
    const bar = make(
      'button',
      { class: 'goalBtn' + (g.done ? ' achieved' : ''), title: g.title + ' · ' + tag },
      '<span class="splitrow"><span class="trunc">' +
        esc(g.title) +
        '</span><small>' +
        (g.done ? ico('check') : '') +
        tag +
        '</small></span>' +
        '<span class="progress"><i style="width:' +
        (g.done ? 100 : (100 * n) / (work.length || 1)) +
        '%"></i></span>'
    );
    bar.onclick = () => goalMenu(g, bar);
    area.append(bar);
  }
  if (!plan.goals.length)
    emptyState(
      area,
      'target',
      'Set a goal',
      'Link tasks to it and watch the bar fill as you check them off.',
      [['New goal', () => goalDialog('goal')]]
    );
}
function activityCalendar(el, plan, pairs, end, select) {
  const counts = new Map(),
    inc = (day) => counts.set(day, 1 + (counts.get(day) || 0));
  pairs.forEach(([t]) => {
    if (t.done) inc(t.completed);
  });
  plan.habits.forEach((h) => h.days.forEach(inc));
  Object.entries(plan.journal).forEach(([d, j]) => {
    if (j.text.trim()) inc(d);
    if (j.energy) inc(d);
  });
  const grid = make('div', {
    class: 'heatmap',
    role: 'group',
    'aria-label': 'Activity over 24 weeks. Use the arrow keys to choose a day.',
  });
  el.append(grid);
  const dates = daysEnding(end, 24 * 7);
  dates.forEach((d, i) => {
    const n = counts.get(d) || 0,
      label = displayDay(d) + ' · ' + n + (n === 1 ? ' entry' : ' entries');
    const b = make('button', {
      title: label,
      'aria-label': label,
      tabindex: d === plannerDate ? 0 : -1,
      'data-focus': 'heat-' + d,
      class: 'heat heat' + Math.min(4, n) + (d === plannerDate ? ' current' : ''),
    });
    b.onclick = () => select(d);
    b.onkeydown = (e) => {
      const dir = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (dir) {
        e.preventDefault();
        grid.children[i + dir]?.focus();
      }
    };
    grid.append(b);
  });
  el.append(
    make(
      'div',
      { class: 'heatLegend', 'aria-hidden': 'true' },
      '<span>' +
        displayDay(dates[0]) +
        ' – ' +
        displayDay(end) +
        '</span><span class="stretch"></span>Less' +
        [0, 1, 2, 3, 4].map((n) => '<i class="heat heat' + n + '"></i>').join('') +
        'More'
    )
  );
}
function energyBars(el, days, plan, select) {
  const bars = make('div', { class: 'energybars' });
  let rated = 0;
  for (const d of days) {
    const value = plan.journal[d]?.energy || 0;
    if (value) rated++;
    const btn = make(
      'button',
      {
        class:
          (d === plannerDate ? 'chosen' : '') + (value ? '' : ' no-data') + (d === dayKey() ? ' today' : ''),
        'data-focus': 'bar-' + d,
        title: displayDay(d) + ' · ' + (value ? value + ' of 5' : 'No rating'),
      },
      '<small>' +
        (value || '') +
        '</small><span class="stick"><span style="height:' +
        value * 20 +
        '%"></span></span><span>' +
        displayDay(d, { weekday: 'narrow' }) +
        '</span>'
    );
    btn.onclick = () => select(d);
    bars.append(btn);
  }
  el.append(bars);
  if (!rated)
    el.append(make('p', { class: 'cardHint' }, 'Rate a day from 1 to 5 in the journal to fill this in.'));
}
function journalView(card, plan, select, rerender) {
  const slot = plannerDate;
  const head = $('.cardtop', card);
  const input = make('input', {
    type: 'date',
    class: 'dateField',
    'aria-label': 'Journal date',
    'data-focus': 'journalDate',
    value: slot,
  });
  input.onchange = () => {
    if (isDay(input.value)) select(input.value);
  };
  // "Today" or "Sat, Dec 27" beside the title: the date field alone reads as 12/27/2026.
  $('h3', head).append(
    make(
      'small',
      { class: 'cardCount' },
      esc(
        slot === dayKey() ? 'Today' : displayDay(slot, { weekday: 'short', month: 'short', day: 'numeric' })
      )
    )
  );
  head.append(input);
  const entry = plan.journal[slot] || { energy: 0, text: '' },
    body = $('.cardplace', card);
  body.innerHTML =
    '<div class="rate"><span>Energy</span>' +
    [1, 2, 3, 4, 5]
      .map(
        (n) =>
          '<button data-focus="rate-' +
          n +
          '" aria-label="Energy ' +
          n +
          ' of 5" class="' +
          (entry.energy === n ? 'chosen' : '') +
          '">' +
          n +
          '</button>'
      )
      .join('') +
    '</div>' +
    '<textarea id="journal" class="edit" maxlength="10000" aria-label="Journal entry" placeholder="What helped today? What would you change?"></textarea>';
  const persist = () => {
    if (!entry.text && !entry.energy) delete plan.journal[slot];
    else plan.journal[slot] = entry;
    if (plan === S.plan) save();
  };
  $$('.rate button', body).forEach(
    (btn, i) =>
      (btn.onclick = () => {
        entry.energy = entry.energy === i + 1 ? 0 : i + 1;
        persist();
        rerender();
      })
  );
  const field = $('#journal', body);
  field.value = entry.text;
  field.oninput = () => {
    const had = !!entry.text.trim();
    entry.text = field.value;
    persist();
    if (had !== !!entry.text.trim()) {
      // Update only the aggregates. Keep the caret and IME in place.
      const pairs = plan === S.plan ? allTasks() : plan.tasks.map((t) => [t, null]),
        ds = weekDays(slot);
      setText('.snapshot div:nth-child(3) b', rollup(plan, pairs, ds).journals);
      const heat = $('.heatcard .cardplace');
      heat.replaceChildren();
      activityCalendar(heat, plan, pairs, ds[6], select);
    }
  };
}
function exportJournal() {
  const days = Object.keys(S.plan.journal).sort();
  if (!days.length) {
    toast('Add a journal entry first.');
    return;
  }
  ask(
    'Export your journal?',
    'This creates a plain Markdown file with daily entries and energy ratings. Keep it private.',
    'Export',
    () => {
      const md =
        '# Journal\n\n' +
        days
          .map((d) => {
            const row = S.plan.journal[d];
            return '## ' + d + '\n\n' + (row.energy ? 'Energy ' + row.energy + ' / 5\n\n' : '') + row.text;
          })
          .join('\n\n');
      return download(md, 'journal');
    }
  );
}
let scheduled = new Set(),
  lastReminderCheck = Date.now() - 60000;
function remindersTick(now) {
  const stamp = now.getTime();
  if (stamp - lastReminderCheck < 8000 && stamp >= lastReminderCheck) return;
  const day = dayKey(now);
  const hit = (id, due, time) => {
    if (!time || !due || !localTimeExists(due, time)) return false;
    const ms = Date.parse(due + 'T' + time),
      tag = id + ' ' + due + ' ' + time;
    if (!(ms > lastReminderCheck && ms <= stamp) || scheduled.has(tag)) return false;
    scheduled.add(tag);
    return true;
  };
  const count = allTasks().filter(([t]) => !t.done && hit(t.id, t.due, t.time)).length;
  const plans = Creator.queue(S.posts).filter((q) => q.at > lastReminderCheck && q.at <= stamp);
  const notices = [];
  if (count) notices.push(count + ' timed task' + (count === 1 ? ' is' : 's are') + ' due in the planner.');
  if (hit('daily', day, S.plan.briefTime)) notices.push('Open Jarvis for your daily brief.');
  if (plans.length) {
    notices.push('Review a posting time in Creator Studio.');
    if (S.area === 'creator' && !studio.post && $('.postCalendar')) drawQueue($('.postCalendar'));
  }
  if (notices.length) toast(notices.join(' '), 15000);
  lastReminderCheck = stamp;
}
function dateChanged(was, now) {
  if (plannerDate === was) plannerDate = now;
  scheduled.clear();
  lastReminderCheck = Date.now() - 60000;
  if (calendarOn) attempt(() => loadCalendar(false));
  if (alertsOn) attempt(syncAlerts);
  if (S.area === 'health') renderHealth();
  if (studio.day === was) studio.day = now;
  if (S.area === 'creator' && !studio.post && $('.postCalendar')) drawQueue($('.postCalendar'));
  // Station task and pull windows show relative days ("Today", "Overdue").
  for (const p of S.projects) for (const k of ['tasks', 'pulls']) if (getPane(p, k)) fillPane(p, k);
  refreshAssist();
}
async function syncAlerts() {
  if (!mac || !alertsOn) return;
  const items = allTasks()
    .map(([t]) => t)
    .filter((t) => !t.done && t.due && t.time && localTimeExists(t.due, t.time))
    .map((t) => ({ id: t.id, when: Date.parse(t.due + 'T' + t.time) }))
    .concat(Creator.queue(S.posts).map(({ p, k, at }) => ({ id: p.id, platform: k, when: at })))
    .filter((x) => x.when > Date.now())
    .sort((a, b) => a.when - b.when)
    .slice(0, 50);
  await api('schedule', { items, brief: S.plan.briefTime });
}
let alertChange = 0;
function alertSettings() {
  const b = sheet(
    'Briefing and alerts',
    field('Daily briefing cue (local time)', 'briefTime', S.plan.briefTime, 'type="time"') +
      '<p>The cue prompts you to open your briefing. Jarvis won’t read it aloud automatically. Clear the time to turn it off.</p>' +
      (mac
        ? '<label class="choiceRow"><input type="checkbox" id="notif" ' +
          (alertsOn ? 'checked' : '') +
          '> Also use Mac notifications</label><p class="subtext">Mac notifications cover the daily cue and the next 50 timed tasks and planned posts combined. A post reminder shows the platform only. Check System Settings if delivery is blocked.</p>'
        : '<p class="subtext">Browser alerts appear only while Jarv is open. Use the Mac app for system notifications.</p>'),
    [
      cancel,
      [
        'Save',
        async () => {
          const time = $('#briefTime', b);
          if (!time.validity.valid) throw Error('Choose a valid time or clear the field.');
          const change = ++alertChange;
          if (mac) {
            const enabled = $('#notif', b).checked;
            const granted = await api('alerts', { enabled });
            if (change !== alertChange) return;
            alertsOn = granted;
            if (enabled && !alertsOn)
              throw Error('Notifications are blocked. Allow Jarv notifications in System Settings.');
          }
          S.plan.briefTime = time.value;
          save();
          if (alertsOn) await syncAlerts();
          if (change !== alertChange) return;
          if (b.isConnected) hideSheet();
          refreshAssist();
          toast('Alert settings saved');
        },
        'primary',
      ],
    ]
  );
}
