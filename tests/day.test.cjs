'use strict';
// Everyday Jarvis phrases from the cloud branch (day flow, review r6 and r7), as PR #80's parser
// reads them. Each new phrase must not take over one #80 already handled.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
global.crypto ??= webcrypto;
const { parseCommand, commandGroups } = require('../ui/model.js');
const day = '2027-01-02';
const p = (text) => parseCommand(text, day);

test('hand off to Codex or Claude opens the handoff in this workspace', () => {
  assert.deepEqual(p('Hand off to Codex'), { kind: 'passAgent', body: '', target: 'codex' });
  assert.equal(p('hand off to claude').target, 'claude');
  assert.equal(p('hand off to Claude Code').target, 'claude');
  assert.equal(p('handoff to codex').target, 'codex');
  assert.equal(p('Hand off from Claude to Codex').target, 'codex');
  assert.equal(p('hand off from codex to claude code').target, 'claude');
  assert.equal(p('Hand off to Codex here').kind, 'passAgent');
  assert.equal(p('Jarvis, hand off to codex').kind, 'passAgent');
  // Not a handoff: to itself, another workspace, or words to pass along.
  assert.equal(p('hand off from claude to claude').kind, 'ask');
  assert.equal(p('hand off to codex in AINA').kind, 'ask');
  assert.equal(p('hand off this bug to codex').kind, 'ask');
  // #80's own handoff commands keep their words.
  assert.deepEqual(p('Tell Codex in Jarv to run the tests'), { kind: 'handoff', body: 'in Jarv to run the tests', target: 'codex' });
  assert.equal(p('ask codex to hand off to claude').kind, 'handoff');
});

test('theme commands, and the ones that still open Settings', () => {
  for (const q of ['switch to Moonrise', 'Moonrise', 'dark mode', 'night mode', 'switch to night', 'switch to the dark theme', 'go to moonrise', 'change to dark mode', 'dark mode, Jarvis'])
    assert.equal(p(q).kind + ' ' + p(q).body, 'theme night', q);
  for (const q of ['use Golden Hour', 'switch to golden hour', 'light mode', 'switch to day', 'turn on golden hour'])
    assert.equal(p(q).kind + ' ' + p(q).body, 'theme day', q);
  assert.equal(p('switch to Moonrise').name, 'moonrise');
  // #80 opens Settings for these. They stay that way.
  for (const q of ['turn on dark mode', 'switch to dark mode', 'use light mode', 'enable night mode', 'turn off dark mode'])
    assert.deepEqual(p(q), { kind: 'open', body: 'settings' }, q);
  // A workspace switch is still a workspace switch.
  assert.equal(p('switch to AINA').kind, 'open');
  assert.equal(p('switch to Jarv').body, 'Jarv');
});

test('study blocks: 50 minutes by default, hours, tomorrow, and never 0 long', () => {
  const block = (q) => {
    const c = p(q);
    return [c.kind, c.body, c.minutes, c.day || ''].join(' ');
  };
  assert.equal(block('Plan a study block'), 'block study 50 ');
  assert.equal(block('add a study block'), 'block study 50 ');
  assert.equal(block('plan a study block for tomorrow'), 'block study 50 2027-01-03');
  assert.equal(block('add a study session tomorrow'), 'block study 50 2027-01-03');
  assert.equal(block('plan a study'), 'block study 50 ');
  assert.equal(block('find time to study'), 'block study 50 ');
  assert.equal(block('Plan a 90 minute study tomorrow'), 'block study 90 2027-01-03');
  assert.equal(block('Schedule a 2 hour CFA study block tomorrow'), 'block study 120 2027-01-03');
  assert.equal(block('Plan an hour study'), 'block study 60 ');
  assert.equal(block('block out 2 hours for study'), 'block study 120 ');
  assert.equal(block('add a workout session on Monday'), 'block workout 25 2027-01-04');
  assert.equal(block('schedule my workout'), 'block workout 25 ');
  assert.equal(block('find time for a 30 minute workout tomorrow'), 'block workout 30 2027-01-03');
  for (const q of ['plan a 0 hour study', 'plan a 0 minute study', 'find time for a 0 minute study', 'add a session with Sarah', 'add a run'])
    assert.equal(p(q).kind, 'ask', q);
  // A task about a study block is still a task.
  assert.equal(p('add a task: study block').kind, 'task');
  assert.equal(p('add a task to book a study session').kind, 'task');
});

test('what is still running, and the evening check', () => {
  for (const q of ["What's still running?", 'what is running', 'is anything still running', 'Is anything running, Jarvis?'])
    assert.deepEqual(p(q), { kind: 'agents', body: '', scope: 'all' }, q);
  assert.equal(p("what's running in Jarv").place, 'Jarv');
  for (const q of ['Wrap up my day', 'wrap up', 'wrap up for today', 'Good night, Jarvis', 'good night jarvis', 'goodnight', "What's due tomorrow?", 'what is due for tomorrow', "what's planned for tomorrow", 'plan for tomorrow', 'end of day review', 'evening review', "what's left"])
    assert.equal(p(q).kind, 'evening', q);
  // Already #80's: the calendar for tomorrow, and "what needs me".
  assert.equal(p("what's on tomorrow").kind, 'agenda');
  assert.equal(p('what needs me').kind, 'agents');
  assert.equal(p('wrap up the PR').kind, 'ask');
  assert.equal(p('what is left in the PR').kind, 'ask');
});

test('a trailing ", Jarvis" goes only from commands, never from kept words', () => {
  assert.deepEqual(p('what is jarvis'), { kind: 'ask', body: 'what is jarvis' });
  assert.equal(p('journal: long day, Jarvis').body, 'long day, Jarvis');
  assert.equal(p('remember that I like mornings, Jarvis').body, 'I like mornings, Jarvis');
  assert.equal(p('tell codex to run the tests, Jarvis').body, 'run the tests, Jarvis');
  assert.match(p('remind me to call Sam, Jarvis').body, /Jarvis/);
  assert.equal(p('switch to Moonrise, Jarvis').kind, 'theme');
  assert.equal(p('plan a study block, Jarvis').minutes, 50);
});

test('every new example line is a command', () => {
  const lines = Object.values(commandGroups).flat();
  for (const q of ["What's due tomorrow?", 'Plan a study block for tomorrow', "What's still running?", 'Hand off from Claude to Codex', 'Switch to Jarv', 'Switch to Moonrise'])
    assert.ok(lines.includes(q), q);
  for (const line of lines) assert.notEqual(parseCommand(line.replaceAll('’', "'")).kind, 'ask', line);
});
