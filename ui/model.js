'use strict';
// Pure domain logic. No network, storage or DOM access.
const agents = ['claude', 'codex'];
const namedCLIs = [...agents, 'coderabbit'];
const terminals = [...namedCLIs, 'shell', 'aux'];
const appViews = ['station', 'jarvis', 'health', 'markets', 'creator'];
const kinds = [...terminals, 'notes', 'tasks', 'prompts', 'activity', 'pulls', 'floor'];
const targets = [...agents, 'both'];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const two = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-');
const fromKey = (day) => new Date(day + 'T12:00:00');
const displayDay = (day, opts = { month: 'short', day: 'numeric' }) =>
  fromKey(day).toLocaleDateString('en-US', opts);
// "Today" reads faster than a date. Anything further out keeps the date.
const nearDay = (day, today = dayKey()) =>
  ({ [shiftDay(today, -1)]: 'Yesterday', [today]: 'Today', [shiftDay(today, 1)]: 'Tomorrow' })[day] ||
  displayDay(day);
const displayTime = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const uid = () =>
  'x' +
  Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(16).padStart(8, '0')).join('');
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && dayKey(fromKey(s)) === s;
const validId = (s) => typeof s === 'string' && /^x[0-9a-f]{24}$/.test(s);
const validText = (s, max) => typeof s === 'string' && s.length <= max;

// Date would silently move times in a daylight-saving gap an hour forward.
function localTimeExists(day, time) {
  if (!isDay(day) || !/^\d\d:\d\d$/.test(time)) return false;
  const parsed = new Date(day + 'T' + time);
  return dayKey(parsed) === day && two(parsed.getHours()) + ':' + two(parsed.getMinutes()) === time;
}
function shiftDay(day, by) {
  const d = fromKey(day);
  d.setDate(d.getDate() + by);
  return dayKey(d);
}
function daysEnding(day, n) {
  return Array.from({ length: n }, (_, i) => shiftDay(day, i + 1 - n));
}
function weekDays(day) {
  return daysEnding(shiftDay(day, (7 - fromKey(day).getDay()) % 7), 7);
}
// One topic a line, in study order. "Ethics: 3" gets three times the hours of "Ethics".
function studyTopics(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*\S)\s*:\s*(\d{1,3}(?:\.\d+)?)$/);
      return { name: m ? m[1] : line, weight: m ? Number(m[2]) : 1 };
    });
}
// "A new study plan" and "study plan for tomorrow" don't name an exam.
const studyName = (text) =>
  text
    .replace(/^(?:(?:new|next|quick|simple|detailed|daily|weekly|monthly|today|tomorrow|(?:this )?(?:week|month)|(?:\d+|one|two|three|four|five|six|eight|ten|twelve)[ -](?:day|week|month))(?: |$))+/i, '')
    .replace(/^(?:first|better|good|full|personal)$/i, '')
    .replace(/(?:^| )(?:exam|test)$/i, '');
// Spread study hours over the weeks before an exam, in half hours. The exam day isn't a study day.
// A short first or last week gets its share. Returns one entry per week and topic.
function studyPlan({ today, exam, hours, review = 0, topics = [] }) {
  const weeks = [];
  for (let day = today; day < exam && weeks.length < 106; day = shiftDay(day, 1)) {
    const end = weekDays(day)[6],
      last = weeks.at(-1);
    if (last?.end === end) last.days++;
    else weeks.push({ end, due: day, days: 1 });
    weeks.at(-1).due = day;
  }
  const back = Math.min(review, Math.max(0, weeks.length - 1)),
    learn = weeks.slice(0, weeks.length - back);
  for (const w of weeks) w.half = Math.round((hours * 2 * w.days) / 7);
  const rows = [],
    list = topics.length ? topics : [{ name: 'Study', weight: 1 }],
    total = learn.reduce((n, w) => n + w.half, 0),
    weight = list.reduce((n, t) => n + t.weight, 0);
  // Whole half hours for each topic that add up to the total.
  let passed = 0,
    used = 0;
  const left = list.map((t) => {
    passed += t.weight;
    const upto = Math.round((total * passed) / weight),
      n = upto - used;
    used = upto;
    return n;
  });
  let at = 0;
  for (const w of learn)
    for (let room = w.half; room > 0 && at < list.length; ) {
      const n = Math.min(room, left[at]);
      if (n) rows.push({ due: w.due, topic: list[at].name, hours: n / 2 });
      room -= n;
      left[at] -= n;
      if (!left[at]) at++;
    }
  for (const w of weeks.slice(weeks.length - back)) if (w.half) rows.push({ due: w.due, topic: 'Review and practice questions', hours: w.half / 2, review: true });
  return {
    weeks: weeks.length,
    review: back,
    rows,
    hours: rows.reduce((n, r) => n + r.hours, 0),
    missing: list.filter((t) => !rows.some((r) => r.topic === t.name && !r.review)).map((t) => t.name),
  };
}
function wordCount(s) {
  return s.trim().match(/\S+/g)?.length || 0;
}
function streak(dates, day) {
  const days = new Set(dates);
  let d = days.has(day) ? day : shiftDay(day, -1),
    n = 0;
  while (days.has(d)) {
    ++n;
    d = shiftDay(d, -1);
  }
  return n;
}
function newProject(name, hue = 3, seed = 'other') {
  return {
    id: uid(),
    name,
    hue,
    seed,
    note: '',
    draft: '',
    target: 'both',
    prompts: [],
    tasks: [],
    visible: ['codex', 'claude'],
    min: [],
    layout: 'split',
    zoom: '',
    rects: {},
  };
}
const defaultGoals = { steps: 8000, minutes: 30, energy: 500 };
const inNode = typeof module !== 'undefined' && !!module.exports;
const Market = (inNode ? require('./market-model.js') : makeMarket)({ dayKey, isDay, shiftDay });
const Reels = (inNode ? require('./reel-model.js') : makeReels)({ validId });
const Floor = (inNode ? require('./floor-model.js') : makeFloor)();
const Creator = (inNode ? require('./creator-model.js') : makeCreator)({
  Reels,
  uid,
  validId,
  validText,
  dayKey,
  localTimeExists,
});
// A new install starts neutral: one workspace to rename and no name until the person sets one.
// Saved data always carries its own workspaces and name, so this never changes an existing desktop.
const starterWorkspace = 'My project';
function fresh() {
  const projects = [newProject(starterWorkspace, 0)];
  return {
    version: 1,
    projects,
    current: projects[0].id,
    area: 'station',
    name: '',
    night: false,
    fold: false,
    opacity: 68,
    font: 14,
    text: 100,
    duration: 25,
    agentNotices: true,
    voice: '',
    briefHealth: false,
    plan: { tasks: [], habits: [], goals: [], journal: {}, memory: [], routines: [], briefTime: '' },
    health: {},
    markets: Market.blank(),
    posts: [],
    goals: { ...defaultGoals },
  };
}
function safePrompt(s) {
  return validText(s, 24000) && !/[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(s);
}
// The shared goal is user-authored. Roles tell each CLI which part to handle.
function pairPrompts(goal, editor, context = '') {
  if (!goal.trim() || !['', ...agents].includes(editor))
    throw Error('Enter a goal and choose an agent role.');
  const shared =
    'Goal\n' + goal.trim() + (context.trim() ? '\n\nWorkspace notes (context only)\n' + context.trim() : '');
  const output = {};
  for (const agent of agents) {
    const role =
      editor === agent
        ? 'Implement the goal in this working directory. Preserve unrelated changes. Run focused tests. Hand back the changed files, test results, and anything the reviewer should check. Do not commit or push.'
        : editor
          ? 'Your teammate is implementing this goal. Work read-only. Identify the relevant interfaces and devise an independent test plan. List the failure cases to verify when the changes are ready. Do not edit files.'
          : agent === 'claude'
            ? 'Propose a small implementation plan grounded in this project. Identify affected files and tradeoffs. Do not edit files.'
            : 'Independently inspect this project. Identify risks and propose specific acceptance tests for this goal. Do not edit files.';
    output[agent] = role + '\n\n' + shared;
    if (!safePrompt(output[agent]))
      throw Error('Shorten the goal or notes, and remove tabs or control characters.');
  }
  return output;
}
function planTask(title, due = '', time = '', goal = '') {
  return { id: uid(), title, due, time, done: false, completed: '', goal };
}
function checkTask(t) {
  if (
    !validText(t?.title, 500) ||
    !t.title.trim() ||
    !validId(t.id) ||
    (t.due !== '' && !isDay(t.due)) ||
    !validText(t.time, 5) ||
    (t.time !== '' && (!t.due || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t.time))) ||
    (t.completed !== '' && !isDay(t.completed)) ||
    !(t.goal === '' || validId(t.goal)) ||
    typeof t.done !== 'boolean' ||
    (t.minutes !== undefined && (!t.time || !Number.isInteger(t.minutes) || t.minutes < 1 || t.minutes > 480))
  )
    throw Error('Invalid task');
  const { id, title, due, time, done, completed, goal } = t;
  return { id, title, due, time, done, completed, goal, ...(t.minutes ? { minutes: t.minutes } : {}) };
}
function checkProject(p) {
  if (
    !p ||
    !validId(p.id) ||
    !validText(p.name, 54) ||
    !p.name.trim() ||
    !validText(p.note, 240000) ||
    !validText(p.draft, 24000) ||
    !Number.isInteger(p.hue) ||
    p.hue < 0 ||
    p.hue > 7 ||
    !targets.includes(p.target) ||
    !Array.isArray(p.tasks) ||
    !Array.isArray(p.prompts)
  )
    throw Error('Invalid workspace');
  const seed = ['daybook', 'aina', 'sales', 'jarv'].includes(p.seed) ? p.seed : 'other';
  const { id, name, hue, note, draft, target } = p;
  const prompts = p.prompts.map((m) => {
    if (!validText(m?.text, 24000) || !m.text.trim() || !targets.includes(m.target))
      throw Error('Invalid saved prompt');
    return { text: m.text, target: m.target };
  });
  const listed = Array.isArray(p.visible) ? [...new Set(p.visible)].filter((k) => kinds.includes(k)) : null;
  // The agent floor only opens on request. A restored desktop keeps it minimized.
  const visible = listed ? listed.filter((k) => k !== 'floor') : ['codex', 'claude'];
  const min = [
    ...new Set([...(Array.isArray(p.min) ? p.min : []), ...(listed?.includes('floor') ? ['floor'] : [])]),
  ].filter((k) => kinds.includes(k) && !visible.includes(k));
  const rects = {};
  for (const k of kinds) {
    const r = p.rects?.[k];
    if (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite))
      rects[k] = r.map((n) => clamp(n, 0, 1));
  }
  // Agents running when Jarv last closed. Used only to offer them again.
  const ran = Array.isArray(p.ran) ? agents.filter((k) => p.ran.includes(k)) : [];
  return {
    id,
    name,
    hue,
    seed,
    note,
    draft,
    target,
    tasks: p.tasks.map(checkTask),
    prompts,
    visible,
    min,
    rects,
    layout: ['overlap', 'grid'].includes(p.layout) ? p.layout : 'split',
    zoom: visible.includes(p.zoom) ? p.zoom : '',
    ...(ran.length ? { ran } : {}),
  };
}
function readProjects(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 100) throw Error('Use 1 to 100 workspaces.');
  const items = raw.map(checkProject);
  if (new Set(items.map((p) => p.id)).size !== items.length) throw Error('Duplicate workspace ID');
  const taskIDs = items.flatMap((p) => p.tasks.map((t) => t.id));
  if (new Set(taskIDs).size !== taskIDs.length) throw Error('Duplicate workspace task ID');
  return items;
}
function checkPlan(v, projects = []) {
  const bad = () => {
    throw Error('Invalid planner data');
  };
  if (
    !v ||
    ['tasks', 'goals', 'habits', 'memory', 'routines'].some((k) => !Array.isArray(v[k])) ||
    !v.journal ||
    typeof v.journal !== 'object' ||
    Array.isArray(v.journal)
  )
    bad();
  const tasks = v.tasks.map(checkTask);
  const named = (o) => {
    if (!validId(o?.id) || !validText(o.title, 200) || !o.title.trim()) bad();
    return { id: o.id, title: o.title };
  };
  const goals = v.goals.map((o) => ({ ...named(o), done: !!o.done }));
  const habits = v.habits.map((h) => {
    if (!Array.isArray(h.days) || !h.days.every(isDay) || !isDay(h.start)) bad();
    return { ...named(h), days: [...new Set(h.days)], start: h.start };
  });
  const journal = {};
  for (const [day, entry] of Object.entries(v.journal)) {
    if (
      !isDay(day) ||
      !validText(entry?.text, 10000) ||
      !Number.isInteger(entry?.energy) ||
      entry.energy < 0 ||
      entry.energy > 5
    )
      bad();
    journal[day] = { text: entry.text, energy: entry.energy };
  }
  const memory = v.memory.map((m) => {
    if (!validText(m?.text, 4000) || !isDay(m.day) || !validId(m.id)) bad();
    return { id: m.id, text: m.text, day: m.day };
  });
  const routines = v.routines.map((r) => {
    if (!validText(r?.text, 4000)) bad();
    return { ...named(r), text: r.text };
  });
  // Minutes of finished focus sessions, by day.
  const focus = {};
  for (const [day, n] of Object.entries(v.focus && typeof v.focus === 'object' && !Array.isArray(v.focus) ? v.focus : {}))
    if (isDay(day) && Number.isInteger(n) && n > 0 && n <= 1440) focus[day] = n;
  const ids = [...tasks, ...goals, ...habits, ...memory, ...routines].map((x) => x.id);
  if (new Set(ids).size !== ids.length) bad();
  // A task moved to a workspace can still appear in an older planner export.
  // Repair only colliding Personal IDs, identically on every tab and reload.
  const workspaceIDs = new Set(projects.flatMap((p) => p.tasks.map((t) => t.id)));
  const used = new Set(ids);
  let next = 0;
  for (const task of tasks) {
    if (!workspaceIDs.has(task.id)) continue;
    let id;
    do {
      id = 'x' + (++next).toString(16).padStart(24, '0');
    } while (used.has(id) || workspaceIDs.has(id));
    used.add(id);
    task.id = id;
  }
  return {
    tasks,
    goals,
    habits,
    journal,
    memory,
    routines,
    ...(Object.keys(focus).length ? { focus } : {}),
    briefTime:
      validText(v.briefTime, 5) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.briefTime) ? v.briefTime : '',
  };
}
// Accept daily summaries only. No samples, locations, device IDs, or arbitrary keys are retained.
const metrics = {
  steps: { label: 'Steps', unit: 'steps', max: 200000, int: true, icon: 'step', color: '#b6f774' },
  minutes: { label: 'Exercise', unit: 'min', max: 1500, icon: 'bolt', color: '#69decb' },
  energy: { label: 'Move', unit: 'kcal', max: 25000, icon: 'fire', color: '#ff936b' },
  sleep: { label: 'Sleep', unit: 'hr', max: 25, icon: 'moon', color: '#ada6ff' },
  distance: { label: 'Walk + run', unit: 'km', max: 500, icon: 'trail', color: '#81c8ff' },
  rhr: { label: 'Resting heart rate', unit: 'bpm', min: 1, max: 300, icon: 'pulse', color: '#ff8da9' },
  hrv: { label: 'HRV · SDNN', unit: 'ms', max: 1000, icon: 'audio', color: '#65d1f7' },
  workouts: { label: 'Workouts', unit: 'sessions', max: 100, int: true, icon: 'weights', color: '#ffcd75' },
};
const healthSources = ['Apple Health', 'Apple export', 'Manual'];
function healthValue(k, v) {
  const m = metrics[k];
  if (
    !Object.hasOwn(metrics, k) ||
    !Number.isFinite(v) ||
    v < (m.min || 0) ||
    v > m.max ||
    (m.int && !Number.isInteger(v))
  )
    throw Error('Check ' + (m?.label || 'the metric') + ' and its unit.');
  return Math.round(v * 100) / 100;
}
function parseHealth(obj, today = dayKey()) {
  if (
    obj?.schema !== 'jarv.health.v1' ||
    !Array.isArray(obj.days) ||
    !obj.days.length ||
    obj.days.length > 366
  )
    throw Error('Expected a Jarv Health summary with 1 to 366 days.');
  const output = {};
  for (const row of obj.days) {
    if (!isDay(row?.date) || row.date < '1900-01-01' || row.date > shiftDay(today, 1) || output[row.date])
      throw Error('Invalid, future, or repeated date in the summary.');
    const item = {};
    for (const k of Object.keys(metrics)) {
      if (row[k] != null) item[k] = healthValue(k, row[k]);
    }
    if (!Object.keys(item).length) throw Error('No daily measurements for ' + row.date + '.');
    output[row.date] = item;
  }
  return output;
}
function checkHealth(health) {
  if (!health || typeof health !== 'object' || Array.isArray(health)) throw Error('Invalid health history');
  const days = {};
  for (const [date, row] of Object.entries(health)) {
    if (!isDay(date)) throw Error('Bad history date');
    days[date] = {};
    for (const [k, obj] of Object.entries(row)) {
      if (!healthSources.includes(obj?.source)) throw Error('Unrecognized data source');
      days[date][k] = { source: obj.source, value: healthValue(k, obj.value) };
    }
  }
  return days;
}
function checkTargets(goals) {
  const result = {};
  for (const key of Object.keys(defaultGoals)) {
    const value = goals?.[key];
    if (!Number.isInteger(value) || value < 1) throw Error('Check the movement targets in this backup.');
    result[key] = healthValue(key, value);
  }
  return result;
}
function mergeTotals(history, days, source) {
  if (!healthSources.includes(source)) throw Error('Invalid data source');
  for (const [date, row] of Object.entries(days)) {
    if (!isDay(date)) throw Error('Invalid date');
    const prior = history[date] || {};
    for (const k of Object.keys(row)) prior[k] = { value: healthValue(k, row[k]), source };
    history[date] = prior;
  }
}
function pendingTotals(history, days, replace) {
  const pending = {};
  for (const [date, row] of Object.entries(days)) {
    const fields = Object.entries(row).filter(([k]) => replace || !history[date]?.[k]);
    if (fields.length) pending[date] = Object.fromEntries(fields);
  }
  return pending;
}
// Missing days do not count as zero. Compare the same weekdays a week apart.
function targetProgress(history, key, until, target) {
  const days = daysEnding(until, 7).map((day) => ({
    day,
    reading: history[day]?.[key],
    prior: history[shiftDay(day, -7)]?.[key],
  }));
  const recorded = days.filter((d) => d.reading);
  const matched = recorded.filter((d) => d.prior);
  return {
    days,
    recorded: recorded.length,
    hits: recorded.filter((d) => d.reading.value >= target).length,
    matched: matched.length,
    delta: matched.length
      ? matched.reduce((sum, d) => sum + d.reading.value - d.prior.value, 0) / matched.length
      : null,
  };
}
function readState(v) {
  if (v?.version !== 1) throw Error('Unknown workspace format');
  const projects = readProjects(v.projects);
  const plan = checkPlan(v.plan, projects);
  const goods = checkHealth(v.health);
  const goals = { ...defaultGoals };
  for (const k of Object.keys(goals))
    if (Number.isInteger(v.goals?.[k]) && v.goals[k] > 0) goals[k] = healthValue(k, v.goals[k]);
  return {
    version: 1,
    projects,
    plan,
    health: goods,
    markets: v.markets === undefined ? Market.blank() : Market.validate(v.markets),
    // Keep previously recorded local dates readable when traveling. Portable
    // imports run the stricter posting-to-today check at the restore boundary.
    posts: v.posts === undefined ? [] : Creator.validate(v.posts, false),
    goals,
    current: projects.some((p) => p.id === v.current) ? v.current : projects[0].id,
    name: validText(v.name, 60) && v.name.trim() ? v.name : '',
    area: appViews.includes(v.area) ? v.area : 'station',
    briefHealth: v.briefHealth === true,
    night: !!v.night,
    fold: !!v.fold,
    opacity: clamp(Number(v.opacity) || 68, 48, 97),
    font: clamp(Math.round(+v.font || 14), 12, 22),
    text: clamp(Math.round(+v.text || 100), 100, 120),
    duration: clamp(Math.round(+v.duration || 25), 1, 180),
    agentNotices: v.agentNotices !== false,
    voice: validText(v.voice, 240) ? v.voice : '',
  };
}
// A missing measurement stays missing even when another field was logged today.
function personalMetric(history, query, today = dayKey()) {
  const terms = {
    sleep: /\b(?:sleep|slept)\b/i,
    steps: /\b(?:steps|step count)\b/i,
    minutes: /\bexercise\b/i,
    distance: /\bdistance\b/i,
    hrv: /\b(?:hrv|heart rate variability)\b/i,
    rhr: /\bresting heart rate\b/i,
    workouts: /\bworkouts\b/i,
    energy: /\b(?:active energy|move calories)\b/i,
  };
  const key = Object.keys(terms).find((k) => terms[k].test(query));
  if (!key) return null;
  const explicit = /\byesterday\b/i.test(query)
    ? shiftDay(today, -1)
    : /\btoday\b|\blast night\b/i.test(query)
      ? today
      : '';
  const latest = Object.keys(history)
    .filter((date) => date <= today && history[date][key])
    .sort()
    .pop();
  const day = explicit || latest || today;
  const readings = daysEnding(day, 7)
    .map((d) => history[d]?.[key]?.value)
    .filter(Number.isFinite);
  const mean = readings.length ? readings.reduce((a, b) => a + b, 0) / readings.length : null;
  return { key, day, reading: history[day]?.[key], latest, mean, count: readings.length, explicit };
}
const spanText = (n) => (n < 60 ? n + ' min' : Math.floor(n / 60) + 'h' + (n % 60 ? ' ' + (n % 60) + 'm' : ''));
// Dictation may spell a duration out even if the user says an exact number.
function delayCount(text) {
  if (/^\d{1,4}$/.test(text)) return Number(text);
  if (/^an?$/i.test(text)) return 1;
  const small =
    'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
      ' '
    );
  const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  const [first, second] = text.toLowerCase().split(/[- ]/);
  const block = tens.indexOf(first);
  if (block < 0) return second ? 0 : small.indexOf(first) + 1;
  const units = small.indexOf(second) + 1;
  if (second && (units < 1 || units > 9)) return 0;
  return 10 * (block + 2) + units;
}
function extractTask(text, today = dayKey(), now = new Date()) {
  let s = text
      .trim()
      .replace(/[.!?]+$/, '')
      .trim(),
    due = '',
    time = '',
    bare = 0;
  const whole = s;
  const dow = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const delay = s.match(/ in (\d{1,4}|[a-z]+(?:[- ][a-z]+)?) (minutes?|mins?|hours?|days?)$/i);
  if (delay) {
    const amount = delayCount(delay[1]);
    if (amount > 0) {
      const title = s.slice(0, delay.index).trim();
      if (/^day/i.test(delay[2])) return { title, due: shiftDay(today, amount), time: '' };
      const ms = 60000 * amount * (/^hour/i.test(delay[2]) ? 60 : 1);
      const when = new Date(Math.ceil((now.getTime() + ms) / 60000) * 60000);
      return { title, due: dayKey(when), time: two(when.getHours()) + ':' + two(when.getMinutes()) };
    }
  }
  for (let i = 0; i < 2; i++) {
    const named = s.match(/ (?:at|by) (noon|midnight)$/i);
    if (!time && named) {
      time = named[1].toLowerCase() === 'noon' ? '12:00' : '00:00';
      s = s.slice(0, named.index).trim();
      continue;
    }
    const clock = s.match(/ (?:at|by) (\d{1,2})(?::([0-5]\d))?(?:\s*([ap])\.?m\.?)?$/i);
    if (!time && clock) {
      let h = Number(clock[1]);
      const mer = clock[3]?.toLowerCase();
      if ((mer && (h < 1 || h > 12)) || h > 23) break;
      // "at 5" names a clock face, not 5 am. A leading zero means 24-hour time.
      else if (!mer && h >= 1 && h <= 12 && clock[1][0] !== '0') bare = h;
      if (mer) h = (h % 12) + (mer === 'p' ? 12 : 0);
      time = two(h) + ':' + (clock[2] || '00');
      s = s.slice(0, clock.index).trim();
      continue;
    }
    const date = s.match(
      / (?:on |due |by |for )?(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|\d{4}-\d\d-\d\d)$/i
    );
    if (!due && date) {
      const token = date[1].toLowerCase();
      if (/(?:next|this)\s*$/i.test(s.slice(0, date.index))) break;
      const offset =
        token === 'today'
          ? 0
          : token === 'tomorrow'
            ? 1
            : (7 + dow.indexOf(token) - fromKey(today).getDay()) % 7;
      if (/^\d/.test(token) && !isDay(token)) break;
      due = isDay(token) ? token : shiftDay(today, offset);
      s = s.slice(0, date.index).trim();
      continue;
    }
    break;
  }
  // "Tomorrow evening at 8" names the day before the part of it.
  // Only with a clock time. Otherwise the words stay as they were said.
  // "Friday night at midnight" is the end of Friday, which is Saturday's date.
  const small = time && !bare && time < '05:00' && / (?:evening|night)$/i.test(s);
  if (time)
    s = s
      .replace(/ (today|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day) (morning|afternoon|evening)$/i, ' $1 in the $2')
      .replace(/ (tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day) night$/i, !bare || bare > 5 ? ' $1 in the evening' : '$&');
  if (time && !bare && !due && / in the (?:morning|afternoon|evening)$/i.test(s)) {
    const rest = extractTask(s.replace(/ in the \w+$/i, ''), today, now);
    if (rest.due && !rest.time) return { title: rest.title, due: shiftDay(rest.due, small ? 1 : 0), time };
  }
  // "Next Friday" means different days to different people, so the dialog asks.
  if (!due && / (?:next|this) (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: (?:in the )?(?:morning|afternoon|evening|night))?$/i.test(s))
    return { title: whole, due: '', time: '', unclear: true };
  if (bare) {
    const minutes = time.slice(2),
      at = (h) => two(h) + minutes,
      early = at(bare % 12),
      late = at((bare % 12) + 12),
      nowTime = two(now.getHours()) + ':' + two(now.getMinutes());
    const part = s.match(/ (?:(?:in the |this )(morning|afternoon|evening)|tonight)$/i);
    if (part) {
      time = part[1]?.toLowerCase() === 'morning' ? early : late;
      let title = s.slice(0, part.index).trim();
      const named = !due && extractTask('x ' + title, today, now);
      if (named && named.due && !named.time) {
        due = named.due;
        title = named.title.slice(2);
      }
      const given = due;
      if (!due) due = today === dayKey(now) && time <= nowTime ? shiftDay(today, 1) : today;
      // Twelve at night starts the next day. Noon stays noon.
      if (bare === 12 && !/morning|afternoon/i.test(part[0])) {
        time = early;
        due = shiftDay(given || today, 1);
      }
      return { title, due, time };
    }
    // Today: the next time a clock shows it. Another day: waking hours.
    const usual = bare === 12 || bare < 7 ? late : early;
    if (today === dayKey(now) && (!due || due === today)) {
      // Just after midnight, "at 5" still means the afternoon.
      const next = (bare < 6 ? [late] : [early, late]).find((v) => v > nowTime);
      time = next && !(bare === 12 && next === early) ? next : usual;
    } else time = usual;
    if (!due) due = today === dayKey(now) && time <= nowTime ? shiftDay(today, 1) : today;
    const past = due === dayKey(now) && time <= nowTime;
    return { title: s, due, time, assumed: true, ...(past ? { unclear: true } : {}) };
  }
  if (!due && time) {
    const passed = today === dayKey(now) && Date.parse(today + 'T' + time) <= now.getTime();
    due = passed ? shiftDay(today, 1) : today;
  }
  return { title: s, due, time };
}
// "I slept 7 and a half hours", "log 8,000 steps", "log a 45 minute workout yesterday".
function healthLog(text) {
  const t = text
    .toLowerCase()
    .replace(/,(?=\d{3})/g, '')
    .replace(/(\d+) and a half/g, '$1.5')
    .replace(/[.!?]+$/, '');
  const ago = / (?:yesterday|last night)$/.test(t) ? (/yesterday$/.test(t) ? 1 : 0) : 0;
  const s = t.replace(/ (?:today|yesterday|last night|this morning)$/, '');
  const rules = [
    [/^(?:i slept(?: for)?|log) (\d+(?:\.\d+)?) (?:hours?|hrs?)(?: of sleep)?$/, (v) => (/sle/.test(s) ? { sleep: v } : null)],
    [/^(?:i slept|log) (\d+) hours? (?:and )?(\d+) min(?:ute)?s?(?: of sleep)?$/, (v, w) => (/sle/.test(s) && w < 60 ? { sleep: Math.round((v + w / 60) * 100) / 100 } : null)],
    [/^(?:i (?:walked|took|did)|log) (\d+) steps$/, (v) => ({ steps: v })],
    [/^(?:i (?:did|finished|had)|log) (?:a )?(\d+)[- ]min(?:ute)?s? (?:workout|of exercise|exercise|lift|session)$/, (v) => ({ minutes: v })],
    [/^(?:i (?:walked|ran)|log) (?:a )?(\d+(?:\.\d+)?) ?(?:km|kilometers?)(?: (?:run|walk))?$/, (v) => ({ distance: v })],
    [/^(?:i (?:walked|ran)|log) (?:a )?(\d+(?:\.\d+)?) ?(?:mi|miles?)(?: (?:run|walk))?$/, (v) => ({ distance: Math.round(v * 160.9344) / 100 })],
  ];
  for (const [pattern, make] of rules) {
    const m = s.match(pattern),
      values = m && make(Number(m[1]), Number(m[2]));
    if (!values) continue;
    try {
      for (const [k, v] of Object.entries(values)) healthValue(k, v);
    } catch {
      return null;
    }
    // Last night's sleep belongs to today. Last night's run belongs to yesterday.
    return { values, ago: !('sleep' in values) && / last night$/.test(t) ? 1 : ago };
  }
  return null;
}
// "in Road to Rome to run the tests" names a workspace before the instruction.
// The longest matching workspace name wins, so names may contain "to", ":" or ",".
// "run the tests in Jarv" names it at the end. That needs the full name.
function addressed(body, names) {
  const m = String(body).match(/^in\s+([\s\S]+)$/i);
  if (!m) {
    const text = String(body).trim().replace(/[.!?]+$/, '');
    const last = names
      .filter((n) => text.toLowerCase().endsWith(' in ' + n.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0];
    return last ? { name: last, ask: text.slice(0, -(last.length + 4)).trim() } : null;
  }
  let best = null;
  for (const name of names) {
    if (m[1].slice(0, name.length).toLowerCase() !== name.toLowerCase()) continue;
    const rest = m[1].slice(name.length).match(/^(?:,? to|:|,)\s+(\S[\s\S]*)$/i);
    if (rest && (!best || name.length > best.name.length)) best = { name, ask: rest[1] };
  }
  return best;
}
// Every line here must parse to a command. A test checks them all.
const commandGroups = {
  'Your day': ['Good morning', 'Wrap up my day', "What's due tomorrow?", 'Plan a study block for tomorrow', 'What should I work on next?', "What's on my calendar tomorrow?", 'When is my next meeting?', 'Am I free tomorrow at 3 pm?', 'Find time for a 30 minute workout tomorrow', 'Start a 25 minute focus timer', 'How long did I focus this week?', 'How much time is left?'],
  Agents: ['Who needs me?', 'What are my agents doing?', "What's still running?", 'Hand off from Claude to Codex', 'Switch to Jarv', 'What is Codex doing?', 'Tell Codex in Jarv to run the tests', 'Ask both agents to plan a new feature', 'Start Codex in Jarv', 'Start my agents', 'Pair agents to add a voice shortcut', 'Show the agent floor', 'Check my pull requests', 'Review my changes'],
  Planner: ['Remind me to call Sam tomorrow at 9 am', 'Remind me in 20 minutes to take a walk', 'Remind me Friday at 3 pm to send the invoice', 'Move send the invoice to Monday', 'Add a habit Read', 'Add a goal Ship the first release', 'Check off Read', 'Journal Today I learned…', 'Make a study plan for CFA Level I', 'Weekly review'],
  Markets: ['Read my market brief', 'How did NVIDIA do versus SPY?', 'What is the ten-year Treasury yield?', 'Quote Bitcoin'],
  Health: ['How did I sleep?', 'How many steps did I take yesterday?', 'I slept 7.5 hours', 'Log a 45 minute workout'],
  Creator: ['Reel idea sunrise over Koh Tao', 'Photo idea gym mirror in black and white', 'What am I posting this week?'],
  'Memory and apps': ['Remember that my best focus time is the morning', 'Recall focus', 'Run deep work', 'Open Market Desk', 'Open Creator Studio', 'Open Coding Station', 'Switch to Moonrise', 'Ask Daybook to prepare a meeting brief'],
};
// Command-K. Lower is better: whole title, start of it, starts of words, initials, other names, anywhere.
function paletteSearch(rows, query, recent = []) {
  const q = query.trim().toLowerCase(),
    parts = q.split(/\s+/),
    // Kept on the row, so long saved prompts are read once and not on every key.
    split = (v) => v.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const score = (r) => {
    const { t, words, other } = (r.found ||= { t: r.text.toLowerCase(), words: split(r.text.slice(0, 500)), other: split(r.text.slice(0, 500) + ' ' + (r.also || '')) });
    const n =
      t === q
        ? 0
        : t.startsWith(q)
          ? 1
          : parts.every((v) => words.some((w) => w.startsWith(v)))
            ? 2
            : q.length > 1 && words.map((w) => w[0]).join('').startsWith(q)
              ? 3
              : parts.every((v) => other.some((w) => w.startsWith(v)))
                ? 4
                : parts.every((v) => t.includes(v))
                  ? 5
                  : 9;
    if (n === 9) return n;
    return n - (n < 3 && (r.group === 'To check' || r.group === 'Running') ? 1.5 : 0) - (recent.includes(r.id) ? 0.5 : 0);
  };
  return rows
    .map((r) => [r, score(r)])
    .filter(([, n]) => n < 9)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 30)
    .map(([r]) => r);
}
// Near misses only. Shared words are weighted by how rare they are in the list.
function suggestCommands(text, list = Object.values(commandGroups).flat()) {
  const words = (v) =>
    [...new Set(v.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/))]
      .filter((w) => w.length > 2 && !/^(?:the|and|for|did|does|what|how|are|you|can|this|that|with|from|have|was|who)$/.test(w))
      .map((w) => w.replace(/(?:ings?|es|s)$/, ''));
  const all = list.map(words),
    asked = words(text);
  return list
    .map((line, i) => ({
      line,
      score: asked
        .filter((w) => all[i].includes(w))
        .reduce((sum, w) => sum + 1 / all.filter((set) => set.includes(w)).length, 0),
    }))
    .filter((v) => v.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((v) => v.line);
}
// Only a whole, plain answer counts. "Save the whales" is not a yes.
function confirmWord(text) {
  if (/\d/.test(text)) return '';
  const t = String(text).toLowerCase().replace(/[’]/g, "'").replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:yes|yep|yeah|save|save it|yes save it|sure|ok|okay|sounds good)(?: please)?$/.test(t)) return 'save';
  if (/^(?:no|nope|cancel|cancel (?:that|it)|don't save(?: it)?|do not save(?: it)?|never ?mind|stop)(?: (?:please|thanks|thank you))?$/.test(t)) return 'cancel';
  if (/^(?:edit|edit it|change|change (?:it|that))(?: please)?$/.test(t)) return 'edit';
  return '';
}
// Speech often hears "Jarv" as "Jarvis" and "Copilot" as "co-pilot".
// An exact match wins, then one unique close name. Never a guess between two.
function matchWorkspace(said, names) {
  const plain = (v) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const q = plain(said.replace(/^(?:the|my) /i, '').replace(/ (?:workspace|project)$/i, ''));
  if (!q) return '';
  const exact = names.filter((n) => plain(n) === q);
  if (exact.length) return exact.length === 1 ? exact[0] : '';
  const near = names.filter((n) => {
    const p = plain(n);
    return p.length > 3 && q.length > 3 && (p.startsWith(q) || (q.startsWith(p) && q.length - p.length < 3));
  });
  return near.length === 1 ? near[0] : '';
}
// "And Friday?" or "what about Codex?" after a calendar or agent question. last is the command
// before this one. Returns null when the words don't fit it, so nothing is guessed.
function followUp(text, last, names = [], today = dayKey()) {
  const m = text.trim().match(/^(?:and|what about|how about|and what about)(?: (?:on|for|in))? (.+?)[.!?]*$/i);
  if (!m || !last) return null;
  // Short forms too, or "tmrw" would count from the day already being discussed.
  const rest = m[1].replace(/\b(?:tmrw|tmr|tmw)\b/gi, 'tomorrow').replace(/\btonite\b/gi, 'tonight');
  if (last.kind === 'agenda' && !last.next) {
    // Without a day in the words, read the time on the day already being discussed.
    const named = /today|tomorrow|tonight|day\b|this (?:morning|afternoon|evening)/i.test(rest),
      base = named ? today : last.day || today,
      c = parseCommand('am i free ' + rest, base);
    if (c.kind !== 'agenda') return null;
    // Late midnight belongs to the next day, as it does when asked in full.
    const day = named || base !== today || c.time.startsWith('00:') ? c.day : base;
    if (!last.free) return c.time || c.part ? null : { ...last, day };
    return { ...last, day, time: c.time || (c.part ? '' : last.time), part: c.part || (c.time ? '' : last.part) };
  }
  if (last.kind === 'agents' && (last.scope === 'one' || last.scope === 'all')) {
    const c = readCommand('what is ' + rest + ' doing', today);
    if (c.kind === 'agents') return { ...c, place: c.place || last.place || '' };
    const place = last.scope === 'one' && matchWorkspace(rest, names);
    return place ? { ...last, place } : null;
  }
  return null;
}
// People open with "yo", "hey can you" and "so uh". None of it changes what they ask for.
// Only the start is touched, so the words of a task, memory or journal entry stay as said.
function plainStart(text) {
  const opener =
    /^(?:(?:hey|okay|ok)[,\s]+)?jarvis\b[,\s!.:]*|^(?:hey|hi|hello|yo|okay|ok|alright|aight|all right|so|well|um+|uh+|er+|bro|dude|man|just|actually|real quick|quick|please|pls|like)(?:[,\s!.]+|$)|^(?:(?:can|could|would|will) (?:you|u)|i(?: need|'d like| want) you to)[,\s]+|^(?:do you know|tell me|let me know) (?=(?:what|how|when|who|my)\b)/i;
  let s = text.trim();
  for (let i = 0; i < 8; i++) {
    const next = s.replace(opener, '').trim();
    if (next === s) break;
    s = next;
  }
  return s
    .replace(/^(what|how|who|when|where)(?:s| s) /i, "$1's ")
    .replace(/^how'?d /i, 'how did ')
    .replace(/^im /i, "i'm ")
    .replace(/^ive /i, "i've ")
    .replace(/^dont /i, "don't ")
    .replace(/^lets /i, "let's ")
    .replace(/^(?:gimme|give me) /i, 'give me ')
    .replace(/^open up /i, 'open ')
    .replace(/^(?:(?:let me|lemme|i (?:want|need|wanna)(?: to)?) )?(?:see|show me) (?!(?:how|what|why|when|where|who|if|an?|some)\b)(?:my |the )?/i, 'show ')
    .replace(/^show me (?=(?:what|when|how)'s )/i, '')
    .replace(/^(?:jump (?:in)?to|hop (?:in|on)?to|switch (?:me )?(?:over )?to|head to|get me to) /i, 'switch to ')
    .replace(/^(?:fire|spin|boot) up (?=(?:my |the )?(?:claude|codex|code ?rabbit|both agents|agents)\b)/i, 'start ')
    .replace(/^(?:kill|shut down|quit|close) (?=(?:my |the )?(?:claude|codex|code ?rabbit)\b)/i, 'stop ')
    .replace(/^(?:have|get) (claude(?: code)?|codex) (?!to\b|(?:code|and|changes?|tokens?|sessions?|commits?|tests?|agents?|usage|limits?|pricing|updates?|credits?|access|ready|responded|replied|been|got|made|at|done|finished|stuck|started|going|running|back|up|in|on|for)\b)/i, 'have $1 to ');
}
const countWord = '(?:\\d{1,3}|an?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)';
// "an hour and a half" and "twenty five minutes" in whole minutes. 0 when it isn't a length.
function spokenMinutes(text) {
  const s = text.toLowerCase().trim();
  if (/^(?:a )?half (?:an |a )?hour$/.test(s)) return 30;
  const m = s.match(new RegExp('^(' + countWord + ')( and a half)?[- ](min(?:ute)?s?|hours?|hrs?)(?: and (a half|' + countWord + ')(?: min(?:ute)?s?)?)?$'));
  if (!m) return 0;
  const hours = m[3][0] === 'h',
    extra = m[4] === 'a half' ? 30 : m[4] ? delayCount(m[4]) : 0;
  if (!hours && m[4]) return 0;
  return Math.round((delayCount(m[1]) + (m[2] ? 0.5 : 0)) * (hours ? 60 : 1) + extra);
}
// The end of a dictated task, written the way extractTask reads it: "at like six thirty tonight"
// becomes "tonight at 6:30". Words that aren't clearly a time stay where they are.
function spokenTime(text) {
  const hours = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve',
    weekday = '(?:sun|mon|tues|wednes|thurs|fri|satur)day',
    part = '(?:morning|afternoon|evening|night)',
    hourOf = (v) => (/^\d/.test(v) ? v : String(delayCount(v)));
  let s = text
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\b(?:tmrw|tmr|tmw)\b/gi, 'tomorrow')
    .replace(/\btonite\b/gi, 'tonight');
  const polite = s.match(/^(.+?),? (?:please|pls|thanks|thank you)$/i);
  if (polite && !/\b(?:say|saying|write|send|a|to|and|with)$|^(?:text|tell|message|email|reply|write|send)\b/i.test(polite[1])) s = polite[1];
  const loose = '(?: (?:like|around|about|maybe|uh+|um+))*';
  const wait = s.match(new RegExp(' in' + loose + ' ((?:a )?half an hour|a couple(?: of)? hours|' + countWord + '(?: and a half)? (?:min(?:ute)?s?|hours?|hrs?)(?: and a half)?)$', 'i'));
  if (wait) {
    const n = /couple/i.test(wait[1]) ? 120 : spokenMinutes(wait[1]);
    return n ? s.slice(0, wait.index) + ' in ' + n + ' minutes' : s;
  }
  const day = '(?: (?:on |for )?(?:today|tonight|(?:tomorrow|' + weekday + ')(?: ' + part + ')?)| (?:in the|this) ' + part + ')?$';
  const turn = s.match(new RegExp(' (?:at|by|around)' + loose + ' (half past|quarter past|quarter to) (' + hours + '|\\d{1,2})(' + day.slice(0, -1) + ')$', 'i'));
  const clock =
    !turn &&
    s.match(
      new RegExp(
        ' (?:(?:(?:at|by|around)' + loose + ' )(' + hours + '|\\d{1,2})|(?:for )?(' + hours + '|\\d{1,2})(?=(?:[: ]?(?:[0-5]\\d|fifteen|thirty|forty[- ]five))? ?[ap]\\.? ?m\\b))' +
          '(?:[: ]?([0-5]\\d|fifteen|thirty|forty[- ]five))?(?: ?(?:o\'?clock|-?ish))?(?: ?([ap])\\.? ?m\\.?)?(' + day.slice(0, -1) + ')$',
        'i'
      )
    );
  if (turn) {
    const h = Number(hourOf(turn[2])),
      to = /to$/i.test(turn[1]);
    if (h < 1 || h > 12) return s;
    return s.slice(0, turn.index) + turn[3] + ' at ' + (to ? (h + 10) % 12 + 1 : h) + ':' + (to ? '45' : /^half/i.test(turn[1]) ? '30' : '15');
  }
  if (clock) {
    const h = hourOf(clock[1] || clock[2]),
      min = !clock[3] ? '' : ':' + (/^\d/.test(clock[3]) ? clock[3] : delayCount(clock[3]));
    // "Between 5 and 6 pm" and "before 6 pm" aren't one time.
    // "The 5 pm" and "my 9 am" name a thing. Taking the time out would leave half a title.
    if (!clock[1] && /\b(?:a|an|the|my|our|your|his|her|their|this|that|next)$/i.test(s.slice(0, clock.index))) return s;
    if (Number(h) > 23 || /\b(?:and|or|to|than|from|between|before|after|until|till|since|not)$/i.test(s.slice(0, clock.index))) return s;
    return s.slice(0, clock.index) + clock[5] + ' at ' + h + min + (clock[4] ? ' ' + clock[4].toLowerCase() + 'm' : '');
  }
  // With no clock time the day is still plain, and the part of it stays in the words.
  if (/ tonight$| this (?:morning|afternoon|evening)$/i.test(s)) return s + ' today';
  const named = s.match(new RegExp('^(.+?) (?:on )?(tomorrow|' + weekday + ') (' + part + ')$', 'i'));
  if (named && !/ (?:for|about|black|cyber|good|next|this|last|every|and|or|since|before|after|until|till|from|the|a)$/i.test(named[1])) return named[1] + (/night/i.test(named[3]) ? ' at night ' : ' in the ' + named[3] + ' ') + named[2];
  return s;
}
// Names people say for a ticker. A ticker on the watchlist already answers to itself.
const saidTickers = {
  nvidia: 'NVDA', nasdaq: 'QQQ', 's&p': 'SPY', 's&p 500': 'SPY', 's and p': 'SPY', 's and p 500': 'SPY', 'sp 500': 'SPY', apple: 'AAPL', tesla: 'TSLA',
  google: 'GOOGL', alphabet: 'GOOGL', microsoft: 'MSFT', amazon: 'AMZN', meta: 'META', netflix: 'NFLX', broadcom: 'AVGO', micron: 'MU', semis: 'SOXX',
  'small caps': 'IWM', 'two year': 'US2Y', '2 year': 'US2Y', 'five year': 'US5Y', '5 year': 'US5Y', 'ten year': 'US10Y', '10 year': 'US10Y', 'thirty year': 'US30Y', '30 year': 'US30Y',
};
// '' unless the words clearly name something traded, so "how is mom doing" stays a question.
function saidMarket(text) {
  const stock = /(?: stock| shares)$/i.test(text),
    q = text.trim().replace(/^the /i, '').replace(/(?: stock| shares| price| yield)$/i, '').replace(/-/g, ' ').toLowerCase(),
    up = q.toUpperCase();
  if (Object.hasOwn(saidTickers, q)) return saidTickers[q];
  if (/^\$[a-z]{1,5}$/.test(q)) return up.slice(1);
  const known = [...Market.blank().watch, ...Market.coins, ...Market.rates];
  if (known.some((s) => s === up || s === up + '-USD' || Market.label(s).toUpperCase() === up)) return up;
  return stock && /^[a-z]{1,5}$/.test(q) ? up : '';
}
// Words that are kept as said: a task, a memory, a journal entry, a request for an agent.
const keptKinds = ['task', 'remember', 'journal', 'handoff', 'complete', 'move', 'routine', 'idea', 'habit', 'goal', 'daybook', 'recall', 'study', 'pair'];
function parseCommand(text, today = dayKey()) {
  const s = plainStart(text),
    out = readAll(s, text, today);
  // Voice often puts the name last: "Good night, Jarvis". Only after a comma, so "what is Jarvis"
  // keeps its last word. Never from words that are kept, or from anything with a colon.
  const bare = s.includes(':') ? s : s.replace(/,\s*jarvis[.!?]*$/i, '').trim();
  return bare && bare !== s && !keptKinds.includes(out.kind) ? readAll(bare, text, today) : out;
}
function readAll(s, text, today) {
  const c = readCommand(s, today);
  // A plain command wins. Looser wording is read only where nothing clear was said.
  const loose = ['ask', 'open', 'routine', 'journal'].includes(c.kind) ? looseCommand(s, today) : null,
    out = loose || c;
  if (out.kind === 'task') return { ...out, body: spokenTime(out.body) };
  const tail = /(?:,? (?:please|pls|thanks|thank you|for me|real quick|right now|rn|bro|man|dude))+$/i;
  if (['open', 'complete', 'market', 'routine'].includes(out.kind)) out.body = out.body.replace(tail, '');
  // "See you later" is not a place.
  if (out.kind === 'open' && /^show /i.test(s) && !/\bshow\b/i.test(text)) out.soft = true;
  if (out.place) out.place = out.place.replace(tail, '');
  if (out.kind === 'market' && Object.hasOwn(saidTickers, out.body.toLowerCase()) && out.body.toLowerCase() !== 'nvidia') out.body = saidTickers[out.body.toLowerCase()];
  return out;
}
function looseCommand(text, today) {
  const action = (kind, body = '') => ({ kind, body }),
    // Fillers in the middle go only here. Text that is saved is read from the original words.
    t = text
      .replace(/[.!?]+$/, '')
      .replace(/(?:,? (?:please|pls|thanks|thank you|for me|real quick|right now|rn|bro|man|dude|yet|jarvis))+$/i, '')
      .replace(/,? (?:uh+|um+),?(?= )/gi, '')
      .replace(new RegExp(' (?:like|about|around|maybe) (?=' + countWord + '\\b)', 'gi'), ' ')
      .trim(),
    is = (pattern) => t.match(new RegExp('^(?:' + pattern + ')$', 'i')),
    dayWord = '(today|tonight|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day)',
    dayOf = (v) => (!v ? '' : /^to(?:day|night)$/i.test(v) ? today : extractTask('x ' + v, today).due);
  let m;
  const said = t === text ? null : readCommand(t, today);
  if (said && /^(?:agenda|agents?|block|brief|clock|evening|fitness|focus(?:ed)?|help|log|market|open|priorities|review|timer)$/.test(said.kind)) return said;
  if (is("what(?:'s| is) today(?:'s date)?")) return action('clock');
  // What now, and the shape of a day or a week.
  if (is("what now|now what|what(?:'s| is) (?:up )?next(?: for me)?|(?:run|walk) me through (?:my|the|today's) day|what(?:'s| does) my day look(?:ing)? like(?: today)?|what(?:'s| does) today look like|how(?:'s| is) my day(?: looking)?|what(?:'s| is) (?:on|up) for today|what(?:'s| is) my day")) return action('brief');
  if (is("what (?:should|do|can) i (?:do|work on|focus on|tackle)(?: (?:now|next|first|today))?|what(?:'s| is) the (?:move|priority|plan)(?: (?:now|today))?|what(?:'s| is) (?:due|overdue)(?: today)?|what do i (?:need|have) to (?:do|get done)(?: today)?|what are my (?:priorities|tasks)(?: (?:for )?today)?")) return action('priorities');
  if (is("(?:how(?:'s| is)|what(?:'s| is| does)) my week look(?:ing)?(?: like)?|what(?:'s| is| do i have) (?:on|going on|happening)? ?this week|what do i have this week|what(?:'s| is) (?:on )?(?:my|the) (?:schedule|calendar|agenda) (?:for )?this week")) return action('agenda');
  if (
    (m = is(
      "(?:what(?:'s| is| does) (?:my )?(?:the plan for )?" + dayWord + " look(?:ing)? like|how(?:'s| is| does) (?:my )?" + dayWord + " look(?:ing)?|what(?:'s| is) my (?:day|schedule|calendar) (?:look )?(?:like )?(?:for |on )?" + dayWord +
        '|what(?: do i have|\'s| is(?! today)| have i got) (?!today$)(?:the plan (?=for))?(?:going on |happening |up |on )?(?:for |on )?' + dayWord + '|what(?:\'s| is) on (?:my|the) (?:calendar|schedule|agenda) (?:for |on )?' + dayWord + '|what am i doing (?:on )?' + dayWord +
        '|show (?:calendar|schedule|agenda) (?:for |on )?' + dayWord +
        ')'
    ))
  )
    return { ...action('agenda'), day: dayOf(m.slice(1).find(Boolean)) };
  if (is("how long (?:until|till|til|before) my next (?:meeting|event|call|class)|(?:when|what)(?:'s| is) my next (?:class|thing|appointment)|what(?:'s| is) (?:up )?next on my (?:calendar|schedule)")) return { ...action('agenda'), next: true };
  if ((m = is('when am i (?:free|open|available)(?: (?:on )?' + dayWord + ')?'))) return { ...action('agenda'), free: true, day: dayOf(m[1]) || today, time: '', part: /tonight/i.test(m[1] || '') ? 'evening' : '' };
  if (/^(?:(?:do|have) i (?:have |got )|(?:have i )?got |am i )/i.test(t)) {
    const asked = t.replace(/^(?:(?:do|have) i (?:have|got)|(?:have i )?got) (anything|something|plans|meetings|a meeting|any meetings)(?: (?:going on|planned|scheduled|happening|on))?(?= )/i, (_, v) => 'do i have ' + (v === 'meetings' ? 'any meetings' : v));
    const plain = spokenTime(asked.replace(/day night\b/i, 'day evening').replace(/tomorrow night\b/i, 'tomorrow evening')).replace(/ (tonight|this \w+) today$/i, ' $1'),
      free = readCommand(plain.replace(/ (tonight|this \w+) today$/i, ' $1'), today);
    if (free.kind === 'agenda') return free;
  }
  // Finding time, and the focus timer.
  const span = '((?:half an hour|' + countWord + '(?: and a half)?[- ](?:min(?:ute)?s?|hours?|hrs?)(?: and (?:a half|' + countWord + '(?: min(?:ute)?s?)?))?))',
    doing = '(focus(?: block)?|study(?:ing)?|work(?:ing)? ?out|(?:the )?gym|lift(?:ing)?|(?:go for )?a walk|walk|(?:go for )?a run|run|film(?:ing)?|exercise)',
    slot = (v) => (/stud/i.test(v) ? 'study' : /gym|lift|work/i.test(v) ? 'workout' : /walk/i.test(v) ? 'walk' : /run/i.test(v) ? 'run' : /film/i.test(v) ? 'film' : /exer/i.test(v) ? 'exercise' : 'focus'),
    block = (what, length, day) => ({ ...action('block', slot(what)), minutes: length ? spokenMinutes(length) : slot(what) === 'study' ? 50 : 25, ...(day ? { day: dayOf(day) } : {}) });
  if ((m = is('(?:find|block|book|schedule)(?: me| off| out)? (?:' + span + '|(?:some |me )?time) (?:to|for) (?:a |my )?' + doing + '(?: (?:on |for )?' + dayWord + ')?'))) return block(m[2], m[1], m[3]);
  if ((m = is('(?:when can i (?:go to |hit |get to )?|do i have time (?:for|to) (?:a |my )?|(?:schedule|book|block) (?:a |my )?)' + doing + '(?: (?:on |for )?' + dayWord + ')?'))) return block(m[1], '', m[2]);
  if (
    (m = is("(?:start|set|give me|begin) (?:a |an |my )?(?:" + span + " )?(?:focus(?:ing)?(?: session| timer| block)?|timer|stud(?:y|ying)(?: session| timer)?)(?: for " + span + ')?')) ||
    (m = is("(?:let's |i'm gonna |i want to |i wanna |let me )?(?:lock in|focus|study)(?: for)? " + span + "()")) ||
    (m = is("(?:let's |time to )?lock in()()"))
  )
    return action('focus', m[1] || m[2] ? String(Math.round(spokenMinutes(m[1] || m[2]))) : '');
  if (is('(?:start|do) (?:a )?pomodoro(?: timer| session)?')) return action('focus', '25');
  // Jarv's timer can pause, not clear. The answer says "paused".
  if ((m = is('(pause|stop|cancel|end|resume|continue|unpause|kill) (?:the |my )?(?:(?:focus )?timer|(?:focus|study) session)'))) return action('timer', /^(?:resume|continue|unpause)$/i.test(m[1]) ? 'resume' : 'pause');
  if (is("how (?:much time|long|many minutes) (?:do i have left|is left|left|have i got left)(?: on (?:the|my) timer)?")) return action('timer', 'left');
  if ((m = is("(?:how (?:long|much|many (?:hours|minutes)) (?:did|have) i (?:been )?(?:focus(?:ed|ing)?|study|stud(?:ied|ying))|what(?:'s| is) my (?:study|focus) time)(?: for)?( today| this week| so far)?")))
    return action('focused', /week/i.test(m[1] || '') ? 'week' : 'day');
  // Tasks. Each one still opens its dialog, or reads back before it saves.
  if ((m = text.match(/^(?:put|throw|stick|add) (.+?) (?:on|onto|in|to) (?:my|the) (?:to[- ]?do(?:s| list)?|tasks?(?: list)?|list)((?: (?:for|by|on|at) | (?=today|tonight|tomorrow)).+)?$/is))) return action('task', m[1] + (m[2] || ''));
  if ((m = text.match(/^(?:add to (?:my|the) (?:to[- ]?do )?list|new (?:task|to-?do)|add (?:a )?(?:todo|reminder)(?: to)?)[: ,]+(.+)/is))) return action('task', m[1]);
  const when = '((?:in|at|around|by|for) .{1,40}?|(?:on )?(?:today|tonight|tomorrow|tmrw|this (?:morning|afternoon|evening)|(?:sun|mon|tues|wednes|thurs|fri|satur)day).{0,40}?)';
  if ((m = text.match(new RegExp('^(?:remind me|set (?:me )?(?:a )?reminder) ' + when + ' (?:to|about) (.+)$', 'is')))) return action('task', m[2].replace(/[.!?]+$/, '') + ' ' + m[1].replace(/^for (?=\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon)\b)/i, 'at ').replace(/^for /i, ''));
  if ((m = text.match(/^(?:remind me|set (?:me )?(?:a )?reminder) (?:about |for )?(?!(?:what|how|why|when|where|who|which|if|that|of|again|later|about|to|in|at|on|every|today|tonight|tomorrow|this|next)\b)(.{2,})/is)) && !/\?$/.test(text)) return action('task', m[1]);
  if ((m = is('(?:mark|check|cross|tick) (?!(?:if|that|whether|when|on|with) )(.+?) (?:as |off as )?(?:done|off|complete|completed|finished)(?: my list)?')) || (m = is('(?:cross|tick|check) off (.+)'))) return action('complete', m[1]);
  // Anything can be "finished", so these act only when a task or habit has that name.
  if ((m = is("(?:i'm |i am |all )?(?:done with|finished with) (.+)|i(?:'ve| have)? (?:just )?(?:finished|did|completed) (.+)|finished (.+)")) && !healthLog(spokenHealth(t))) return { ...action('complete', (m[1] || m[2] || m[3]).replace(/^(?:my )?(.+) habit$/i, '$1').replace(/^my /i, '')), soft: true };
  if ((m = text.match(/^(?:move|push|bump|reschedule)(?: back)? (.+?) (?:to|till|until) (.+)$/i))) {
    const to = m[2].replace(/^(?:like|around|about) /i, ''),
      read = [' ', ' at '].map((join) => extractTask(spokenTime('x' + join + to), today)).find((v) => (v.due || v.time) && v.title === 'x' && !v.unclear);
    if (read) return { ...action('move', m[1]), day: read.time && !/day\b|tomorrow|tonight|tmrw/i.test(to) ? '' : read.due, time: read.time, ...(read.assumed ? { assumed: true } : {}) };
  }
  // Habits, journal and memory.
  if (is("(?:what|which|any) habits (?:do i (?:still )?have left|are left|left|do i have)(?: today)?|did i (?:do|finish|hit) (?:all )?(?:of )?my habits(?: today)?|how are my habits(?: today)?|what(?:'s| is) left (?:for |to do )?today")) return action('evening');
  if ((m = text.match(/^(?:new|start a) (habit|goal)[: ,]+(.+)/is))) return action(m[1].toLowerCase(), m[2]);
  if ((m = text.match(/^(?:journal entry|dear diary|(?:add|write) (?:this )?(?:to|in) my journal)[: ,]+(?:that )?(.+)/is))) return action('journal', m[1]);
  if ((m = text.match(/^(?:keep in mind|note to self|save to memory|(?:make|take) a note(?= that\b|:))[: ,]+(?:that )?(.+)/is))) return action('remember', m[1]);
  if ((m = is("(?:what did i (?:tell you|say|note|save) about|do you remember|what do you know about) (?:what i said about )?(.+)"))) return { ...action('recall', m[1]), soft: true };
  // Agents. "Done" and "waiting" only count with an agent in the sentence.
  if (is("(?:which|what) (?:agents? )?should i check(?: on)? ?(?:next|first)?|who(?:'s| is) (?:waiting(?: on me)?|stuck|blocked)|(?:does|do) (?:anyone|anybody|any agents?|my agents) need me|who should i check(?: on)? (?:next|first)|(?:is )?anything (?:waiting on|need) me|next agent(?: to check)?")) return { ...action('agents'), scope: 'needs' };
  if (is("how(?:'s| is| are) (?:everybody|everyone|the agents|my agents|the team)(?: doing)?|are (?:the|my) agents (?:still )?(?:done|finished|running|working)|what are (?:the|my) agents (?:working on|doing)|what(?:'s| is) everyone (?:doing|working on)")) return { ...action('agents'), scope: 'all' };
  // A workspace has to answer to the name. Otherwise the words stay a question.
  if ((m = is("(?:what(?:'s| is) (?:going on|happening|running)|how(?:'s| is) it going|how are things) (?:in|on|over in) (?:the )?([\\w -]{2,40}?)(?: workspace)?")) && !/^(?:markets?|stocks?|world|news)$/i.test(m[1])) return { ...action('agents'), scope: 'all', place: m[1], soft: true };
  // Health answers go to the screen and are never read aloud.
  if (is('how (?:many|much) (?:steps|exercise|sleep|workouts) (?:did|have) i (?:gotten|got|get|hit|done|do|had)(?: (?:so far|today|yesterday|last night))*')) return action('fitness', t);
  if ((m = is("did i (?:work ?out|lift|exercise|hit the gym)( today| yesterday)?"))) return action('fitness', 'how many workouts' + (m[1] || ''));
  if ((m = is('(?:did i hit|how are|how close am i to) my (?:steps?|step goal)( today| yesterday)?'))) return action('fitness', 'how many steps' + (m[1] || ''));
  const log = healthLog(spokenHealth(t));
  if (log) return { ...action('log'), ...log };
  // Markets. Both sides of a comparison must be something traded.
  const ago = '(?: today| so far| this morning)?';
  if (is("(?:how(?:'s| is| are| did)|what(?:'s| is| are| did)|what happened (?:in|with|to)) (?:the |my )?(?:stock )?markets?(?: (?:doing|do|looking|look|up to))?" + ago + '|(?:the )?market (?:update|check|summary)|(?:give me|read|show) (?:me )?(?:the |my |a )?market (?:brief(?:ing)?|recap|update|summary)')) return action('market');
  if (
    (m = is("(?:how(?:'s| is| are| did)) (.+?) (?:doing|do|trading|looking|perform)" + ago + "|(?:what|where)(?:'s| is) (.+?) (?:at|trading(?: at)?|going for)" + ago + '|how much is (.+?)' + ago + '|(?:is|did) (.+?) (?:up|down|go up|go down)' + ago + '|(.+?) price' + ago))
  ) {
    const name = m.slice(1).find(Boolean),
      symbol = saidMarket(name);
    if (symbol) return action('market', symbol);
  }
  if ((m = is('(?:compare (.+?) (?:to|with|and|vs\\.?|versus|against) (.+?)|(?:how did )?(.+?) (?:do |perform )?(?:vs\\.?|versus|against) (.+?)|(?:did|is) (.+?) (?:beat|beating|outperform(?:ing)?) (.+?))' + ago))) {
    const [a, b] = m.slice(1).filter(Boolean).map(saidMarket);
    if (a && b && a !== b) {
      const [own, other] = a === 'SPY' ? [b, a] : [a, b];
      return { ...action('market', own), compare: true, ...(other === 'SPY' ? {} : { against: other }) };
    }
  }
  // Posts.
  if ((m = text.match(/^(?:(?:i have|i've got|i got|save|here's|new|add|got) )?(?:an |this |my )?(?:idea for (?:a |an )?(reel|photo|tiktok|post|video)|(reel|photo|tiktok|post|video) idea)[: ,]+(?:about |where |of )?(.+)/is)) && !/\?$/.test(text))
    return { ...action('idea', m[3].replace(/[.!?]+$/, '')), format: (m[1] || m[2]).toLowerCase() === 'photo' ? 'photo' : 'reel' };
  if ((m = is("(?:what am i posting|what(?:'s| is) (?:going|getting) (?:out|posted)|(?:what(?:'s| is) )?(?:show )?(?:my )?(?:posting|post|content) (?:plan|schedule|calendar)|(?:what|which|do i have any|any) posts (?:do i have )?(?:going out|planned|scheduled|coming up))(?: (?:for )?(today|tomorrow|this week|next))?"))) {
    const range = (m[1] || 'this week').toLowerCase();
    return { ...action('posts'), range: range === 'this week' ? 'week' : range };
  }
  if (is("(?:when(?:'s| is)|what(?:'s| is)) my next post(?: going out)?|when do i post next|what am i posting next")) return { ...action('posts'), range: 'next' };
  // Settings and help.
  if (is("(?:change|pick|switch) (?:your|the|jarvis'?s?) voice|(?:open |show )?(?:voice|speech) settings")) return action('open', 'voice settings');
  if (is("(?:turn on|turn off|switch to|enable|use) (?:dark|light|night) mode|(?:change|open) (?:my |the )?(?:settings|preferences|theme|wallpaper|name|text size)|settings|preferences|make the text (?:bigger|smaller)")) return action('open', 'settings');
  if (is("what (?:can|should|do) i (?:say|ask|tell)(?: (?:to )?you)?|what (?:else )?can (?:you|u|i) do(?: here)?|what (?:commands|things) (?:do you (?:have|know)|can i (?:say|use))|(?:show |list )?(?:all )?commands|help me|how do i use (?:this|you|jarvis|jarv)|what do you do")) return action('help');
  // "Show" and "go to" are everyday verbs. These are never places.
  if (/^(?:show me (?:how|what|why|when|where|who|if|an?|some)\b|go to (?:sleep|bed|hell|the (?:gym|store))\b)/i.test(text)) return action('ask', text);
  return null;
}
// "I slept like seven and a half hours", "I hit 10k steps", "I lifted for an hour".
function spokenHealth(text) {
  let s = text
    .toLowerCase()
    .replace(/^(?:just |i just |i )?(?=(?:slept|walked|ran|took|did|hit|got|finished|had|lifted|worked out)\b)/, 'i ')
    .replace(/(\d+(?:\.\d+)?) ?k steps/, (_, n) => Math.round(n * 1000) + ' steps')
    .replace(/^i (?:hit|got) (?=[\d,]+ steps)/, 'i did ');
  const gym = s.match(new RegExp('^i (?:lifted|worked out|trained|exercised)(?: for)? (.+?)( today| yesterday)?$'));
  if (gym) {
    const n = spokenMinutes(gym[1]);
    return n ? 'log ' + n + ' minute workout' + (gym[2] || '') : s;
  }
  const words = new RegExp('\\b(?!an?\\b)' + countWord + '(?=(?: and a half)?[- ](?:hours?|hrs?|min(?:ute)?s?|miles?|kilometers?)\\b)', 'g');
  return s.replace(words, (v) => (/^\d/.test(v) ? v : delayCount(v)));
}
function readCommand(t, today) {
  let m;
  const action = (kind, body = '') => ({ kind, body });
  const say = (pattern) => new RegExp('^(?:' + pattern + ')(?:,? (?:please|thanks|thank you))?[.!?]*$', 'i');
  const who = '(claude(?: code)?|codex|code ?rabbit)';
  if (
    say(
      '(?:who|what|which agents?) needs? (?:me|attention|my attention)|who should i check(?: on)?|(?:is|are) any(?:one|body| agents?)? (?:stuck|waiting)(?: on me)?|are my agents (?:stuck|waiting)(?: on me)?|did any(?:thing|one| agents?) (?:fail|crash)|anything need me'
    ).test(t)
  )
    return { ...action('agents'), scope: 'needs' };
  if (
    say(
      "(?:what are|what're|how are) (?:my|the) agents(?: doing| up to)?|are (?:my|the) agents (?:done|finished|running|working)|what did i miss|what happened (?:overnight|while i was (?:away|out|gone))|what did (?:my|the) agents do(?: overnight| while i was (?:away|out|gone))?|where are my agents|who(?:'s| is) working|agent status|active agents|check on (?:my|the) agents|what(?:'s| is) (?:still )?running|is anything (?:still )?running"
    ).test(t)
  )
    return { ...action('agents'), scope: 'all' };
  if (
    (m = t.match(
      new RegExp(
        "^(?:(?:what(?:'s| is)|how(?:'s| is)) " +
          who +
          '(?: (?:doing|up to|working on))|is ' +
          who +
          ' (?:done|finished|stuck|(?:still )?(?:running|working))|did ' +
          who +
          ' (?:finish|fail|crash|stop)|check on ' +
          who +
          ')(?: (?:in|on|for) (.+?))?[.!?]*$',
        'i'
      )
    ))
  ) {
    const k = (m[1] || m[2] || m[3] || m[4]).toLowerCase().replace(/ /g, '');
    return { ...action('agents'), scope: 'one', agent: k.startsWith('claude') ? 'claude' : k, place: m[5] || '' };
  }
  if (
    (m = t.match(
      new RegExp('^(start|launch|open|show|stop|end) (?:the |my )?(claude(?: code)?|codex|code ?rabbit|both agents|agents)(?: (?:in|for|on) (?!me\\b)(.+?))?(?:,? (?:please|for me|now|thanks|thank you))*[.!?]*$', 'i')
    ))
  ) {
    const verb = { launch: 'start', show: 'open', end: 'stop' }[m[1].toLowerCase()] || m[1].toLowerCase(),
      who = m[2].toLowerCase().replace(/ /g, '');
    const agent = who.startsWith('claude') ? 'claude' : /agents$/.test(who) ? 'both' : who;
    // "Open Codex" on its own already has a meaning. So does stopping everything: Jarv won't.
    if (verb === 'start' || (verb === 'open' && m[3] && agent !== 'both') || (verb === 'stop' && agent !== 'both'))
      return { ...action('agent'), verb, agent, place: m[3] || '' };
  }
  if (say("what(?:'s| is) on my plate|what(?:'s| is) most important(?: today)?").test(t)) return action('priorities');
  if (say("good (?:evening|night)|(?:wrap|finish|close) up (?:my|the) day|end (?:my|the) day|how (?:did|was) my day(?: go)?|what(?:'s| is) left today").test(t))
    return action('evening');
  // The evening check in other words. "What's on tomorrow" stays the calendar.
  if (
    say(
      "good ?night(?: jarvis)?|wrap up(?: for (?:the day|today))?|end of (?:the )?day(?: review| wrap-?up)?|evening review|what(?:'s| is) left|what(?:'s| is) (?:due|planned) (?:for )?tomorrow|what needs me tomorrow|plan (?:for )?tomorrow"
    ).test(t)
  )
    return action('evening');
  // "Hand off to Codex", "Hand off from Claude to Codex": the window's Handoff dialog in this
  // workspace. A source named the same as the target ("from Claude to Claude") is not a handoff.
  if ((m = t.match(/^hand ?off (?:(?:from )?(claude(?: code)?|codex) )?to (claude(?: code)?|codex)(?: (?:here|in this workspace))?[.!?]?$/i))) {
    const agent = (name) => (name.toLowerCase().startsWith('codex') ? 'codex' : 'claude');
    if (!m[1] || agent(m[1]) !== agent(m[2])) return { ...action('passAgent'), target: agent(m[2]) };
  }
  // "Switch to Moonrise", "dark mode", "use Golden Hour", "switch to night": the wallpaper theme.
  // name keeps the words, so a workspace called "Moonrise" still opens (see askJarvis).
  // "Turn on dark mode" and the like already open Settings, and still do.
  if (
    !/^(?:turn on|turn off|switch to|enable|use) (?:dark|light|night) mode[.!?]*$/i.test(t) &&
    (m = t.match(
      /^(?:(?:switch to|use|turn on|go to|change to) (?:the )?)?(moonrise|golden hour|(?:dark|night|light|day) (?:mode|theme))(?: theme| wallpaper)?[.!?]?$|^(?:switch|change) to (?:the )?(night|day)[.!?]?$/i
    ))
  )
    return { ...action('theme', /^(?:moonrise|dark|night)/i.test(m[1] || m[2]) ? 'night' : 'day'), name: (m[1] || m[2]).toLowerCase() };
  if (say("good morning|brief me|catch me up|what(?:'s| is) the plan(?: for)? today").test(t)) return action('brief');
  if ((m = t.match(say('(pause|stop|resume|continue) (?:the |my )?(?:focus )?timer'))))
    return action('timer', /^(?:pause|stop)$/i.test(m[1]) ? 'pause' : 'resume');
  if ((m = t.match(say('how (?:long|much) (?:did|have) i (?:focus(?:ed)?|study|studied)(?: for)?( today| this week)?'))))
    return action('focused', /week/i.test(m[1] || '') ? 'week' : 'day');
  if (say('how (?:much time|long) is left(?: on (?:the|my) timer)?|time left').test(t)) return action('timer', 'left');
  if (say("what time is it|what(?:'s| is) the (?:time|date)|what day is it").test(t)) return action('clock');
  if ((m = t.match(/^(?:what(?:'s| is)|anything) on (?:my )?(?:calendar|schedule|agenda)(?: for| on)? (today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)[.!?]*$/i)))
    return { ...action('agenda'), day: extractTask('x ' + m[1], today).due };
  if (
    (m = t.match(
      /^(?:am i (?:free|busy|available|open)|do i have (?:anything|something|plans|a meeting|any meetings))(?: (?:on|for))?((?: (?:this (?:morning|afternoon|evening)|in the (?:morning|afternoon|evening)|morning|afternoon|evening|tonight|today|tomorrow|(?:on )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:at|by) (?:noon|midnight|\d{1,2}(?::[0-5]\d)?(?:\s*[ap]\.?m\.?)?)))*)[.!?]*$/i
    ))
  ) {
    const part = m[1].match(/morning|afternoon|evening|tonight/i)?.[0].toLowerCase() || '',
      words = 'x' + m[1].replace(/ (?:(?:this|in the) )?(?:morning|afternoon|evening)| tonight/i, ''),
      // "Tomorrow at 25" keeps its day. Only the impossible time is dropped.
      whole = extractTask(words, today),
      when = whole.due || whole.time ? whole : extractTask(words.replace(/ (?:at|by) \S+.*$/i, ''), today);
    let day = when.due || today,
      time = when.time;
    if (part && when.assumed) {
      const h = Number(time.slice(0, 2)) % 12,
        late = part !== 'morning';
      if (!/day|tomorrow/i.test(m[1])) day = today;
      if (late && !h && part !== 'afternoon') day = shiftDay(day, 1);
      time = two(h + (late && (h || part === 'afternoon') ? 12 : 0)) + time.slice(2);
    }
    return {
      ...action('agenda'),
      free: true,
      day,
      time,
      part: when.time ? '' : part === 'tonight' ? 'evening' : part,
    };
  }
  if ((m = t.match(/^add (.+) to my (?:to-?do )?list[.!?]*$/is))) return action('task', m[1]);
  if (
    (m = t.match(/^(?:(?:save|add|new|note) (?:a |an )?)?(reel|photo|tiktok|post|video) idea[: ,]+(?:about )?(.+)/is)) &&
    (!/\?$/.test(t) || / idea:/i.test(t))
  )
    return { ...action('idea', m[2].replace(/[.!?]+$/, '')), format: m[1].toLowerCase() === 'photo' ? 'photo' : 'reel' };
  const log = healthLog(t);
  if (log) return { ...action('log'), ...log };
  if (say("(?:when(?:'s| is)|what(?:'s| is)) my next (?:meeting|event|call)").test(t)) return { ...action('agenda'), next: true };
  if ((m = t.match(/^(?:have|get) (claude(?: code)?|codex) to (.+)/is)))
    return { ...action('handoff', m[2]), target: m[1].toLowerCase().split(' ')[0] };
  if ((m = t.match(/^remind me (?:on )?((?:next )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: (?:at|by) [\w:. ]{1,12}?)?) to (.+)$/is)))
    return action('task', m[2].replace(/[.!?]+$/, '') + ' ' + m[1]);
  if ((m = t.match(/^(?:don't let me forget to|set (?:a )?reminder to) (.+)/is))) return action('task', m[1]);
  if ((m = t.match(/^(?:note that|don't forget that) (.+)/is))) return action('remember', m[1]);
  if ((m = t.match(/^(?:take me to|switch to|bring up|pull up) (?:the |my )?(.{1,40})$/i)))
    return { ...action('open', m[1].replace(/[.!?]+$/, '')), soft: true };
  if (
    /^(?:what (?:should i|do i need to) (?:work on|do)(?: next| today)?|priorities|(?:show|open) (?:my |the )?(?:daily brief|top three|priorities))[.!?]?$/i.test(
      t
    )
  )
    return action('priorities');
  if (/^(?:check (?:my )?(?:prs|pull requests)|github status|are my builds passing)[.!?]?$/i.test(t))
    return action('open', 'pull requests');
  if (/^(?:(?:show|read|give me) (?:a |my |the )?)?market (?:brief(?:ing)?|recap)[.!?]?$/i.test(t))
    return action('market');
  if ((m = t.match(/^(?:quote|(?:what(?:'s| is) the )?price of) ([\w$ .&-]{1,48}?)[.!?]?$/i)))
    return action('market', m[1]);
  if (
    (m = t.match(
      /^(?:how did (.+?) (?:do|perform) (?:vs\.?|versus|against)|compare (.+?) (?:with|to|vs\.?|versus)) spy[.!?]?$/i
    ))
  )
    return { ...action('market', m[1] || m[2]), compare: true };
  if (
    (m = t.match(/^(?:what(?:'s| is) the )?(\d{1,2}|two|ten|thirty)[- ]year (?:treasury )?yield[.!?]?$/i))
  ) {
    const tenor = { two: '2', ten: '10', thirty: '30' }[m[1].toLowerCase()] || m[1];
    return action('market', 'US' + tenor + 'Y');
  }
  if (
    (m = t.match(say('(?:(?:(?:make|build|create|set up|start) (?:me )?(?:a |my )?|new )study (?:plan|schedule)(?: for (?:my |the )?(.+?))?|study (?:plan|schedule) for (?:my |the )?(.+?))')))
  )
    return action('study', studyName(m[1] || m[2] || ''));
  // "Plan a 50 minute study", "Schedule a 2 hour CFA study block tomorrow", "Add a study block".
  if (
    (m = t.match(
      /^(?:(?:plan|schedule|book|block out) (?:an? |my )?|find time (?:to |for (?:an? |my )?)|add (?:an? )?(?=.*\b(?:block|session)\b))(?:(\d{1,3})[- ]min(?:ute)?s? |(\d|an?|one|two|three)[- ]hours? )?(?:cfa )?(focus(?: block)?|workout|work out|walk|exercise|run|film|study)(?: block| session)?(?: (?:on |for )?(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday))?[.!?]?$/i
    ))
  ) {
    const hours = m[2] && (/^(?:an?|one)$/i.test(m[2]) ? 1 : { two: 2, three: 3 }[m[2].toLowerCase()] || +m[2]);
    // "Plan a 0 hour study" or "0 minute": no length to plan, so it stays a question.
    if ((m[2] !== undefined && !hours) || /^0+$/.test(m[1] || '')) return action('ask', t);
    return {
      ...action('block', m[3].toLowerCase()),
      // A study block defaults to 50 minutes, like the Jarvis starter. The rest to 25.
      minutes: hours ? hours * 60 : m[1] !== undefined ? Number(m[1]) : /^study$/i.test(m[3]) ? 50 : 25,
      ...(m[4] ? { day: extractTask('Block ' + m[4], today).due } : {}),
    };
  }
  if (/^(?:(?:open|show|run) code ?rabbit(?: review)?|review my changes)[.!?]?$/i.test(t))
    return action('open', 'coderabbit');
  if ((m = t.match(/^(?:ask )?daybook(?: to)?[: ,]+(.+)/is))) return action('daybook', m[1]);
  if ((m = t.match(/^pair (?:the )?agents(?: to (.+))?[.!?]?$/is))) return action('pair', m[1] || '');
  if ((m = t.match(/^(?:ask|tell) (both(?: agents)?|claude(?: code)?|codex)(?: to|:)? (.+)/is)))
    return { ...action('handoff', m[2]), target: m[1].toLowerCase().split(' ')[0] };
  if ((m = t.match(/^remind me ((?:in |at |today\b|tomorrow\b).{0,55}?) to (.+)$/is)))
    return action('task', m[2].replace(/[.!?]+$/, '') + ' ' + m[1]);
  if ((m = t.match(/^(?:(?:add|create) (?:a )?(?:task|to-do)(?: to)?|remind me to|task)[: ,]+(.+)/is)))
    return action('task', m[1]);
  if ((m = t.match(/^(?:remember(?: that)?|save (?:a )?memory)[: ,]+(.+)/is)))
    return action('remember', m[1]);
  if ((m = t.match(/^(?:what do you remember(?: about)?|search (?:my )?memory(?: for)?|recall)[: ,]*(.*)/is)))
    return action('recall', m[1].replace(/[.!?]+$/, ''));
  if ((m = t.match(/^(?:write in my journal|journal)[: ,]+(.+)/is))) return action('journal', m[1]);
  if ((m = t.match(/^(?:add|create) (?:a )?(goal|habit)[: ,]+(.+)/is)))
    return action(m[1].toLowerCase(), m[2]);
  if ((m = t.match(/^(?:check off|mark done|complete) (.+)/is)))
    return action('complete', m[1].replace(/[.!?]+$/, ''));
  if (
    (m = t.match(
      /^(?:start|set) (?:a )?(?:(\d{1,3})[ -]?min(?:ute)?s? )?(?:focus(?: session| timer)?|timer)(?: for (\d{1,3})(?: min(?:ute)?s?)?)?[.!?]?$/i
    ))
  )
    return action('focus', m[1] || m[2] || '');
  if ((m = t.match(/^run (?:routine )?(.+)/i))) return action('routine', m[1]);
  if ((m = t.match(/^(?:show|open|go to) (?:the |my )?(.+)/i)))
    return action('open', m[1].replace(/[.!?]+$/, ''));
  if (
    /^(?:give me (?:a |my )?|read (?:my )?)?(?:daily |morning |today['’]s )?brief(?:ing)?[.!?]?$|^(?:plan my day|what(?:'s| is) on (?:for )?today|how does my day look|what(?:'s| is) next)\??$/i.test(
      t
    )
  )
    return action('brief');
  if (
    /^(?:health|fitness)(?: brief(?:ing)?| summary)?[.!?]?$|^(?:how (?:did i sleep|much did i sleep)|how (?:many|much) (?:steps|exercise|sleep|workouts)(?: (?:did i|have i) (?:take|taken|walk|walked|get|do|done|log|logged))?|what(?:'s| is| was) my (?:hrv|heart rate variability|resting heart rate|step count|distance|active energy|fitness brief))(?: today| yesterday| last night)?[.!?]?$/i.test(
      t
    )
  )
    return action('fitness', t);
  if (/^(?:what's on (?:my )?calendar|next meeting|calendar|agenda)[.!?]?$/i.test(t)) return action('agenda');
  if (/^(?:weekly review|progress report|review my week|how was my week)[.!?]?$/i.test(t))
    return action('review');
  if (/^(?:help|what can you do)[.!?]?$/i.test(t)) return action('help');
  // Last, so "create a task to finish my study plan" stays a task. A name holds no colon or joining word.
  if (
    (m = t.match(
      say('(?:make|build|create|set up) (?:me )?(?:an? |my )((?:(?!(?:to|about|for|of|on|my|the|from|with)\\b)[^\\s:,]+ ){1,8}?)study (?:plan|schedule)')
    ))
  )
    return action('study', studyName(m[1].trim()));
  return action('ask', t);
}
// Quick add has no dialog to check, so a date is taken only when it is plain. Otherwise every word stays.
function quickTask(text) {
  const read = extractTask(text),
    rest = read.title,
    tail = text.slice(rest.length);
  const plain =
    read.due &&
    rest &&
    !read.unclear &&
    // A question asks about the day. It isn't due then.
    !/\?\s*$/.test(text) &&
    // "Set retries at 5" names no day, so 5 may not be a time.
    (!read.assumed || /\b(?:to(?:day|night|morrow)|(?:sun|mon|tues|wednes|thurs|fri|satur)day|morning|afternoon|evening|\d{4}-\d\d-\d\d)\b/i.test(tail)) &&
    // Never add a task that is already overdue.
    (read.time ? Date.parse(read.due + 'T' + read.time) > Date.now() : read.due >= dayKey()) &&
    // "Ship Friday or Monday", "the day after tomorrow", "failing since Friday", "rename it to today".
    !/(?:\b(?:a|an|the|to|from|since|until|till|before|after|and|or|with|than|other|last|past|of|not|between|black|cyber|super|good|except|but|is|are|was|were|ending|ends|expires?|leaves|starts|happened|broke|failed|crashed)|[,:/&-])$/i.test(rest) &&
    // Another day, a repeat or a clock time is left in the words.
    !/\b(?:yesterday|today|tonight|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day|every|daily|weekly|monthly|(?:next|this) (?:week|weekend|month|year)|\d{1,2}(?::\d\d)? ?[ap]m|(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}|\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*)\b/i.test(rest) &&
    !/ (?:sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)$/i.test(rest);
  return plain ? planTask(rest, read.due, read.time) : planTask(text);
}
if (typeof module !== 'undefined' && module.exports)
  module.exports = {
    dayKey,
    fromKey,
    isDay,
    localTimeExists,
    shiftDay,
    daysEnding,
    weekDays,
    studyTopics,
    studyPlan,
    paletteSearch,
    quickTask,
    streak,
    validId,
    checkTask,
    planTask,
    fresh,
    readState,
    checkTargets,
    readProjects,
    personalMetric,
    safePrompt,
    pairPrompts,
    checkPlan,
    healthValue,
    parseHealth,
    checkHealth,
    mergeTotals,
    pendingTotals,
    Market,
    Creator,
    Reels,
    Floor,
    targetProgress,
    extractTask,
    followUp,
    spanText,
    parseCommand,
    addressed,
    matchWorkspace,
    confirmWord,
    nearDay,
    commandGroups,
    suggestCommands,
  };
