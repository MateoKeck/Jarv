'use strict';
// Round 5 "day" pass: the phrasings Mateo uses through a day, and the evening wrap-up text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.crypto ??= require('node:crypto').webcrypto;
const { parseCommand } = require('../ui/model.js');
const { dayWrap } = require('../ui/brief.js');

const today = '2027-01-02';
const kind = (q) => parseCommand(q.replaceAll('’', "'"), today).kind;

test('study and focus blocks accept the words on the Jarvis starter, hours and a CFA prefix', () => {
  assert.deepEqual(parseCommand('Plan a study block', today), { kind: 'block', body: 'study', minutes: 50 });
  assert.deepEqual(parseCommand('Plan a 2 hour study tomorrow', today), {
    kind: 'block',
    body: 'study',
    minutes: 120,
    day: '2027-01-03',
  });
  assert.equal(parseCommand('Schedule an hour of', today).kind, 'ask');
  assert.equal(parseCommand('Schedule a one hour CFA study block', today).minutes, 60);
  assert.equal(parseCommand('Add a study block', today).kind, 'block');
  assert.equal(parseCommand('Book a 45 minute workout session on Monday', today).day, '2027-01-04');
  // Unchanged: an explicit length, the 25-minute default for everything but study, and
  // "Add a workout" without "block" or "session" is not read as a time block.
  assert.deepEqual(parseCommand('Plan a 50 minute study', today), {
    kind: 'block',
    body: 'study',
    minutes: 50,
  });
  assert.deepEqual(parseCommand('Plan a workout', today), { kind: 'block', body: 'workout', minutes: 25 });
  assert.equal(parseCommand('Plan a focus block', today).body, 'focus');
  assert.equal(kind('Add a workout'), 'ask');
  assert.equal(kind('Plan my day'), 'brief');
});

test('evening phrasings wrap up the day; running questions read the agent roster', () => {
  for (const q of [
    'Wrap up my day',
    'wrap up',
    'End of day',
    'Evening review',
    'Good night',
    'What’s left today?',
    'What’s due tomorrow?',
    'What is on tomorrow',
    'What needs me tomorrow?',
    'Plan tomorrow',
  ])
    assert.equal(kind(q), 'wrap', q);
  for (const q of ['What’s running?', 'What is still running', 'Is anything still running?', 'Agent status'])
    assert.equal(kind(q), 'agents', q);
  // The queue question without "tomorrow" keeps its own answer.
  assert.equal(kind('What needs me?'), 'nextAgent');
});

test('handoff, health log, post drafts and "switch to" reach their own commands', () => {
  assert.deepEqual(parseCommand('Hand off to Codex', today), {
    kind: 'passAgent',
    body: '',
    target: 'codex',
  });
  assert.equal(parseCommand('Hand off from Codex to Claude Code', today).target, 'claude');
  assert.equal(parseCommand('handoff Claude to Codex', today).target, 'codex');
  for (const q of ['Log a workout', 'Log today’s workout', 'log my day', 'Log workout'])
    assert.equal(kind(q), 'logHealth', q);
  assert.deepEqual(parseCommand('Draft a post', today), { kind: 'post', body: '' });
  assert.deepEqual(parseCommand('New reel', today), { kind: 'post', body: 'reel' });
  assert.deepEqual(parseCommand('Start a photo post', today), { kind: 'post', body: 'photo' });
  assert.deepEqual(parseCommand('Switch to AINA', today), { kind: 'open', body: 'AINA' });
  // Existing agent commands keep their handlers (workspace switch, then the usual dialog).
  assert.deepEqual(parseCommand('Start both agents in AINA', today), {
    kind: 'startAgent',
    body: 'AINA',
    target: 'both',
  });
  assert.equal(parseCommand('Tell Codex to run the tests', today).kind, 'handoff');
  assert.equal(kind('Journal Today I logged a workout'), 'journal');
  assert.equal(kind('Add a habit Read'), 'habit');
});

test('dayWrap leads with a sentence and lists agents, today, tomorrow and habits', () => {
  const text = dayWrap({
    headline: '1 agent needs you · 3 running',
    agents: [
      'Claude Code in Jarv · New output · quiet since 9:40 PM',
      'Working · Claude Code in AINA, Codex in AINA',
    ],
    left: [
      { title: 'Merge the onboarding PR', note: 'AINA · Overdue' },
      { title: 'Finish ethics practice set', note: '' },
    ],
    tomorrow: [
      { title: 'Review CFA Quant reading 2', when: '9:00 AM' },
      { title: 'Send follow-ups', when: '' },
    ],
    events: null,
    habits: ['Stretch'],
  });
  const lines = text.split('\n');
  assert.equal(lines[0], '1 agent needs you, 3 running. 2 tasks left today, 2 tomorrow.');
  // No "a · b · c" lead, which replyBlocks would read as an agenda row.
  assert.doesNotMatch(lines[0], / · .* · /);
  assert.deepEqual(lines.slice(1), [
    'Claude Code in Jarv · New output · quiet since 9:40 PM',
    'Working · Claude Code in AINA, Codex in AINA',
    'Left today · Merge the onboarding PR (AINA · Overdue), Finish ethics practice set',
    'Tomorrow · 9:00 AM Review CFA Quant reading 2, Send follow-ups',
    'Habits not checked in today · Stretch',
  ]);
});

test('dayWrap on a quiet day, with long lists and a connected calendar', () => {
  assert.equal(
    dayWrap({}),
    'No agents running. 0 tasks left today, 0 tomorrow.\nNothing left for today and nothing planned for tomorrow yet.'
  );
  const many = (n, p) => Array.from({ length: n }, (_, i) => ({ title: p + (i + 1), when: '', note: '' }));
  const text = dayWrap({
    left: many(5, 'L'),
    tomorrow: many(4, 'T'),
    events: ['9:00 AM Standup', '1:00 PM Demo', '3:00 PM Call'],
    agents: ['a', 'b', 'c', 'd'],
  });
  assert.match(text, /^No agents running\. 5 tasks left today, 4 tomorrow\./);
  assert.match(text, /\nLeft today · L1, L2, L3 and 2 more\n/);
  assert.match(text, /\nTomorrow · T1, T2, T3 and 1 more\n/);
  assert.match(text, /\nTomorrow’s calendar · 9:00 AM Standup, 1:00 PM Demo and 1 more/);
  assert.match(text, /\nc\nAnd more in All sessions\n/);
  // A connected calendar with nothing tomorrow adds no row.
  assert.doesNotMatch(dayWrap({ events: [], left: many(1, 'x') }), /calendar/);
});

test('Round 6 phrasing fixes', () => {
  const day = '2027-01-02';
  assert.equal(parseCommand('Good night, Jarvis', day).kind, 'wrap');
  assert.equal(parseCommand('good night jarvis', day).kind, 'wrap');
  assert.deepEqual(parseCommand('what is jarvis', day), { kind: 'ask', body: 'what is jarvis' });
  assert.equal(parseCommand('switch to dark mode', day).body, 'night');
  assert.equal(parseCommand('dark mode', day).body, 'night');
  assert.equal(parseCommand('switch to night', day).body, 'night');
  assert.deepEqual(parseCommand('use Golden Hour', day), { kind: 'theme', body: 'day', name: 'golden hour' });
  assert.equal(parseCommand('journal: long day, Jarvis', day).body, 'long day, Jarvis');
  assert.equal(parseCommand('plan a 0 minute study', day).kind, 'ask');
  assert.equal(parseCommand('switch to AINA', day).kind, 'open');
  assert.equal(parseCommand('hand off from claude to claude', day).kind, 'ask');
  assert.equal(parseCommand('hand off from codex to claude', day).target, 'claude');
  const block = parseCommand('Plan a study block for tomorrow', day);
  assert.equal(block.kind, 'block');
  assert.equal(block.day, '2027-01-03');
  assert.equal(parseCommand('plan a 0 hour study', day).kind, 'ask');
});
