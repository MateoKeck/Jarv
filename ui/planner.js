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
const taskClock = (t) =>
  localTimeExists(t.due, t.time)
    ? displayTime(new Date(t.due + 'T' + t.time + ':00'))
    : t.time + ' (choose another local time)';
const taskWhen = (t) =>
  t.due
    ? nearDay(t.due) +
      (t.time ? ' at ' + taskClock(t) : '') +
      (t.minutes ? ' · ' + t.minutes + ' min' : '')
    : 'No date';
// Pick which unfinished tasks move. Times of day stay as they are.
function moveToTomorrow(rows) {
  // The reply that offered this may be old. Leave anything done, moved or deleted since.
  const today = dayKey(),
    day = shiftDay(today, 1),
    here = new Set(allTasks().map(([t]) => t));
  rows = rows.filter(([t]) => here.has(t) && !t.done && t.due && t.due <= today);
  if (!rows.length) return toast('Nothing left to move.');
  const b = sheet(
    'Move to tomorrow?',
    rows
      .map(
        ([t, p], i) =>
          '<label class="choiceRow"><input type="checkbox" data-row="' +
          i +
          '" checked><span>' +
          esc(t.title) +
          '<small class="subtext">' +
          esc((p ? p.name : 'Personal') + ' · ' + taskWhen(t)) +
          '</small></span></label>'
      )
      .join(''),
    [
      cancel,
      [
        'Move',
        () => {
          const chosen = rows.filter(([t], i) => $('[data-row="' + i + '"]', b).checked && !t.done),
            // A clock change can skip this time tomorrow, which would drop its reminder.
            picked = chosen.filter(([t]) => !t.time || localTimeExists(day, t.time)),
            kept = chosen.length - picked.length;
          for (const [t] of picked) t.due = day;
          hideSheet();
          if (!chosen.length) return;
          if (picked.length) {
            examplePlan = null;
            planChanged();
          }
          toast(
            (picked.length ? 'Moved ' + picked.length + (picked.length === 1 ? ' task' : ' tasks') + ' to tomorrow.' : '') +
              (kept ? ' ' + kept + ' not moved. The clock change skips that time tomorrow.' : ''),
            kept ? 7600 : undefined
          );
        },
        'primary',
      ],
    ]
  );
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
  const due =
    t.due || (p && opts.cross)
      ? [opts.cross && p ? p.name : '', t.due ? (!t.done && t.due < dayKey() ? 'Overdue · ' : '') + taskWhen(t) : '']
          .filter(Boolean)
          .join(' · ')
      : '';
  const btn = $('.checktext', row);
  $('input', row).dataset.focus = t.id;
  btn.innerHTML =
    '<span>' +
    esc(t.title) +
    '</span>' +
    (due
      ? '<small class="' + (!t.done && t.due && t.due < dayKey() ? 'warn' : '') + '">' + esc(due) + '</small>'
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
      (t.assumed ? '<div class="splitrow assumed"><span class="warn">You didn’t say am or pm.</span><button class="secondary" id="flipTime"></button></div>' : '') +
      field(
        'Length in minutes (optional)',
        'taskLength',
        t.minutes || '',
        'type="number" min="1" max="480" step="1" placeholder="Reminder only"'
      ) +
      '<div class="grid2"><label class="field"><span>List</span><select id="taskProject" class="select"><option value="">Personal</option>' +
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
      '</select></label></div>' +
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
  const flip = $('#flipTime', body);
  if (flip) {
    const input = $('#dueTime', body);
    const other = () => two((+input.value.slice(0, 2) + 12) % 24) + input.value.slice(2);
    const label = () => {
      flip.hidden = !input.value;
      if (input.value) flip.textContent = 'Use ' + displayTime(new Date('2000-01-01T' + other()));
    };
    flip.onclick = () => {
      input.value = other();
      label();
    };
    input.addEventListener('input', label);
    label();
  }
  enterSubmit($('#taskTitle', body));
}
// The voice path saves through the same checks as the dialog.
function saveTask({ title, due = '', time = '' }) {
  const name = String(title || '').trim();
  if (!name || name.length > 500) throw Error('Enter a task with 1 to 500 characters.');
  if ((due && !isDay(due)) || (time && !due)) throw Error('Choose a valid date for a timed task.');
  if (time && !localTimeExists(due, time))
    throw Error('That local time doesn’t exist on this date. Choose another time.');
  const item = planTask(name);
  Object.assign(item, { title: name, due, time, goal: '' });
  S.plan.tasks.unshift(item);
  examplePlan = null;
  if (due) plannerDate = due;
  planChanged();
  return item;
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
      if (item) {
        // A study plan's tasks carry the goal's name. Keep them together.
        if (!habit)
          for (const [t] of allTasks())
            if (isStudyTask(t, item) && t.title.length - item.title.length + v.length <= 500) t.title = v + t.title.slice(item.title.length);
        item.title = v;
      }
      else
        S.plan[type + 's'].push(
          habit ? { id: uid(), title: v, days: [], start: dayKey() } : { id: uid(), title: v, done: false }
        );
      planChanged();
      toast((habit ? 'Habit' : 'Goal') + ' saved.');
    }
  );
}
// Weekly study tasks up to an exam. They are ordinary planner tasks under one goal.
// Making a new plan for the same goal replaces only this plan's open tasks that are still to come.
const studyTask = (name, r) => name + ': ' + r.topic + ', ' + r.hours + ' h';
// Only tasks with the exact wording this dialog writes, for the same goal.
const isStudyTask = (t, g) =>
  t.goal === g.id && (t.title === g.title + ' exam' || (t.title.startsWith(g.title + ': ') && /, \d+(?:\.5)? h$/.test(t.title)));
function studyDialog(goal = null, name = '') {
  const today = dayKey(),
    body = sheet(
      'Study plan',
      field('Exam', 'examName', goal?.title || name, goal ? 'readonly' : 'maxlength="100" placeholder="CFA Level I" autofocus') +
        '<div class="grid2">' +
        field('Exam date', 'examDate', '', 'type="date" min="' + shiftDay(today, 1) + '" max="' + shiftDay(today, 728) + '" required') +
        field('Hours a week', 'examHours', 10, 'type="number" min="1" max="80" step="0.5" required') +
        '</div><label class="field"><span>Topics in study order, one a line (optional)</span>' +
        '<textarea class="edit" id="examTopics" rows="5" maxlength="2000" placeholder="Ethics: 3&#10;Economics: 2"></textarea></label>' +
        '<p class="subtext">A number after a colon gives a topic more time. Ethics: 3 gets three times as much as a topic with 1.</p>' +
        field('Review weeks at the end', 'examReview', 3, 'type="number" min="0" max="12" step="1" required') +
        '<div class="studyPreview" aria-live="polite"></div>',
      [cancel, ['Add plan', add, 'primary']]
    );
  const get = (id) => $('#' + id, body);
  function target() {
    const title = get('examName').value.trim();
    if (goal) return goal;
    const same = S.plan.goals.filter((g) => !g.done && g.title.toLowerCase() === title.toLowerCase());
    // Two goals can share a name. The one with a plan is the one meant.
    return same.find((g) => ahead(g).length) || same[0];
  }
  // Includes plan tasks moved to a workspace.
  // An exam can have a start time. A study task given a time is the user's own.
  const ahead = (g) =>
    g
      ? allTasks()
          .map(([t]) => t)
          .filter((t) => !t.done && t.due >= today && (!t.time || t.title === g.title + ' exam') && isStudyTask(t, g))
          .sort((x, y) => x.due.localeCompare(y.due))
      : [];
  const blank = { examDate: '', examTopics: '', examHours: '10', examReview: '3' };
  let filled = blank;
  // Start from the plan being replaced, so its topics and hours aren't lost.
  function prefill() {
    const next = { ...blank, ...planned(target()) };
    // Only replace what this dialog filled in. Anything typed stays.
    const wrote = { ...filled };
    for (const id in next) {
      if (get(id).value === filled[id]) get(id).value = wrote[id] = next[id];
    }
    filled = wrote;
  }
  function planned(g) {
    const old = ahead(g),
      from = {};
    if (!old.length) return from;
    const topics = new Map(),
      weeks = {};
    let review = 0;
    for (const t of old) {
      if (t.title === g.title + ' exam') {
        if (t.due > today) from.examDate = t.due;
        continue;
      }
      const [, topic, h] = t.title.slice(g.title.length + 2).match(/^(.*), (\d+(?:\.5)?) h$/) || [];
      if (!topic) continue;
      weeks[t.due] = (weeks[t.due] || 0) + Number(h);
      if (topic === 'Review and practice questions') review++;
      else topics.set(topic, (topics.get(topic) || 0) + Number(h));
    }
    const most = Math.max(...topics.values(), 1),
      scale = most > 999 ? 999 / most : 1;
    if (topics.size > 1 || !topics.has('Study'))
      from.examTopics = [...topics].map(([name, h]) => name + ': ' + Math.max(0.1, Math.round(h * scale * 10) / 10)).join('\n');
    // With only review left, a plan still needs a topic for its first week.
    if (!topics.size && review) {
      from.examTopics = 'Review and practice questions';
      review--;
    }
    from.examReview = String(Math.min(12, review));
    // The first and last weeks can be short. With no full week between them, scale up from the days each has.
    // This week's tasks may date from before today, so scale them only when no later week is left.
    const all = Object.entries(weeks),
      full = all.length > 2,
      later = all.filter(([due]) => due > weekDays(today)[6]),
      sums = !full && later.length ? later : all;
    if (sums.length)
      from.examHours = String(
        clamp(Math.max(...sums.map(([due, h]) => (full ? h : Math.round((h * 14) / studyDays(due)) / 2))), 1, 80)
      );
    return from;
  }
  // Days from today, or from the start of that week, to the day a week's tasks are due.
  const studyDays = (due) => weekDays(due).filter((d) => d >= today && d <= due).length;
  function read() {
    const title = get('examName').value.trim(),
      exam = get('examDate').value;
    if (!title) throw Error('Name the exam.');
    // Text filled in from a request isn't held to the field's limit, and a longer goal can't be loaded again.
    if (!target() && title.length > 100) throw Error('Keep the exam name to 100 characters.');
    if (!isDay(exam) || !get('examDate').validity.valid) throw Error('Choose an exam date in the next two years.');
    if (!get('examHours').validity.valid) throw Error('Enter 1 to 80 hours a week.');
    if (!get('examReview').validity.valid) throw Error('Enter 0 to 12 review weeks.');
    const topics = studyTopics(get('examTopics').value);
    if (topics.length > 60) throw Error('Use up to 60 topics.');
    if (topics.some((t) => t.name.length > 120)) throw Error('Keep each topic under 120 characters.');
    if (topics.some((t) => !t.weight)) throw Error('Each topic’s number must be more than 0.');
    const plan = studyPlan({ today, exam, hours: Number(get('examHours').value), review: Number(get('examReview').value), topics });
    if (!plan.rows.length) throw Error('There isn’t enough time before the exam for half an hour of study.');
    return { exam, plan };
  }
  function draw() {
    const box = $('.studyPreview', body);
    box.replaceChildren();
    if (!get('examDate').value || !get('examName').value.trim()) return;
    try {
      const { plan } = read(),
        // The exam itself moves. It isn't replaced.
        old = ahead(target()).filter((t) => t.title !== target().title + ' exam').length;
      const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
      box.append(
        make('p', {}, '<b>' + many(plan.hours, 'hour') + '</b> over ' + many(plan.weeks, 'week') + (plan.review ? ', the last ' + (plan.review === 1 ? 'one' : plan.review) + ' for review' : ''))
      );
      const list = make('ol');
      for (const r of plan.rows) list.append(make('li', {}, '<span class="trunc">' + esc(r.topic) + '</span><small>' + r.hours + ' h · by ' + esc(displayDay(r.due, { month: 'short', day: 'numeric' })) + '</small>'));
      box.append(list);
      if (plan.missing.length) box.append(make('p', { class: 'warn' }, 'No time left for ' + esc(plan.missing.join(', ')) + '. Add hours or cut review weeks.'));
      if (old) box.append(make('p', { class: 'subtext' }, 'Replaces ' + many(old, 'open study task') + ' for this goal. Finished and overdue tasks stay.'));
    } catch (e) {
      box.append(make('p', { class: 'subtext' }, esc(e.message)));
    }
  }
  function add() {
    const { exam, plan } = read();
    let g = target();
    const old = new Set(ahead(g)),
      kept = [...old].find((t) => t.title === g.title + ' exam');
    // Keep the exam's own start time, length and workspace.
    if (kept) {
      old.delete(kept);
      kept.due = exam;
      if (kept.time && !localTimeExists(exam, kept.time)) {
        kept.time = '';
        delete kept.minutes;
      }
    }
    if (!g) {
      g = { id: uid(), title: get('examName').value.trim(), done: false };
      S.plan.goals.push(g);
    }
    for (const owner of [S.plan, ...S.projects]) owner.tasks = owner.tasks.filter((t) => !old.has(t));
    S.plan.tasks.push(...plan.rows.map((r) => planTask(studyTask(g.title, r), r.due, '', g.id)));
    if (!kept) S.plan.tasks.push(planTask(g.title + ' exam', exam, '', g.id));
    hideSheet();
    examplePlan = null;
    plannerDate = today;
    planChanged();
    showPlanner();
    toast('Study plan saved. ' + plan.rows.length + ' tasks, up to ' + displayDay(exam) + '.', 6000);
  }
  get('examName').addEventListener('change', () => (prefill(), draw()));
  body.addEventListener('input', draw);
  prefill();
  draw();
  return body;
}
function planMenu(anchor, mode) {
  const add = () => taskDialog(null, null, { due: examplePlan ? dayKey() : plannerDate });
  menu(anchor, [
    ['New task', add, 'tasks'],
    ['Find time for a task', () => suggestTime(), 'timer'],
    ['New daily habit', () => goalDialog('habit'), 'reset'],
    ['New goal', () => goalDialog('goal'), 'target'],
    ['Study plan for an exam', () => studyDialog(), 'target'],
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
    ['Study plan for this goal', () => studyDialog(g), 'calendar'],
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
  const focus = dates.reduce((total, d) => total + (plan.focus?.[d] || 0), 0);
  return { tasks, marks, slots, journals, energy, focus };
}
function weekReview(p = S.plan, day = dayKey()) {
  const days = weekDays(day),
    pairs = p === S.plan ? allTasks() : p.tasks.map((t) => [t, null]);
  const { tasks, marks, slots, journals, energy, focus } = rollup(p, pairs, days);
  const due = pairs.filter(([t]) => !t.done && days.includes(t.due));
  const bits = [
    displayDay(days[0]) + ' – ' + displayDay(days[6]),
    tasks + (tasks === 1 ? ' task' : ' tasks') + ' completed. ' + due.length + ' still due this week.',
    slots ? marks + ' of ' + slots + ' daily habit check-ins recorded.' : 'No habit check-ins due yet.',
    journals + (journals === 1 ? ' journal entry.' : ' journal entries.') + (energy === '—' ? '' : ' Average energy ' + energy + ' out of 5.'),
  ];
  if (focus) bits.push(spanText(focus) + ' of finished focus sessions.');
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
function dashboardCard(label, icon, cls, plusLabel) {
  const el = make(
    'article',
    { class: 'dashCard ' + (cls || '') },
    '<div class="cardtop"><h3>' +
      ico(icon) +
      esc(label) +
      '</h3>' +
      (plusLabel ? iconbtn('plus', plusLabel) : '') +
      '</div><div class="cardplace"></div>'
  );
  return el;
}
function emptyLine(parent, msg, action, text) {
  const box = make('div', { class: 'emptyState' }, '<p>' + esc(msg) + '</p>');
  if (action) {
    const button = make('button', { class: 'secondary' }, ico('plus') + esc(text));
    button.onclick = action;
    box.append(button);
  }
  parent.append(box);
}
function renderPlanner(root) {
  const active = document.activeElement;
  const focusKey = root.contains(active) && (active.dataset.focus || active.id);
  const plan = selectedPlan(),
    days = weekDays(plannerDate),
    today = dayKey(),
    sample = !!examplePlan;
  const pairs = sample ? plan.tasks.map((t) => [t, null]) : allTasks();
  const stats = rollup(plan, pairs, days);
  root.innerHTML =
    '<header class="dashTitle"><div><h1>Weekly planner</h1></div><div class="buttonrow">' +
    (sample ? '<button id="exampleWeek" class="example">Example week · Use mine</button>' : '') +
    '<button class="secondary" id="review">' +
    ico('receipt') +
    'Report</button>' +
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
    '<button class="mutelink go-today" data-focus="today">Today</button></div>' +
    '<div class="weekdash"><div class="dashCard snapshot"></div></div>';
  on('#review', () =>
    sheet(
      sample ? 'Example report' : 'Weekly report',
      '<p class="lines">' + esc(weekReview(plan, plannerDate)) + '</p>',
      [done]
    )
  );
  on('#planAdd', planMenu);
  on('#exampleWeek', togglePlanExample);
  const select = (d) => {
    plannerDate = d;
    renderPlanner(root);
  };
  on('.period .iconbutton', () => select(shiftDay(plannerDate, -7)), root).dataset.focus = 'prev';
  on('.period .iconbutton:nth-of-type(2)', () => select(shiftDay(plannerDate, 7)), root).dataset.focus =
    'next';
  on(
    '.go-today',
    () => {
      examplePlan = null;
      select(today);
    },
    root
  );
  const grid = $('.weekdash', root),
    summary = $('.snapshot', root);
  const numbers = [
    ['Tasks done', stats.tasks, 'tasks'],
    ['Habit check-ins', stats.slots ? stats.marks + ' / ' + stats.slots : 'None due', 'reset'],
    ['Focus time', stats.focus ? spanText(stats.focus) : 'No sessions', 'timer'],
    ['Journal entries', stats.journals, 'notes'],
    ['Average energy', stats.energy === '—' ? 'Not rated' : stats.energy + ' / 5', 'bolt'],
  ];
  summary.innerHTML = numbers
    .map(
      ([lbl, value, sym]) => '<div data-stat="' + sym + '"><span>' + ico(sym) + esc(lbl) + '</span><b' + (/^N/.test(value) ? ' class="nil"' : '') + '>' + esc(value) + '</b></div>'
    )
    .join('');
  const map = dashboardCard('Recent activity', 'grid', 'heatcard');
  grid.append(map);
  activityCalendar($('.cardplace', map), plan, pairs, days[6], select);
  const adding = () => taskDialog(null, null, { due: sample ? today : plannerDate });
  const taskBox = dashboardCard('Tasks', 'tasks', 'duecard', 'Add task');
  grid.append(taskBox);
  on('.iconbutton', adding, taskBox);
  const todays = pairs.filter(([t]) =>
    t.done
      ? days.includes(t.completed)
      : !t.due || days.includes(t.due) || (days.includes(today) && t.due < today)
  );
  const taskList = make('ul', { class: 'taskList' });
  $('.cardplace', taskBox).append(taskList);
  if (!todays.length)
    emptyLine(
      $('.cardplace', taskBox),
      'Personal and project tasks due this week appear here, along with undated tasks.',
      adding,
      'New task'
    );
  todays
    .sort(([a], [b]) => taskOrder(a, b))
    .forEach(([t, p]) => taskRow(taskList, t, p, { cross: true, sample }));
  // On a weekend most of what's next falls in the following week. Say so.
  const later = pairs.filter(([t]) => !t.done && t.due > days[6] && t.due > today).sort(([a], [b]) => taskOrder(a, b));
  if (later.length) {
    const next = later[0][0],
      b = make('button', { class: 'mutelink laterTasks', 'data-focus': 'later' }, esc(later.length + ' later · next ' + displayDay(next.due, { weekday: 'short', month: 'short', day: 'numeric' })) + ico('next'));
    b.onclick = () => {
      select(next.due);
      // This line may be gone in the new week.
      $('.period .iconbutton', root)?.focus({ preventScroll: true });
    };
    taskBox.append(b);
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
  // Tab order follows the page: lists first, then totals.
  grid.append(summary, map, energy, journal);
  if (focusKey) {
    const key = CSS.escape(focusKey);
    $('[data-focus="' + key + '"], #' + key, root)?.focus({ preventScroll: true });
  }
}

function habitGrid(area, plan, days) {
  if (!plan.habits.length)
    return emptyLine(area, 'Pick one thing to do every day. You can fill in missed days later.', () => goalDialog('habit'), 'New habit');
  const grid = make('div', { class: 'habitgrid' });
  grid.append(make('span', { class: 'subtext' }, 'Daily'));
  for (const d of days)
    grid.append(
      make('b', { class: d === dayKey() ? 'today-mark' : '' }, displayDay(d, { weekday: 'narrow' }))
    );
  area.append(grid);
  // A past week shows the streak it ended with, not today's.
  const today = dayKey(),
    past = days[6] < today;
  for (const h of plan.habits) {
    const run = past && !h.days.includes(days[6]) ? 0 : streak(h.days, past ? days[6] : today),
      title = make('button', { class: 'trunc', title: h.title }, esc(h.title) + (run > 1 ? '<small>' + run + '-day streak</small>' : ''));
    title.onclick = () => habitMenu(h, title);
    grid.append(title);
    for (const day of days) {
      const on = h.days.includes(day),
        disabled = day > dayKey();
      const label = h.title + ' · ' + displayDay(day);
      const b = make(
        'button',
        {
          class: 'checkHabit' + (on ? ' checked' : ''),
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
      { class: 'goalBtn', title: g.title + ' · ' + tag },
      '<span class="splitrow"><span class="trunc">' +
        esc(g.title) +
        '</span><small>' +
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
    emptyLine(
      area,
      'Connect tasks to a goal and watch your progress as you check them off.',
      () => goalDialog('goal'),
      'New goal'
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
      label = displayDay(d) + ' · ' + n + ' entries';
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
}
function energyBars(el, days, plan, select) {
  const bars = make('div', { class: 'energybars' });
  for (const d of days) {
    const value = plan.journal[d]?.energy || 0;
    const btn = make(
      'button',
      {
        class: (d === plannerDate ? 'chosen' : '') + (value ? '' : ' no-data'),
        'data-focus': 'bar-' + d,
        title: displayDay(d) + ' · ' + (value ? value + ' of 5' : 'No rating'),
        'aria-label': 'Energy, ' + displayDay(d) + ', ' + (value ? value + ' of 5' : 'no rating'),
        'aria-pressed': String(d === plannerDate),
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
      setText('.snapshot [data-stat="notes"] b', rollup(plan, pairs, ds).journals);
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
