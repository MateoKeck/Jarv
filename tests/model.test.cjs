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
