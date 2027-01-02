'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
global.crypto ??= webcrypto;
const m = require('../ui/model.js');
const clone = (o) => JSON.parse(JSON.stringify(o));
const today = '2026-12-28';
const summary = (...days) => ({ schema: 'jarv.health.v1', days });

test('a fresh desktop round-trips without linking folders or importing example totals', () => {
  const state = m.fresh();
  state.projects[0].tasks.push(m.planTask('Read the diff', today, '16:00'));
  const result = m.readState(clone(state));
  assert.deepEqual(result, state);
  assert.ok(m.validId(result.current));
  assert.deepEqual(result.health, {});
  assert.equal(result.plan.tasks.length, 0);
  assert.equal(result.projects[0].folders, undefined);
});

test('backup readers discard unknown process settings and bound window geometry', () => {
  const p = m.fresh().projects[0];
  Object.assign(p, {
    command: 'unsafe',
    executable: '/program',
    rects: { codex: [2, -3, 0.5, 0.6] },
    visible: ['codex', 'codex', 'notanagent'],
    min: ['codex', 'notes'],
  });
  const [v] = m.readProjects([p]);
  assert.ok(!('command' in v));
  assert.deepEqual(v.rects.codex, [1, 0, 0.5, 0.6]);
  assert.deepEqual(v.visible, ['codex']);
  assert.deepEqual(v.min, ['notes']);
  assert.throws(() => m.readProjects([p, p]));
  assert.throws(() => m.readProjects([{ ...p, target: 'shell' }]));
  assert.throws(() => m.readState({ version: 999 }));
});

test('invalid IDs, dates, times and malformed planner items do not reach the desktop', () => {
  const t = m.planTask('Title', today);
  for (const bad of [
    { id: '../bad' },
    { time: '25:01' },
    { time: ['14:00'] },
    { title: ' ' },
    { due: '2026-02-30' },
    { due: '', time: '12:01' },
  ])
    assert.throws(() => m.checkTask({ ...t, ...bad }));
  const p = m.fresh().plan;
  assert.throws(() => m.checkPlan({ ...p, tasks: [t, t] }));
  assert.throws(() => m.checkPlan({ ...p, journal: { [today]: { energy: 6, text: 'bad' } } }));
  assert.throws(() => m.checkPlan({ ...p, memory: [{ text: 42 }] }));
});

test('local dates handle leap years, clock changes and weeks that cross years', () => {
  assert.equal(m.shiftDay('2024-02-28', 1), '2024-02-29');
  assert.equal(m.shiftDay('2026-03-08', 1), '2026-03-09');
  assert.equal(m.shiftDay('2026-11-01', 1), '2026-11-02');
  assert.deepEqual(m.weekDays('2027-01-03'), m.daysEnding('2027-01-03', 7));
  assert.equal(m.weekDays(today)[6], '2027-01-03');
  assert.equal(m.streak(['2026-12-26', '2026-12-27', today, today], today), 3);
  assert.equal(m.streak(['2026-12-26'], today), 0);
});

test('task drafts accept local clock and date in either order', () => {
  for (const q of ['Call tomorrow at 10 a.m.', 'Call at 10 AM tomorrow'])
    assert.deepEqual(m.extractTask(q, today), { title: 'Call', due: '2026-12-29', time: '10:00' });
  assert.deepEqual(m.extractTask('Review on Friday by 3:30 pm', today), {
    title: 'Review',
    due: '2027-01-01',
    time: '15:30',
  });
  assert.equal(m.extractTask('Check at 12 am', today).time, '00:00');
  assert.equal(m.extractTask('Check by 12 pm', today).time, '12:00');
  assert.equal(m.extractTask('Check at 18:05', today).time, '18:05');
  assert.equal(m.extractTask('Check at 27 pm', today).time, '');
  assert.equal(m.extractTask('Check next Thursday', today).due, '');
});

test('relative reminders cross midnight and nonexistent wall times are rejected', () => {
  const late = new Date(2026, 11, 28, 23, 50, 0);
  const c = m.parseCommand('Hey Jarvis, remind me in 20 minutes to walk.');
  assert.equal(c.kind, 'task');
  assert.deepEqual(m.extractTask(c.body, today, late), { title: 'walk', due: '2026-12-29', time: '00:10' });
  assert.equal(m.extractTask('walk in an hour', today, late).time, '00:50');
  assert.equal(m.extractTask('walk in two hours', today, late).time, '01:50');
  assert.equal(m.extractTask('walk in twenty-five minutes', today, late).time, '00:15');
  assert.equal(m.extractTask('walk in a few minutes', today, late).time, '');
  assert.equal(m.extractTask('walk at noon', today, late).due, '2026-12-29');
  assert.equal(m.extractTask('walk today at noon', today, late).due, today);
  assert.equal(m.localTimeExists('2024-02-30', '07:30'), false);
  assert.equal(m.localTimeExists(today, '24:00'), false);
  assert.equal(m.localTimeExists('2026-03-08', '03:30'), true);
  if (process.env.TZ === 'America/Los_Angeles') assert.equal(m.localTimeExists('2026-03-08', '02:30'), false);
  if (process.env.TZ === 'America/Guatemala') assert.equal(m.localTimeExists('2026-03-08', '02:30'), true);
});
test('voice command router distinguishes drafts, questions and delegated actions', () => {
  assert.deepEqual(m.parseCommand('Run CodeRabbit review'), { kind: 'open', body: 'coderabbit' });
  const examples = {
    'Hey Jarvis, give me my morning briefing': 'brief',
    "what's on my calendar?": 'agenda',
    'Remember that afternoons are best': 'remember',
    'What do you remember about focus?': 'recall',
    'How did I sleep?': 'fitness',
    'How many steps did I take yesterday?': 'fitness',
    'Run routine deep work': 'routine',
    'Pair agents to add tests': 'pair',
    'Agent status': 'agents',
    'add a task to read': 'task',
    'remind me to rest tomorrow': 'task',
    'check off read': 'complete',
    'Review my week': 'review',
    'Journal I had a good day': 'journal',
    'open Coding Station': 'open',
    'add a habit walk': 'habit',
    'add a goal publish': 'goal',
    'start a 25 minute focus timer': 'focus',
    'how do I structure this?': 'ask',
    'approve all changes': 'ask',
  };
  for (const [phrase, kind] of Object.entries(examples))
    assert.equal(m.parseCommand(phrase).kind, kind, phrase);
  assert.deepEqual(m.parseCommand('Ask both agents to review the tests'), {
    kind: 'handoff',
    body: 'review the tests',
    target: 'both',
  });
  assert.deepEqual(m.parseCommand('Ask Daybook to draft a reply'), {
    kind: 'daybook',
    body: 'draft a reply',
  });
});

test('prompt validation allows line feeds but blocks terminal control bytes', () => {
  for (const c of ['\r', '\t', '\0', '\x1b', '\x1f', '\x7f', '\x9b'])
    assert.equal(m.safePrompt('a' + c + 'b'), false);
  assert.equal(m.safePrompt('A goal\nA question 👋'), true);
  assert.equal(m.safePrompt('x'.repeat(24001)), false);
});

test('pairing creates separate plans and never assigns two editors', () => {
  const read = m.pairPrompts('Plan a calendar', '');
  assert.match(read.codex, /acceptance tests/);
  assert.match(read.claude, /implementation plan/);
  for (const editor of ['claude', 'codex']) {
    const split = m.pairPrompts('Build a calendar', editor, 'Include week view');
    assert.match(split[editor], /^Implement/);
    assert.equal(Object.values(split).filter((v) => v.startsWith('Implement')).length, 1);
    assert.ok(Object.values(split).every((v) => v.includes('Include week view')));
  }
  assert.throws(() => m.pairPrompts('Test', 'both'));
  assert.throws(() => m.pairPrompts('Test', '', '\x1b[0m'));
});

test('health summaries retain only supported daily values, including real zero', () => {
  const clean = m.parseHealth(
    summary({ date: today, steps: 0, route: 'omitted', sleep: 7.523, workouts: null }),
    today
  );
  assert.deepEqual(clean, { [today]: { steps: 0, sleep: 7.52 } });
  const history = {};
  m.mergeTotals(history, clean, 'Apple Health');
  m.mergeTotals(history, { [today]: { energy: 480 } }, 'Manual');
  assert.deepEqual(history[today].energy, { source: 'Manual', value: 480 });
  assert.equal(history[today].steps.source, 'Apple Health');
  assert.deepEqual(m.checkHealth(history), history);
  assert.throws(() => m.mergeTotals(history, clean, 'Example'));
});

test('each answer uses personal readings of the requested metric and date', () => {
  const yesterday = m.shiftDay(today, -1),
    history = {};
  m.mergeTotals(
    history,
    {
      [m.shiftDay(today, -7)]: { sleep: 8 },
      [yesterday]: { sleep: 6, steps: 100 },
      [today]: { steps: 0 },
    },
    'Apple Health'
  );
  const sleep = m.personalMetric(history, 'How did I sleep?', today);
  assert.equal(sleep.day, yesterday);
  assert.equal(sleep.mean, 7);
  assert.equal(sleep.count, 2);
  assert.equal(m.personalMetric(history, 'sleep last night', today).reading, undefined);
  assert.equal(m.personalMetric(history, 'steps today', today).mean, 50);
  assert.equal(m.personalMetric(history, 'steps yesterday', today).reading.value, 100);
  assert.equal(m.personalMetric(history, 'hrv', today).mean, null);
});

test('an all-overlap import can be retried without changing the proposed values', () => {
  const days = { [today]: { steps: 1200 } },
    history = {};
  m.mergeTotals(history, { [today]: { steps: 1111 } }, 'Manual');
  assert.deepEqual(m.pendingTotals(history, days, false), {});
  assert.deepEqual(m.pendingTotals(history, days, true), { [today]: { steps: 1200 } });
  assert.equal(history[today].steps.value, 1111);
});

test('invalid units, keys, bounds, repeated and far future days are rejected', () => {
  for (const field of [
    { steps: '6' },
    { steps: 1.2 },
    { hrv: -1 },
    { rhr: 0 },
    { sleep: 26 },
    { energy: Infinity },
    { steps: NaN },
    { workouts: 101 },
  ])
    assert.throws(() => m.parseHealth(summary({ date: today, ...field }), today));
  for (const date of ['wrong', '__proto__', '2026-12-31', '2026-02-31'])
    assert.throws(() => m.parseHealth(summary({ date, steps: 8 }), today));
  const row = { date: today, steps: 20 };
  assert.throws(() => m.parseHealth(summary(row, row), today));
  assert.throws(() => m.parseHealth({ days: [row] }, today));
  assert.throws(() =>
    m.checkHealth(JSON.parse('{"2026-12-01":{"__proto__":{"source":"Manual","value":0}}}'))
  );
  assert.throws(() => m.parseHealth(summary({ date: today, cadence: 80 }), today));
});

// Run the actual launch dialog and prompt store. Stand in for native file I/O and CLIs.
async function launchFixture() {
  const vm = require('node:vm');
  const { readFileSync } = require('node:fs');
  const S = m.fresh(), p = S.projects[0];
  const drafts = { claude: 'My edited plan', codex: 'My edited tests' };
  const dialog = { open: true }, role = { value: '' };
  const calls = [];
  let start, saved;
  const noop = () => {};
  const ctx = vm.createContext({
    mac: true, S, agents: Object.keys(drafts),
    names: { claude: 'Claude', codex: 'Codex' },
    binaries: { claude: '/claude', codex: '/codex' },
    folders: { [p.id]: '/project' }, proj: () => p, running: () => false,
    sessionMap: new Map(), safePrompt: m.safePrompt,
    $: (id) => ({ '#sheet': dialog, '#initialWriter': role })[id],
    sheet(title, html, buttons) {
      start = buttons[1][1];
      return { isConnected: true };
    },
    hideSheet: () => { dialog.open = false; },
    ico: () => '', esc: String, cancel: ['Cancel'], fillPane: noop, nav: noop,
    chrome: noop, arrange: noop, toast: noop, save: noop,
    flushState: async () => { saved = clone(p.prompts); return true; },
  });
  for (const file of ['../ui/agents.js', '../ui/tools.js'])
    vm.runInContext(readFileSync(require.resolve(file), 'utf8'), ctx);
  ctx.spawnTerminal = async (_, k, writer, prompt) => {
    calls.push({ k, prompt, saved });
    // The bridge can accept a launch before the process exits with 127.
  };
  await ctx.launchDialog(p, ctx.agents, '', { editor: '', drafts });
  return { p, ctx, start, dialog, calls, drafts };
}

test('each approved assignment is already on disk when its process starts', async () => {
  const { p, start, calls, drafts } = await launchFixture();
  assert.equal(p.prompts.length, 0);
  await start();
  assert.equal(calls.length, 2);
  for (const { k, prompt, saved } of calls) {
    assert.equal(prompt, drafts[k]);
    assert.deepEqual(Object.fromEntries(saved.map((v) => [v.target, v.text])), drafts);
  }
  assert.equal(p.prompts.length, 2);
});

test('failed save, cancellation or a changed CLI during a save blocks both agents', async () => {
  const { p, ctx, start, dialog, calls } = await launchFixture();
  ctx.flushState = async () => false;
  await assert.rejects(start(), /No agents started/);
  ctx.flushState = async () => { dialog.open = false; return true; };
  await start();
  dialog.open = true;
  ctx.flushState = async () => { ctx.binaries.codex = '/other'; return true; };
  await assert.rejects(start(), /Launch details changed/);
  assert.equal(calls.length, 0);
  assert.equal(p.prompts.length, 2);
});

test('console commands ignore case while preserving the content of a task', () => {
  const vm = require('node:vm');
  const { readFileSync } = require('node:fs');
  const nodes = { pre: { parentElement: {} }, input: {}, form: {} };
  const ctx = vm.createContext({ $: (id) => nodes[id], planTask: m.planTask, planChanged() {} });
  vm.runInContext(readFileSync(require.resolve('../ui/tools.js'), 'utf8'), ctx);
  const p = m.fresh().projects[0];
  ctx.consolePane(p, {});
  const send = (value) => {
    nodes.input.value = value;
    nodes.form.onsubmit({ preventDefault() {} });
  };
  send('Add Review API');
  send('CLEAR');
  assert.equal(p.tasks[0].title, 'Review API');
  assert.equal(nodes.pre.textContent, '');
});

test('a bare hour means the next one on the clock, or waking hours on another day', () => {
  const at = (h) => new Date(2026, 11, 28, h, 0);
  const day = '2026-12-28';
  const pick = (q, h) => {
    const t = m.extractTask(q, day, at(h));
    return [t.due, t.time];
  };
  assert.deepEqual(pick('call Sam at 5', 13), [day, '17:00']);
  assert.deepEqual(pick('call Sam at 5', 18), ['2026-12-29', '17:00']);
  assert.deepEqual(pick('call at 9', 13), [day, '21:00']);
  assert.deepEqual(pick('call at 5', 1), [day, '17:00']);
  assert.deepEqual(pick('call at 7:30', 6), [day, '07:30']);
  assert.deepEqual(pick('call tomorrow at 5', 13), ['2026-12-29', '17:00']);
  assert.deepEqual(pick('call at 9 on Friday', 13), ['2027-01-01', '09:00']);
  assert.deepEqual(pick('lunch at 12', 9), [day, '12:00']);
  assert.deepEqual(pick('call at 05:00', 13), ['2026-12-29', '05:00']);
  assert.equal(m.extractTask('call at 5', day, at(13)).assumed, true);
  assert.equal(m.extractTask('call at 5 pm', day, at(13)).assumed, undefined);
});

test('everyday phrasing reaches the same commands', () => {
  const kinds = {
    agents: ['who needs me', 'Is anyone stuck?', 'what are my agents doing', 'is Codex done', 'did Claude finish in AINA?', 'check on codex'],
    task: ['can you remind me to call Sam tomorrow', 'please remind me to rest', 'remind me Friday at 3 pm to call Sam', "don't let me forget to stretch", 'add milk to my list'],
    brief: ['good morning', 'catch me up', 'brief me please'],
    evening: ['good evening', 'wrap up my day', 'how was my day?', "what's left today"],
    priorities: ["what's on my plate"],
    agenda: ['when is my next meeting', "what's on my calendar tomorrow"],
    timer: ['stop the timer', 'pause my timer', 'how much time is left'],
    clock: ['what time is it'],
    open: ['take me to Market Desk', 'switch to AINA'],
    handoff: ['have Codex to run the tests', 'could you ask Claude to fix it'],
    ask: ['What is Codex?', 'How do I install Codex?', 'Can you explain this?', 'I need to think', 'approve all changes'],
    help: ['what can you do'],
  };
  for (const [kind, list] of Object.entries(kinds)) for (const q of list) assert.equal(m.parseCommand(q).kind, kind, q);
  assert.deepEqual(m.parseCommand('what is Codex doing in Jarv?'), { kind: 'agents', body: '', scope: 'one', agent: 'codex', place: 'Jarv' });
  assert.equal(m.parseCommand('Remember to say please').body, 'to say please');
});

test('workspace names survive speech without guessing between two', () => {
  const names = ['Jarv', 'Sales Copilot', 'AINA'];
  assert.equal(m.matchWorkspace('Jarvis', names), 'Jarv');
  assert.equal(m.matchWorkspace('sales co-pilot', names), 'Sales Copilot');
  assert.equal(m.matchWorkspace('sales', [...names, 'Sales Site']), '');
  assert.equal(m.matchWorkspace('production', names), '');
  assert.deepEqual(m.addressed('run the tests in Jarv.', names), { name: 'Jarv', ask: 'run the tests' });
  assert.equal(m.addressed('fix the bug in production', names), null);
});

test('every example command works and near misses get suggestions', () => {
  for (const line of Object.values(m.commandGroups).flat()) assert.notEqual(m.parseCommand(line.replaceAll('’', "'")).kind, 'ask', line);
  assert.ok(m.suggestCommands('treasury numbers please')[0].includes('Treasury'));
  assert.ok(m.suggestCommands('I want a workout').some((v) => v.includes('workout')));
  assert.deepEqual(m.suggestCommands('explain quantum gravity'), []);
  assert.ok(m.suggestCommands('agents calendar focus task read market').length <= 3);
});

test('nearby days use words', () => {
  assert.equal(m.nearDay('2026-12-28', '2026-12-28'), 'Today');
  assert.equal(m.nearDay('2027-01-01', '2026-12-31'), 'Tomorrow');
  assert.equal(m.nearDay('2026-12-27', '2026-12-28'), 'Yesterday');
  assert.equal(m.nearDay('2027-01-05', '2026-12-28'), 'Jan 5');
});

test('only a whole plain answer confirms a spoken reminder', () => {
  for (const v of ['save', 'Yes.', 'yes please', 'Save it!', 'okay']) assert.equal(m.confirmWord(v), 'save', v);
  for (const v of ["don't save", 'Don’t save it', 'cancel that', 'no', 'never mind']) assert.equal(m.confirmWord(v), 'cancel', v);
  assert.equal(m.confirmWord('change it'), 'edit');
  for (const v of ['', 'save the whales', 'yes remind me at 6', 'not yet', 'who needs me']) assert.equal(m.confirmWord(v), '', v);
});

test('unclear dates ask, and a named part of the day decides a bare hour', () => {
  const at = (h, min = 0) => new Date(2026, 11, 28, h, min);
  const c = m.parseCommand('Remind me next Friday at 3 pm to pay rent', today);
  const next = m.extractTask(c.body, today, at(10));
  assert.equal(next.due, '');
  assert.equal(next.unclear, true);
  assert.match(next.title, /pay rent next Friday at 3 pm/);
  assert.deepEqual(m.extractTask('Call Sam in the morning at 7', today, at(15)), {
    title: 'Call Sam', due: '2026-12-29', time: '07:00',
  });
  assert.deepEqual(m.extractTask('Call Sam tonight at 9', today, at(15)), {
    title: 'Call Sam', due: today, time: '21:00',
  });
  assert.equal(m.extractTask('Call Sam today at 9', today, at(22)).unclear, true);
  assert.equal(m.extractTask('Call Sam today at 9', today, at(15)).unclear, undefined);
  assert.equal(m.parseCommand('Pull up AINA', today).soft, true);
  assert.equal(m.parseCommand('Pull up everything we said about the launch last Tuesday', today).kind, 'ask');
});

test('questions about free time name a day, and a time or part of the day', () => {
  const q = (text) => m.parseCommand(text, '2099-06-01');
  assert.deepEqual(q('Am I free tomorrow at 3 pm?'), { kind: 'agenda', body: '', free: true, day: '2099-06-02', time: '15:00', part: '' });
  assert.equal(q('am I free at 3 pm tomorrow').time, '15:00');
  assert.equal(q('am I busy tomorrow afternoon').part, 'afternoon');
  assert.equal(q('am I free tonight').part, 'evening');
  assert.equal(q('do I have anything on Friday').free, true);
  assert.equal(q('am I free today').day, '2099-06-01');
  assert.equal(q('am I free to quit my job').kind, 'ask');
});

test('agents start, open and stop by name, and questions still reach the assistant', () => {
  const q = (t) => m.parseCommand(t, today);
  assert.deepEqual(q('Start Codex in Jarv'), { kind: 'agent', body: '', verb: 'start', agent: 'codex', place: 'Jarv' });
  assert.equal(q('launch Claude Code').agent, 'claude');
  assert.equal(q('start my agents').agent, 'both');
  assert.equal(q('open Claude in AINA').verb, 'open');
  assert.equal(q('stop Codex in Sales Copilot').place, 'Sales Copilot');
  assert.equal(q('open codex').kind, 'open');
  assert.notEqual(q('stop all agents').kind, 'agent');
  assert.equal(q('start a 25 minute focus timer').kind, 'focus');
});
test('agents left running survive a reload, and nothing else does', () => {
  const state = m.fresh();
  state.projects[0].ran = ['codex', 'shell', 'rm'];
  assert.deepEqual(m.readState(clone(state)).projects[0].ran, ['codex']);
  state.projects[0].ran = 'codex';
  assert.equal('ran' in m.readState(clone(state)).projects[0], false);
});

test('a day, a part of it and a bare hour agree', () => {
  const at = new Date(2026, 11, 28, 7, 0),
    q = (t) => m.extractTask(t, today, at);
  const want = { title: 'dinner', due: '2026-12-29', time: '20:00' };
  for (const t of ['dinner tomorrow evening at 8', 'dinner tomorrow in the evening at 8', 'dinner tomorrow evening at 8 pm'])
    assert.deepEqual(q(t), want, t);
  assert.deepEqual(q('call Sam Friday in the morning at 9'), { title: 'call Sam', due: '2027-01-01', time: '09:00' });
  assert.deepEqual(q('rest tonight at 12'), { title: 'rest', due: '2026-12-29', time: '00:00' });
  const free = m.parseCommand('Am I free tomorrow evening at 8?', '2099-06-01');
  assert.equal(free.day + ' ' + free.time, '2099-06-02 20:00');
});

test('spoken health totals and post ideas parse, and odd values do not', () => {
  const q = (t) => m.parseCommand(t, today);
  assert.deepEqual(q('I slept 7 and a half hours').values, { sleep: 7.5 });
  assert.deepEqual(q('I slept 7 hours and 20 minutes').values, { sleep: 7.33 });
  assert.deepEqual(q('log 8,000 steps').values, { steps: 8000 });
  assert.deepEqual(q('log a 45 minute workout yesterday'), { kind: 'log', body: '', values: { minutes: 45 }, ago: 1 });
  assert.deepEqual(q('I ran 5 miles').values, { distance: 8.05 });
  assert.notEqual(q('log 3 hours').kind, 'log');
  assert.notEqual(q('I slept 90 hours').kind, 'log');
  assert.deepEqual(q('Reel idea: sunrise over Koh Tao.'), { kind: 'idea', body: 'sunrise over Koh Tao', format: 'reel' });
  assert.equal(q('photo idea gym mirror').format, 'photo');
});

test('relative days with a part of the day stay honest', () => {
  const at = new Date(2026, 11, 28, 15, 0),
    q = (t) => m.extractTask(t, today, at);
  assert.equal(q('dinner next Friday evening at 8').unclear, true);
  assert.equal(q('call Sam tomorrow evening').title, 'call Sam tomorrow evening');
  assert.deepEqual(q('rest Friday in the evening at 8'), { title: 'rest', due: '2027-01-01', time: '20:00' });
  assert.equal(m.parseCommand('start Codex in Jarv please', today).place, 'Jarv');
});

test('half minutes become whole ones, so a reminder keeps its time', () => {
  const c = m.parseCommand('remind me to check the oven in two and a half minutes', today),
    t = m.extractTask(c.body, today, new Date(2026, 11, 28, 10, 0));
  assert.deepEqual([t.title, t.due, t.time], ['check the oven', today, '10:03']);
  assert.equal(m.parseCommand('find 45 and a half minutes for gym', today).minutes, 46);
  assert.equal(m.parseCommand('set a timer for two and a half minutes', today).body, '3');
});
test('follow-ups reuse the last question and never guess', () => {
  const day = '2099-06-01',
    f = (t, last) => m.followUp(t, last, ['Jarv', 'AINA'], day),
    free = m.parseCommand('am I free tomorrow at 3 pm', day);
  assert.deepEqual(f('and Friday?', free), { ...free, day: '2099-06-05' });
  assert.equal(f('what about 5 pm?', free).time, '17:00');
  assert.equal(f('and tmrw?', { ...free, day: '2099-06-05' }).day, '2099-06-02');
  assert.equal(f('and tmr?', m.parseCommand("what's on my calendar today", day)).day, '2099-06-02');
  assert.equal(f('and tonite?', { ...free, day: '2099-06-05' }).day, day);
  assert.equal(f('and at 5 pm?', free).time, '17:00');
  assert.equal(f('and at 5 pm?', free).day, '2099-06-02');
  assert.equal(f('and tomorrow evening?', free).part, 'evening');
  const plan = m.parseCommand("what's on my calendar tomorrow", day);
  assert.equal(f('and Friday?', plan).day, '2099-06-05');
  const agent = m.parseCommand('what is Codex doing in Jarv', day);
  assert.equal(f('and Claude?', agent).agent, 'claude');
  assert.equal(f('what about AINA?', agent).place, 'AINA');
  assert.equal(f('and the weather?', agent), null);
  assert.equal(f('and Friday?', null), null);
});

test('follow-ups and captures keep the day, the workspace and the intent', () => {
  const day = '2099-06-01',
    free = m.parseCommand('am I free tomorrow at 3 pm', day);
  const next = m.followUp('and at 10?', free, [], day);
  assert.equal(next.day + ' ' + next.time, '2099-06-02 10:00');
  assert.equal(m.followUp('what about this evening?', free, [], day).day, day);
  assert.equal(m.followUp('and Claude?', m.parseCommand('what is Codex doing in Jarv', day), ['Jarv'], day).place, 'Jarv');
  assert.equal(m.parseCommand('add reel idea sunset to my to-do list', day).kind, 'task');
  assert.equal(m.parseCommand('I ran 3 miles last night', day).ago, 1);
  assert.equal(m.parseCommand('I slept 7 hours last night', day).ago, 0);
});

test('focus minutes survive a reload and bad values are dropped', () => {
  const state = m.fresh();
  state.plan.focus = { [today]: 75, 'not a day': 5, '2026-12-27': -3, '2026-12-26': 5000 };
  assert.deepEqual(m.readState(clone(state)).plan.focus, { [today]: 75 });
  assert.equal(m.spanText(45), '45 min');
  assert.equal(m.spanText(125), '2h 5m');
  assert.equal(m.parseCommand('how long did I focus this week?', today).body, 'week');
  assert.equal(m.parseCommand('how much have I studied today', today).kind, 'focused');
});

test('a study plan spreads whole half hours over the weeks before an exam', () => {
  const topics = m.studyTopics('Ethics: 3\n\n Economics : 2\nFixed income\n');
  assert.deepEqual(topics, [{ name: 'Ethics', weight: 3 }, { name: 'Economics', weight: 2 }, { name: 'Fixed income', weight: 1 }]);
  // Saturday Jan 2 to an exam on Wednesday Feb 24.
  const p = m.studyPlan({ today: '2027-01-02', exam: '2027-02-24', hours: 10, review: 2, topics });
  assert.equal(p.weeks, 9);
  assert.equal(p.review, 2);
  assert.ok(p.rows.every((r) => r.due >= '2027-01-02' && r.due < '2027-02-24' && Number.isInteger(r.hours * 2) && r.hours > 0));
  assert.equal(p.rows.at(-1).due, '2027-02-23');
  const sum = (name) => p.rows.filter((r) => r.topic === name).reduce((n, r) => n + r.hours, 0);
  const learn = sum('Ethics') + sum('Economics') + sum('Fixed income');
  assert.equal(learn + sum('Review and practice questions'), p.hours);
  assert.ok(Math.abs(sum('Ethics') - learn / 2) <= 0.5);
  assert.deepEqual(p.missing, []);
  // Each topic finishes before the next one starts.
  assert.deepEqual([...new Set(p.rows.filter((r) => !r.review).map((r) => r.topic))], ['Ethics', 'Economics', 'Fixed income']);
  // Tomorrow is the exam: one day, no review week taken from it.
  const short = m.studyPlan({ today: '2027-01-02', exam: '2027-01-03', hours: 7, review: 3 });
  assert.deepEqual([short.weeks, short.review, short.hours], [1, 0, 1]);
  const tight = m.studyPlan({ today: '2027-01-02', exam: '2027-01-03', hours: 3.5, topics });
  assert.equal(tight.hours, 0.5);
  assert.equal(tight.missing.length, 2);
  // The furthest date the dialog allows keeps its whole last week.
  const far = m.studyPlan({ today: '2027-01-02', exam: '2028-12-30', hours: 10 });
  assert.equal(far.rows.at(-1).due, '2028-12-29');
});
test('a study plan can be asked for by name', () => {
  assert.deepEqual(m.parseCommand('Make me a study plan for the CFA Level I exam.'), { kind: 'study', body: 'CFA Level I' });
  assert.deepEqual(m.parseCommand('study plan for CFA'), { kind: 'study', body: 'CFA' });
  assert.deepEqual(m.parseCommand('make a CFA Level I study plan please'), { kind: 'study', body: 'CFA Level I' });
  assert.deepEqual(m.parseCommand('new study plan'), { kind: 'study', body: '' });
  assert.equal(m.parseCommand('plan a study tomorrow').kind, 'block');
  assert.deepEqual(m.parseCommand('make me a new study plan'), { kind: 'study', body: '' });
  assert.equal(m.parseCommand('create a task to finish my study plan').kind, 'task');
  assert.equal(m.parseCommand('create a goal: stick to my study plan').kind, 'goal');
  assert.equal(m.parseCommand('make a note about the study plan').kind, 'ask');
});
test('Command-K finds things by their start, initials and other names', () => {
  const row = (id, text, also = '', group = '') => ({ id, text, also, group });
  const rows = [
    row('next', 'Next agent to check', 'attention waiting'),
    row('new', 'New task', 'add todo reminder'),
    row('start', 'Start Claude Code', 'run launch'),
    row('win', 'Claude Code'),
    row('live', 'Claude Code · AINA', 'agent session', 'To check'),
    row('backup', 'Data and backup', 'export restore back up'),
    row('set', 'Settings', 'theme dark night'),
  ];
  const find = (q, recent) => m.paletteSearch(rows, q, recent).map((r) => r.id);
  assert.deepEqual(find('claude'), ['live', 'win', 'start']);
  assert.equal(find('nt')[0], 'new');
  assert.equal(find('dark')[0], 'set');
  assert.equal(find('back up')[0], 'backup');
  assert.equal(find('start cl')[0], 'start');
  assert.deepEqual(find('zzz'), []);
  // A recent pick wins a tie, never a better match.
  assert.equal(find('cod', ['start'])[0], 'live');
  assert.equal(find('ne', ['new'])[0], 'new');
});

test('quick add takes a date only when it is plain, and never loses a word otherwise', () => {
  const day = m.shiftDay(m.dayKey(), 1);
  const t = (s) => { const { title, due, time } = m.quickTask(s); return [title, due, time]; };
  assert.deepEqual(t('Ship the build tomorrow at 3 pm'), ['Ship the build', day, '15:00']);
  assert.deepEqual(t('Pay rent tomorrow'), ['Pay rent', day, '']);
  assert.deepEqual(t('Check in tomorrow'), ['Check in', day, '']);
  assert.deepEqual(t('Turn it in tomorrow at 9 am'), ['Turn it in', day, '09:00']);
  for (const s of [
    'Submit the day after tomorrow',
    'Ship Friday or Monday',
    'Rename variable to today',
    'Set retry limit at 5',
    'Fix tests failing since Friday',
    'Standup every Monday',
    'Plan for Black Friday',
    'This may fail',
    'Bump to 1.10',
    'Why does it crash?',
    'Is it due tomorrow?',
    'Call Sam any day except Friday',
    'Remove everything but today',
    'Review what broke on Monday',
    'Fix the token that expires in 2 hours',
    'Report for week ending Friday',
  ])
    assert.deepEqual(t(s), [s, '', ''], s);
});

test('review findings: small details that used to go wrong', () => {
  const { Floor, Creator } = m;
  assert.equal(m.confirmWord('save 6'), '');
  assert.equal(m.confirmWord('save it'), 'save');
  const today = '2027-01-02';
  assert.equal(m.parseCommand('am i free tomorrow at 25', today).day, '2027-01-03');
  assert.equal(m.parseCommand('am i free tomorrow at 25', today).time, '');
  const last = m.parseCommand('am i free today at 3 pm', today);
  assert.equal(m.followUp('and at midnight?', last, [], today).day, '2027-01-03');
  assert.equal(m.followUp('and at 5 pm?', last, [], today).day, today);
  assert.deepEqual(Creator.captionLimits('ig', '#a #b #c #d #e https://example.com/?q=#section'), []);
  assert.equal(Creator.captionLimits('ig', '#a #b #c #d #e #f').length, 1);
  const now = 1_800_000_000_000,
    row = { key: 'p:codex', id: '1', k: 'codex', live: true, started: now - 9e5 };
  // Asked a moment ago and nothing printed yet: the wait counts from the question, not the start.
  assert.equal(Floor.attend({}, [{ ...row, last: 0, asked: now - 5000 }], { now }).raised.length, 0);
  assert.equal(Floor.attend({}, [{ ...row, last: 0, asked: now - 9e4 }], { now }).raised[0].reason, 'silent');
  // An unsent paste stays the reason while the output before it goes quiet.
  const before = { 'p:codex': { id: '1', turn: 0, flag: { reason: 'unsent', turn: now - 40000, at: now - 9000, key: 'p:codex' }, noted: now - 40000 } };
  const r = Floor.attend(before, [{ ...row, asked: now - 2e5, burst: now - 1e5, last: now - 41000, touched: 0, pasted: now - 40000 }], { now });
  assert.equal(r.next['p:codex'].flag.reason, 'unsent');
});
test('a skipped quiet agent makes room for the next one', () => {
  const { agentFacts } = require('../ui/brief.js');
  const flags = [{ key: 'a', turn: 1, reason: 'quiet' }, { key: 'b', turn: 2, reason: 'quiet' }];
  assert.deepEqual(agentFacts(flags).map((f) => f.key), ['a']);
  assert.ok(agentFacts(flags, new Set(['agenta:1'])).some((f) => f.key === 'b'));
});

test('how a person really talks reaches the right command with the right details', () => {
  const day = '2027-01-04',
    now = new Date(2027, 0, 4, 10, 0),
    low = (v) => (typeof v === 'string' ? v.toLowerCase() : v);
  const said = [
    ['yo what now', 'brief'],
    ['hey whats next', 'brief'],
    ['ok so what should i do right now', 'priorities'],
    ['uh what do i do next', 'priorities'],
    ['whats the move today', 'priorities'],
    ['whats my day look like', 'brief'],
    ['can you run me through my day', 'brief'],
    ['hows my week looking', 'agenda', { day: '' }],
    ['what does tomorrow look like', 'agenda', { day: '2027-01-05' }],
    ['whats my friday look like', 'agenda', { day: '2027-01-08' }],
    ['yo whats on my calendar tomorrow please', 'agenda', { day: '2027-01-05' }],
    ['what do i have tomorrow', 'agenda', { day: '2027-01-05' }],
    ['show me my calendar for friday', 'agenda', { day: '2027-01-08' }],
    ['whens my next meeting', 'agenda', { next: true }],
    ['how long until my next meeting', 'agenda', { next: true }],
    ['am i free tomorrow at like three', 'agenda', { free: true, day: '2027-01-05', time: '15:00' }],
    ['hey am i free at five pm on friday', 'agenda', { free: true, day: '2027-01-08', time: '17:00' }],
    ['when am i free tomorrow', 'agenda', { free: true, day: '2027-01-05' }],
    ['do i have anything going on tonight', 'agenda', { free: true, day: '2027-01-04', part: 'evening' }],
    ['got anything on friday', 'agenda', { free: true, day: '2027-01-08' }],
    ['find me an hour to study tomorrow', 'block', { body: 'study', minutes: 60, day: '2027-01-05' }],
    ['when can i work out tomorrow', 'block', { body: 'workout', day: '2027-01-05' }],
    ['block off two hours for studying on friday', 'block', { body: 'study', minutes: 120, day: '2027-01-08' }],
    ['can you find time for the gym tomorrow', 'block', { body: 'workout', minutes: 25, day: '2027-01-05' }],
    ['add buy creatine to my todo list', 'task', { task: { title: 'buy creatine', due: '', time: '' } }],
    ['yo add a task to email the professor tomorrow', 'task', { task: { title: 'email the professor', due: '2027-01-05', time: '' } }],
    ['put laundry on my list', 'task', { task: { title: 'laundry', due: '', time: '' } }],
    ['throw call the bank on my to do list for friday', 'task', { task: { title: 'call the bank', due: '2027-01-08', time: '' } }],
    ['new task finish ethics reading by friday', 'task', { task: { title: 'finish ethics reading', due: '2027-01-08', time: '' } }],
    ['add to my list renew passport', 'task', { task: { title: 'renew passport', due: '', time: '' } }],
    ['im done with the ethics reading', 'complete', { body: 'the ethics reading', soft: true }],
    ['mark ethics reading as done', 'complete', { body: 'ethics reading' }],
    ['i finished the quant problem set', 'complete', { body: 'the quant problem set', soft: true }],
    ['cross off call the bank please', 'complete', { body: 'call the bank' }],
    ['move ethics reading to tomorrow', 'move', { body: 'ethics reading', day: '2027-01-05' }],
    ['push the bank call to friday at 3 pm', 'move', { body: 'the bank call', day: '2027-01-08', time: '15:00' }],
    ['can you move gym to six pm', 'move', { body: 'gym', time: '18:00' }],
    ['remind me to call mom at like 6', 'task', { task: { title: 'call mom', due: '2027-01-04', time: '18:00' } }],
    ['yo remind me to take creatine at six thirty pm', 'task', { task: { title: 'take creatine', due: '2027-01-04', time: '18:30' } }],
    ['remind me to call mom tomorrow please', 'task', { task: { title: 'call mom', due: '2027-01-05', time: '' } }],
    ['remind me in like twenty minutes to check the oven', 'task', { task: { title: 'check the oven', due: '2027-01-04', time: '10:20' } }],
    ['remind me tonight to pack my gym bag', 'task', { task: { title: 'pack my gym bag tonight', due: '2027-01-04', time: '' } }],
    ['remind me to do laundry tonight', 'task', { task: { title: 'do laundry tonight', due: '2027-01-04', time: '' } }],
    ['remind me call the bank at noon', 'task', { task: { title: 'call the bank', due: '2027-01-04', time: '12:00' } }],
    ['hey can you remind me to register for the exam tomorrow morning', 'task', { task: { title: 'register for the exam in the morning', due: '2027-01-05', time: '' } }],
    ['remind me about the study group on friday at five', 'task', { task: { title: 'the study group', due: '2027-01-08', time: '17:00' } }],
    ['set a reminder for 7 pm to post the reel', 'task', { task: { title: 'post the reel', due: '2027-01-04', time: '19:00' } }],
    ['remind me to stretch in half an hour', 'task', { task: { title: 'stretch', due: '2027-01-04', time: '10:30' } }],
    ['remind me to call mom around 6ish tonight', 'task', { task: { title: 'call mom', due: '2027-01-04', time: '18:00' } }],
    ['remind me to text andres tmrw 6pm', 'task', { task: { title: 'text andres', due: '2027-01-05', time: '18:00' } }],
    ['remind me to leave at quarter to six', 'task', { task: { title: 'leave', due: '2027-01-04', time: '17:45' } }],
    ['set a timer for twenty five minutes', 'focus', { body: '25' }],
    ['lock in for 45 minutes', 'focus', { body: '45' }],
    ['start a focus session for an hour', 'focus', { body: '60' }],
    ['lets focus for fifty minutes', 'focus', { body: '50' }],
    ['give me a 30 minute timer', 'focus', { body: '30' }],
    ['start a pomodoro', 'focus', { body: '25' }],
    ['start studying for an hour and a half', 'focus', { body: '90' }],
    ['hey pause the timer real quick', 'timer', { body: 'pause' }],
    ['how much time do i have left', 'timer', { body: 'left' }],
    ['cancel the timer', 'timer', { body: 'pause' }],
    ['how long have i been studying today', 'focused', { body: 'day' }],
    ['how many hours did i study this week', 'focused', { body: 'week' }],
    ['whats my study time this week', 'focused', { body: 'week' }],
    ['i did my reading habit', 'complete', { body: 'reading' }],
    ['what habits do i have left today', 'evening'],
    ['did i do all my habits today', 'evening'],
    ['new habit stretch for ten minutes', 'habit', { body: 'stretch for ten minutes' }],
    ['journal entry today was actually really good', 'journal', { body: 'today was actually really good' }],
    ['add to my journal that i like hit a squat pr', 'journal', { body: 'i like hit a squat pr' }],
    ['dear diary im tired', 'journal', { body: 'im tired' }],
    ['open up my journal', 'open', { body: 'journal' }],
    ['yo remember that my locker code card is in the blue bag', 'remember', { body: 'my locker code card is in the blue bag' }],
    ['keep in mind that i study best at night', 'remember', { body: 'i study best at night' }],
    ['what did i tell you about my locker', 'recall', { body: 'my locker' }],
    ['do you remember my locker', 'recall', { body: 'my locker' }],
    ['hows codex doing in jarv', 'agents', { scope: 'one', agent: 'codex', place: 'jarv' }],
    ['whats going on in daybook', 'agents', { scope: 'all', place: 'daybook', soft: true }],
    ['yo are the agents done yet', 'agents', { scope: 'all' }],
    ['hows everybody doing', 'agents', { scope: 'all' }],
    ['which agent should i check next', 'agents', { scope: 'needs' }],
    ['whos waiting on me', 'agents', { scope: 'needs' }],
    ['does anybody need me right now', 'agents', { scope: 'needs' }],
    ['tell codex in jarv to run the tests please', 'handoff', { target: 'codex' }],
    ['have claude fix the login bug in daybook', 'handoff', { target: 'claude', body: 'fix the login bug in daybook' }],
    ['fire up codex in sales copilot', 'agent', { verb: 'start', agent: 'codex', place: 'sales copilot' }],
    ['spin up claude in aina real quick', 'agent', { verb: 'start', agent: 'claude', place: 'aina' }],
    ['kill codex in jarv', 'agent', { verb: 'stop', agent: 'codex', place: 'jarv' }],
    ['open up daybook', 'open', { body: 'daybook' }],
    ['can you open market desk please', 'open', { body: 'market desk' }],
    ['jump to aina', 'open', { body: 'aina', soft: true }],
    ['show me the agent floor', 'open', { body: 'agent floor' }],
    ['lemme see my pull requests', 'open', { body: 'pull requests' }],
    ['open sales copilot for me', 'open', { body: 'sales copilot' }],
    ['howd i sleep last night', 'fitness'],
    ['how many steps have i gotten today', 'fitness'],
    ['did i work out today', 'fitness'],
    ['i slept like seven hours', 'log', { values: { sleep: 7 } }],
    ['i slept seven and a half hours last night', 'log', { values: { sleep: 7.5 } }],
    ['i lifted for an hour', 'log', { values: { minutes: 60 } }],
    ['i hit 10k steps today', 'log', { values: { steps: 10000 } }],
    ['just finished a forty five minute workout', 'log', { values: { minutes: 45 } }],
    ['hows the market doing today', 'market', { body: '' }],
    ['gimme the market brief', 'market', { body: '' }],
    ['what happened in the markets today', 'market', { body: '' }],
    ['whats nvidia at', 'market', { body: 'NVDA' }],
    ['hows bitcoin doing', 'market', { body: 'BITCOIN' }],
    ['how did the nasdaq do today', 'market', { body: 'QQQ' }],
    ['whats tesla trading at right now', 'market', { body: 'TSLA' }],
    ['whats the ten year at', 'market', { body: 'US10Y' }],
    ['quote nvda please', 'market', { body: 'nvda' }],
    ['compare nvidia to the s&p', 'market', { body: 'NVDA', compare: true }],
    ['nvda vs amd', 'market', { body: 'NVDA', compare: true, against: 'AMD' }],
    ['did nvidia beat spy today', 'market', { body: 'NVDA', compare: true }],
    ['i have an idea for a reel about studying at 5 am', 'idea', { format: 'reel', body: 'studying at 5 am' }],
    ['yo save this reel idea gym fits that fit a cfa budget', 'idea', { format: 'reel', body: 'gym fits that fit a cfa budget' }],
    ['tiktok idea day in the life of a cfa candidate', 'idea', { format: 'reel' }],
    ['what am i posting this week', 'posts', { range: 'week' }],
    ['whens my next post', 'posts', { range: 'next' }],
    ['show me my posting plan', 'posts', { range: 'week' }],
    ['do i have any posts going out tomorrow', 'posts', { range: 'tomorrow' }],
    ['open settings', 'open', { body: 'settings' }],
    ['change your voice', 'open', { body: 'voice settings' }],
    ['turn on dark mode', 'open', { body: 'settings' }],
    ['what can i say', 'help'],
    ['yo what can you do', 'help'],
    ['what commands do you have', 'help'],
    ['alright whats on the agenda for today', 'agenda', { day: '2027-01-04' }],
    ['yo what am i doing tomorrow', 'agenda', { day: '2027-01-05' }],
    ['whats left for today', 'evening'],
    ['check my prs please', 'open', { body: 'pull requests' }],
    ['good morning jarvis', 'brief'],
    ['whats my schedule this week', 'agenda', { day: '' }],
    ['am i free friday night', 'agenda', { free: true, day: '2027-01-08', part: 'evening' }],
  ];
  for (const [text, kind, { task, ...details } = {}] of said) {
    const c = m.parseCommand(text, day);
    assert.equal(c.kind, kind, text);
    for (const [key, value] of Object.entries(details))
      if (typeof value === 'object') assert.deepEqual(c[key], value, text);
      else assert.equal(low(c[key] ?? ''), low(value), text + ' · ' + key);
    if (!task) continue;
    const read = m.extractTask(c.body, day, now);
    assert.deepEqual({ title: read.title, due: read.due, time: read.time }, task, text);
  }
});

test('questions and talk that only sound like a command stay questions', () => {
  const talk = [
    'how do i stop procrastinating',
    'what is a focus group',
    'how do i start a podcast',
    'whats the best time to post on tiktok',
    'can you explain duration',
    'i want to run a marathon',
    'why is the market down',
    'what should i eat before the gym',
    'show me how to hedge a bond',
    'how is mom doing',
    'compare apples to oranges',
    'compare claude and codex',
    'remind me what i said about bonds',
    'what is a timer in javascript',
    'how do habits form',
    'whats the difference between a goal and a habit',
    'i need to think',
    'stop all agents',
    'delete all my tasks',
    'forget that i like coffee',
    'post this to instagram',
    'give me a reel idea',
    'how do i move to new york',
    'what does open interest mean',
    'did codex write this code',
    'should i start codex or claude',
    'how many hours should i study for level one',
    'whats going on with the fed',
    'play some music',
    'send andres a text',
    'im done with this',
    'i finished early',
    'move the button to the left',
    'so like what is a market maker',
    'how much is a cfa exam',
    'is it bad to sleep six hours',
    'what can you tell me about yields',
    'how does claude work',
    'go to sleep',
    'what would you do next if you were me',
    'dont remind me',
    'how do i journal better',
    'what is a good study plan',
    'lets see how it goes',
    'how long is the cfa exam',
    'remind me tomorrow',
    'close the deal',
    'mark my calendar',
    'cancel my meeting',
    'stop the session',
    'i want to start a business',
    'add milk to the list of things bob likes',
    'get codex started in jarv',
    'show me a reel idea',
    'go to bed',
  ];
  for (const text of talk) {
    const c = m.parseCommand(text, '2027-01-04');
    // A soft command acts only when a task or place has that exact name. Otherwise it is a question.
    assert.ok(c.kind === 'ask' || (c.kind === 'complete' && c.soft), text + ' · ' + c.kind);
  }
  const title = (text) => m.extractTask(m.parseCommand(text, '2027-01-04').body, '2027-01-04').title;
  assert.equal(title('remind me to call Sam between 5 and 6 pm'), 'call Sam between 5 and 6 pm');
  assert.equal(title('remind me to eat before 6 pm'), 'eat before 6 pm');
  assert.equal(title('remind me to read chapter five'), 'read chapter five');
  assert.equal(m.parseCommand('journal that guy was funny').body, 'that guy was funny');
  assert.equal(m.parseCommand('so like what is a market maker').body, 'what is a market maker');
  assert.equal(m.parseCommand('uh remember that I like uh tea, please').body, 'I like uh tea, please');
  assert.equal(m.extractTask(m.parseCommand('remind me to say please', '2027-01-04').body).title, 'say please');
});

test('a focus session does not count time the Mac was asleep', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/tools.js'), 'utf8');
  const code = src.slice(src.indexOf('let wallAt'), src.indexOf('function tick()'));
  let wall = 1e12, awake = 5000;
  const run = new Function('Date', 'performance', 'let timerEnd = 1e12 + 1500000;' + code + 'return () => (skipSleep(), timerEnd);')({ now: () => wall }, { now: () => awake });
  assert.equal(run(), 1e12 + 1500000);
  wall += 600000, awake += 600000; // a hidden window with no ticks for ten minutes
  assert.equal(run(), 1e12 + 1500000);
  wall += 3600000, awake += 1000; // an hour asleep
  assert.equal(run(), 1e12 + 1500000 + 3599000);
});

test('casual wording leaves questions alone and keeps half titles out', () => {
  for (const q of ['have codex changes been merged', 'have claude and codex finished', 'get codex usage', 'have codex tokens run out'])
    assert.equal(m.parseCommand(q, today).kind, 'ask', q);
  assert.equal(m.parseCommand('get codex to run the tests', today).kind, 'handoff');
  for (const q of ['check if the tests are done', 'check that codex is finished']) assert.equal(m.parseCommand(q, today).kind, 'ask', q);
  assert.equal(m.parseCommand('what do you know about duration', today).soft, true);
  assert.equal(m.parseCommand('see you later', today).soft, true);
  for (const [said, title] of [
    ['remind me to cancel the 5pm', 'cancel the 5pm'],
    ['remind me to buy a ticket for friday night', 'buy a ticket for friday night'],
    ['add task read about Black Friday night', 'read about Black Friday night'],
    ['remind me to text Sam thanks', 'text Sam thanks'],
  ])
    assert.equal(m.extractTask(m.parseCommand(said, today).body, today).title, title);
});

test('time asleep is never added to a session that starts after waking', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/tools.js'), 'utf8');
  for (const name of ['initTimer', 'toggleTimer']) {
    const body = src.slice(src.indexOf('function ' + name));
    assert.ok(body.indexOf('skipSleep()') < body.indexOf('timerEnd'), name);
  }
});

test('the missing agent message only claims what is true', async () => {
  const { p, ctx } = await launchFixture();
  let html = '', buttons = [];
  Object.assign(ctx, {
    api: async () => ({ claude: '/claude' }), on: () => {}, namedCLIs: ['claude', 'codex'], session: () => null, done: ['Done'],
    sheet: (_, h, b) => ((html = h), (buttons = b), {}),
  });
  ctx.binaries = { claude: '/claude' };
  await ctx.launchDialog(p, ctx.agents, '');
  assert.match(html, /Codex isn’t set up on this Mac, so nothing started\. Open/);
  await ctx.launchDialog(p, ctx.agents, 'Fix the build');
  assert.match(html, /nothing started\. Your draft is kept\./);
  await buttons[0][1]();
  assert.match(html, /Your draft is kept\./);
  // Claude is running, though its command has since gone. Only Codex is missing.
  ctx.running = (_, k) => k === 'claude';
  ctx.binaries = {};
  ctx.api = async () => ({});
  await ctx.launchDialog(p, ctx.agents, '');
  assert.match(html, /warn">Codex isn’t set up/);
});

test('a habit shows the streak of the week on screen', () => {
  const vm = require('node:vm');
  const src = require('node:fs').readFileSync(require.resolve('../ui/planner.js'), 'utf8');
  const body = src.slice(src.indexOf('function habitGrid'), src.indexOf('function goalList'));
  const shown = (days, week) => {
    const titles = [];
    const ctx = vm.createContext({
      dayKey: () => '2027-01-20', streak: m.streak, displayDay: String, esc: String, ico: () => '', habitMenu() {}, toggleHabit() {},
      make: (_, a = {}, html = '') => (a.class === 'trunc' && titles.push(html), { append() {} }),
    });
    vm.runInContext(body, ctx);
    ctx.habitGrid({ append() {} }, { habits: [{ id: 'h', title: 'Read', days }] }, week);
    return titles[0];
  };
  const now = m.weekDays('2027-01-20'), past = m.weekDays('2027-01-06');
  assert.match(shown(['2027-01-18', '2027-01-19'], now), /2-day streak/);
  assert.equal(shown(['2027-01-18', '2027-01-19'], past), 'Read');
  assert.match(shown(past.slice(4), past), /3-day streak/);
  assert.equal(shown(past.slice(0, 6), past), 'Read');
});
