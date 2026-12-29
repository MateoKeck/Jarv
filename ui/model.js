'use strict';
// Pure domain logic. No network, storage or DOM access.
const agents = ['claude', 'codex'];
const terminals = [...agents, 'shell', 'aux'];
const kinds = [...terminals, 'notes', 'tasks', 'prompts', 'activity'];
const targets = [...agents, 'both'];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const two = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-');
const fromKey = (day) => new Date(day + 'T12:00:00');
const displayDay = (day, opts = { month: 'short', day: 'numeric' }) =>
  fromKey(day).toLocaleDateString('en-US', opts);
const displayTime = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const uid = () =>
  'x' +
  Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(16).padStart(8, '0')).join('');
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && dayKey(fromKey(s)) === s;
const validId = (s) => typeof s === 'string' && /^x[0-9a-f]{24}$/.test(s);
const validText = (s, max) => typeof s === 'string' && s.length <= max;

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
function fresh() {
  const projects = [
    newProject('Daybook', 0, 'daybook'),
    newProject('AINA', 1, 'aina'),
    newProject('Sales Copilot', 2, 'sales'),
    newProject('Jarv', 3, 'jarv'),
  ];
  return {
    version: 1,
    projects,
    current: projects[0].id,
    area: 'station',
    name: 'Mateo Keck',
    night: false,
    fold: false,
    opacity: 68,
    font: 14,
    duration: 25,
    voice: '',
    plan: { tasks: [], habits: [], goals: [], journal: {}, memory: [], routines: [], briefTime: '' },
    health: {},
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
    typeof t.done !== 'boolean'
  )
    throw Error('Invalid task');
  const { id, title, due, time, done, completed, goal } = t;
  return { id, title, due, time, done, completed, goal };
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
  const visible = Array.isArray(p.visible)
    ? [...new Set(p.visible)].filter((k) => kinds.includes(k))
    : ['codex', 'claude'];
  const min = Array.isArray(p.min)
    ? [...new Set(p.min)].filter((k) => kinds.includes(k) && !visible.includes(k))
    : [];
  const rects = {};
  for (const k of kinds) {
    const r = p.rects?.[k];
    if (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite))
      rects[k] = r.map((n) => clamp(n, 0, 1));
  }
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
function checkPlan(v) {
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
  const ids = [...tasks, ...goals, ...habits, ...memory, ...routines].map((x) => x.id);
  if (new Set(ids).size !== ids.length) bad();
  return {
    tasks,
    goals,
    habits,
    journal,
    memory,
    routines,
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
function mergeTotals(history, days, source) {
  if (!healthSources.includes(source)) throw Error('Invalid data source');
  for (const [date, row] of Object.entries(days)) {
    if (!isDay(date)) throw Error('Invalid date');
    const prior = history[date] || {};
    for (const k of Object.keys(row)) prior[k] = { value: healthValue(k, row[k]), source };
    history[date] = prior;
  }
}
function readState(v) {
  if (v?.version !== 1) throw Error('Unknown workspace format');
  const projects = readProjects(v.projects);
  const plan = checkPlan(v.plan);
  const goods = checkHealth(v.health);
  const goals = { ...defaultGoals };
  for (const k of Object.keys(goals))
    if (Number.isInteger(v.goals?.[k]) && v.goals[k] > 0) goals[k] = healthValue(k, v.goals[k]);
  return {
    version: 1,
    projects,
    plan,
    health: goods,
    goals,
    current: projects.some((p) => p.id === v.current) ? v.current : projects[0].id,
    name: validText(v.name, 60) && v.name.trim() ? v.name : 'Mateo Keck',
    area: ['station', 'health', 'jarvis'].includes(v.area) ? v.area : 'station',
    night: !!v.night,
    fold: !!v.fold,
    opacity: clamp(Number(v.opacity) || 68, 48, 97),
    font: clamp(Math.round(+v.font || 14), 12, 22),
    duration: clamp(Math.round(+v.duration || 25), 1, 180),
    voice: validText(v.voice, 240) ? v.voice : '',
  };
}
function extractTask(text, today = dayKey()) {
  let s = text
      .trim()
      .replace(/[.!?]+$/, '')
      .trim(),
    due = '',
    time = '';
  const dow = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let i = 0; i < 2; i++) {
    const clock = s.match(/ (?:at|by) (\d{1,2})(?::([0-5]\d))?\s*([ap])?\.?m?\.?$/i);
    if (!time && clock) {
      let h = Number(clock[1]);
      const mer = clock[3]?.toLowerCase();
      if ((mer && (h < 1 || h > 12)) || h > 23) break;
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
  return { title: s, due: due || (time ? today : ''), time };
}
function parseCommand(text) {
  const t = text
    .trim()
    .replace(/^(?:hey |okay |ok )?jarvis\b[,\s!.:]*/i, '')
    .trim();
  let m;
  const action = (kind, body = '') => ({ kind, body });
  if ((m = t.match(/^(?:ask )?daybook(?: to)?[: ,]+(.+)/is))) return action('daybook', m[1]);
  if ((m = t.match(/^pair (?:the )?agents(?: to (.+))?[.!?]?$/is))) return action('pair', m[1] || '');
  if ((m = t.match(/^(?:ask|tell) (both(?: agents)?|claude(?: code)?|codex)(?: to|:)? (.+)/is)))
    return { ...action('handoff', m[2]), target: m[1].toLowerCase().split(' ')[0] };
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
    /^(?:health|fitness)(?: brief(?:ing)?| summary)?[.!?]?$|^(?:how did i sleep|how (?:many|much) (?:steps|exercise|sleep)\b.*|what(?:'s| is) my fitness brief)[.!?]?$/i.test(
      t
    )
  )
    return action('fitness', t);
  if (/^(?:what's on (?:my )?calendar|next meeting|calendar|agenda)[.!?]?$/i.test(t)) return action('agenda');
  if (/^(?:where are my agents|who(?:'s| is) working|agent status|active agents)[.!?]?$/i.test(t))
    return action('agents');
  if (/^(?:weekly review|progress report|review my week|how was my week)[.!?]?$/i.test(t))
    return action('review');
  if (/^(?:help|what can you do)[.!?]?$/i.test(t)) return action('help');
  return action('ask', t);
}
if (typeof module !== 'undefined' && module.exports)
  module.exports = {
    dayKey,
    fromKey,
    isDay,
    shiftDay,
    daysEnding,
    weekDays,
    streak,
    validId,
    checkTask,
    planTask,
    fresh,
    readState,
    readProjects,
    safePrompt,
    pairPrompts,
    checkPlan,
    healthValue,
    parseHealth,
    checkHealth,
    mergeTotals,
    extractTask,
    parseCommand,
  };
