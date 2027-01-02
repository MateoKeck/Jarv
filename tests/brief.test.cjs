'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.crypto ??= require('node:crypto').webcrypto;
const {
  dayKey,
  checkTask,
  checkPlan,
  planTask,
  parseCommand,
  targetProgress,
  readState,
  fresh,
} = require('../ui/model.js');
const { rankFacts } = require('../ui/brief.js');
const { validRepo, readPulls, pullGoal } = require('../ui/pulls.js');
const { findTimes, timeUse } = require('../ui/slots.js');

test('existing desktops restore with health off and duration optional', () => {
  const old = fresh();
  delete old.briefHealth;
  old.plan.tasks.push(planTask('Meet', '2026-12-29', '10:00'));
  let stored = readState(old);
  assert.equal(stored.briefHealth, false);
  assert.deepEqual(checkTask(old.plan.tasks[0]), old.plan.tasks[0]);
  stored.plan.tasks[0].minutes = 90;
  assert.equal(readState(stored).plan.tasks[0].minutes, 90);
  for (const minutes of [0, -1, 481, '15', null, 1.3])
    assert.throws(() => checkTask({ ...old.plan.tasks[0], minutes }));
  assert.throws(() => checkTask({ ...planTask('Any time'), minutes: 45 }));
  assert.equal(parseCommand('What should I work on next?').kind, 'priorities');
  assert.deepEqual(parseCommand('Find time for a 30 minute workout.'), {
    kind: 'block',
    body: 'workout',
    minutes: 30,
  });
  assert.equal(parseCommand('Check my PRs').body, 'pull requests');
});
test('restoring a planner repairs collisions with workspace reminders the same way on every read', () => {
  const data = fresh();
  const moved = planTask('Workspace copy', '2027-01-02', '10:00');
  data.projects[0].tasks.push(moved);
  const goal = { id: 'x' + '1'.padStart(24, '0'), title: 'Publish', done: false };
  data.plan.goals.push(goal);
  data.plan.tasks.push({ ...moved, title: 'Personal copy', time: '11:00', goal: goal.id });
  const restored = checkPlan(data.plan, data.projects);
  assert.equal(data.plan.tasks[0].id, moved.id);
  assert.notEqual(restored.tasks[0].id, moved.id);
  assert.notEqual(restored.tasks[0].id, goal.id);
  assert.equal(restored.tasks[0].goal, goal.id);
  assert.deepEqual(readState(data).plan, restored);
  assert.deepEqual(readState(readState(data)).plan, restored);
});
test('search handles overlaps, a DST boundary, an all-day event and timed reminders', () => {
  const t = (s) => Date.parse('2026-03-' + s);
  const events = [
    { start: t('08T00:00'), end: t('09T00:00'), allDay: true },
    { start: t('09T08:05'), end: t('09T08:45') },
    { start: t('09T08:30'), end: t('09T09:20') },
  ];
  const tasks = [
    planTask('Reminder', '2026-03-09', '09:20'),
    { ...planTask('Done', '2026-03-09', '09:40'), done: true },
  ];
  const now = t('07T19:33'),
    today = dayKey(new Date(now));
  const slots = findTimes(today, now, tasks, events, 30);
  assert.equal(slots.length, 3);
  assert.equal(slots[0].start, t('09T09:35'));
  assert.equal(slots[0].end, t('09T10:05'));
  assert.deepEqual(findTimes(today, now, [], [{ start: now, end: t('11T00:00') }], 15), []);
  assert.deepEqual(findTimes(today, now, [], [], 0), []);
});
test('Jarvis keeps the requested day across New Year and checks planned posts', () => {
  const today = '2026-12-31';
  const cmd = parseCommand('Hey Jarvis, find time for a 45-minute workout tomorrow.', today);
  assert.deepEqual(cmd, { kind: 'block', body: 'workout', minutes: 45, day: '2027-01-01' });
  assert.equal(parseCommand('Plan a run on Friday', today).day, cmd.day);
  assert.equal(parseCommand('Find time to study today?', today).day, today);
  assert.equal(parseCommand('Plan my day', today).kind, 'brief');
  const clock = (time) => Date.parse(cmd.day + 'T' + time);
  const now = Date.parse(today + 'T17:00');
  const slots = findTimes(today, now, [], [], cmd.minutes, cmd.day, [{ at: clock('08:15') }]);
  assert.equal(slots[0].start, clock('08:30'));
  assert.ok(slots.every((s) => dayKey(new Date(s.end)) === cmd.day));
  const busy = { start: clock('08:00'), end: clock('20:00') };
  assert.deepEqual(findTimes(today, now, [], [busy], cmd.minutes, cmd.day), []);
  assert.deepEqual(findTimes(today, clock('19:30'), [], [], cmd.minutes, cmd.day), []);
});
test('only matched weekdays affect the weekly delta and recorded zero is a reading', () => {
  const history = {
    '2026-12-29': { minutes: { value: 0 } },
    '2026-12-28': { minutes: { value: 30 } },
    '2026-12-27': { steps: { value: 0 } },
    '2026-12-22': { minutes: { value: 25 } },
    '2026-12-20': { minutes: { value: 50 } },
  };
  const { hits, recorded, delta, matched } = targetProgress(history, 'minutes', '2026-12-29', 30);
  assert.deepEqual([hits, recorded, delta, matched], [1, 2, -25, 1]);
  assert.equal(targetProgress({}, 'steps', '2026-12-29', 8000).delta, null);
});
test('priority order is stable, skippable and never padded', () => {
  const list = [5, 1, 1, 1, 0].map((tier, key) => ({ tier, key }));
  assert.deepEqual(
    rankFacts(list, new Set([1])).map((f) => f.key),
    [4, 2, 3]
  );
  assert.equal(rankFacts(list.slice(0, 1), new Set()).length, 1);
  assert.deepEqual(rankFacts([], new Set()), []);
  assert.equal(list[0].tier, 5);
});
test('only matching head checks reach the report and PR text never becomes a prompt', () => {
  for (let s of [
    'x/..',
    '/repo',
    'org/r/1',
    'org/r\n',
    'x/r?q=1',
    'x/https://example.com',
    'x/😃',
    'x/.',
    'x/%2e%2e',
  ])
    assert(!validRepo(s));
  const sha = 'a'.repeat(40),
    repo = 'owner/repo';
  const commit = {
    oid: sha,
    statusCheckRollup: {
      state: 'FAILURE',
      contexts: { totalCount: 1, nodes: [{ name: 'CodeRabbit', conclusion: 'SUCCESS' }] },
    },
  };
  const pr = { headRefOid: sha, title: 'PRIVATE_PR_TEXT', number: 9, commits: { nodes: [{ commit }] } };
  const payload = {
    data: { repository: { nameWithOwner: repo, pullRequests: { totalCount: 27, nodes: [pr] } } },
  };
  let response = readPulls(payload, repo);
  assert.equal(response.total, 27);
  assert.equal(response.rows[0].ci, 'failed');
  assert.equal(response.rows[0].checks[0].result, 'success');
  const draft = pullGoal(repo, response.rows[0]);
  assert(!draft.includes(pr.title));
  assert(draft.includes(sha));
  commit.oid = 'b'.repeat(40);
  assert.equal(readPulls(payload, repo).rows[0].ci, 'unknown');
  commit.oid = sha;
  commit.statusCheckRollup = null;
  assert.equal(readPulls(payload, repo).rows[0].ci, 'unknown');
  assert.throws(() => readPulls(payload, 'other/repo'));
  assert.throws(() => readPulls({ ...payload, errors: ['partial'] }, repo));
  assert.throws(() => pullGoal(repo, { head: 'main; quit', number: 2 }));
});

test('the brief lists every failed agent but only one quiet one', () => {
  const { agentFacts } = require('../ui/brief.js');
  const flags = ['failed', 'quiet', 'silent', 'done'].map((reason, i) => ({ reason, key: 'p' + i }));
  assert.deepEqual(agentFacts(flags).map((f) => f.reason), ['failed', 'quiet', 'done']);
});

test('time use finds overlaps, skips touching events and keeps all-day events apart', () => {
  const items = [
    { title: 'Late', start: 60, end: 70 },
    { title: 'Before', start: 0, end: 10 },
    { title: 'Trip', start: -50, end: 200, allDay: true },
  ];
  const open = timeUse(10, 40, items, 100);
  assert.deepEqual(open.clash, []);
  assert.equal(open.next.title, 'Late');
  assert.equal(open.allDay[0].title, 'Trip');
  assert.equal(timeUse(50, 65, items, 100).clash[0].title, 'Late');
  assert.equal(timeUse(10, 40, items, 55).next, null);
});
