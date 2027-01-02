'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
global.crypto ??= webcrypto;
const m = require('../ui/model.js');
const { Floor } = m;
const now = 1_800_000_000_000;
const projects = [
  { id: 'x' + '1'.repeat(24), name: 'Jarv', hue: 3 },
  { id: 'x' + '2'.repeat(24), name: 'AINA', hue: 1 },
  { id: 'x' + '3'.repeat(24), name: 'Daybook', hue: 0 },
];
const lookupFrom = (table) => (pid, k) => table[pid + ':' + k];

test('desk states describe terminal output and exit codes, never intent', () => {
  assert.deepEqual(Floor.deskState(undefined, now), {
    state: 'idle',
    label: 'Not running',
    short: 'Not running',
  });
  assert.equal(Floor.deskState({ live: true, last: 0, started: now }, now).state, 'starting');
  assert.deepEqual(Floor.deskState({ live: true, last: now - 2699, started: now - 9000 }, now), {
    state: 'working',
    label: 'Working · output now',
    short: 'Working',
  });
  assert.deepEqual(Floor.deskState({ live: true, last: now - 2700 }, now), {
    state: 'quiet',
    label: 'Quiet · 2s',
    short: 'Quiet · 2s',
  });
  const long = Floor.deskState({ live: true, last: now - 125000 }, now);
  assert.equal(long.state, 'quiet');
  assert.equal(long.label, 'Quiet · 2m');
  assert.doesNotMatch(long.label + long.short, /approv|waiting|thinking/i);
  assert.deepEqual(Floor.deskState({ live: false, exit: 0 }, now), {
    state: 'ended',
    label: 'Ended · exit 0',
    short: 'Exit 0',
  });
  assert.deepEqual(Floor.deskState({ live: false, exit: 127 }, now), {
    state: 'failed',
    label: 'Ended · exit 127',
    short: 'Exit 127',
  });
  assert.deepEqual(Floor.deskState({ live: false }, now), { state: 'ended', label: 'Ended', short: 'Ended' });
  assert.equal(Floor.deskState({ live: false, exit: 143, stopAsked: true }, now).state, 'ended');
  // A clock that moves backwards still reads as fresh output.
  assert.equal(Floor.deskState({ live: true, last: now + 5000 }, now).state, 'working');
});

test('the floor has one row per workspace with both agents and any other running terminal', () => {
  const [jarv, aina, daybook] = projects;
  const table = {
    [jarv.id + ':codex']: { live: true, last: now - 100, started: now - 65000, writer: true },
    [jarv.id + ':aux']: { live: true, last: now - 90000, started: now - 95000 },
    [aina.id + ':coderabbit']: { live: false, exit: 1, started: now - 4000 },
  };
  const layout = Floor.plan(projects, lookupFrom(table), { now });
  assert.deepEqual(
    layout.rows.map((r) => [r.name, r.desks.map((d) => d.k)]),
    [
      ['Jarv', ['claude', 'codex', 'aux']],
      ['AINA', ['claude', 'codex', 'coderabbit']],
      ['Daybook', ['claude', 'codex']],
    ]
  );
  const desks = Object.fromEntries(layout.rows.flatMap((r) => r.desks).map((d) => [d.key, d]));
  assert.equal(desks[jarv.id + ':codex'].mode, 'Editor');
  assert.equal(desks[jarv.id + ':codex'].runtime, '1m');
  // An ended session keeps the time it ran instead of counting on.
  assert.equal(
    Floor.plan(
      [aina],
      lookupFrom({
        [aina.id + ':codex']: { live: false, exit: 0, started: now - 600000, stopped: now - 540000 },
      }),
      { now }
    ).rows[0].desks[1].runtime,
    '1m'
  );
  assert.equal(desks[jarv.id + ':codex'].state, 'working');
  assert.equal(desks[jarv.id + ':aux'].mode, 'Shell');
  assert.equal(desks[jarv.id + ':aux'].attn, null);
  assert.equal(desks[jarv.id + ':claude'].state, 'idle');
  assert.equal(desks[jarv.id + ':claude'].mode, '');
  assert.equal(desks[aina.id + ':coderabbit'].mode, 'Review');
  assert.equal(desks[aina.id + ':coderabbit'].state, 'failed');
  assert.deepEqual(Floor.tally(layout), { working: 1, starting: 0, quiet: 1, idle: 5, ended: 0, failed: 1 });
  // Pods fill lines of two. The first line sits nearest the boss's desk, and a
  // pod alone in the last line is centered.
  assert.equal(layout.rows[0].y, layout.rows[1].y);
  assert.ok(layout.rows[1].y > layout.rows[2].y);
  assert.ok(
    Math.max(...layout.rows[0].desks.map((d) => d.x)) < Math.min(...layout.rows[1].desks.map((d) => d.x))
  );
  const row = layout.rows[2].desks;
  assert.equal(row[0].x + row[1].x, layout.width);
  const many = Array.from({ length: 7 }, (_, i) => ({
    id: 'x' + String(i).padStart(24, '0'),
    name: 'W' + i,
    hue: i,
  }));
  const wide = Floor.plan(many, lookupFrom({}), { now });
  assert.deepEqual([...new Set(wide.rows.map((r) => r.y))].length, 3);
  assert.equal(new Set(wide.rows.flatMap((r) => r.desks.map((d) => d.x + ',' + d.y))).size, 14);
  for (const d of Object.values(desks)) {
    assert.ok(d.x > 0 && d.x < layout.width && d.y > 0 && d.y < layout.depth, d.key);
  }
});

test('the active filter keeps the current workspace and those with sessions', () => {
  const [jarv, aina, daybook] = projects;
  const table = { [aina.id + ':shell']: { live: false, exit: 0 } };
  const layout = Floor.plan(projects, lookupFrom(table), { filter: 'active', current: daybook.id, now });
  assert.deepEqual(
    layout.rows.map((r) => r.id),
    [aina.id, daybook.id]
  );
  assert.equal(Floor.plan([], lookupFrom({}), { now }).rows.length, 0);
  assert.ok(Floor.plan([jarv], lookupFrom({}), { now }).depth > 0);
});

test('focusing a desk brings its row forward and centers it', () => {
  const layout = Floor.plan(projects, lookupFrom({}), { now });
  const near = layout.rows[0].desks[0];
  const far = layout.rows[2].desks[1];
  assert.deepEqual(Floor.focus(layout, near.key), { x: layout.width / 2 - near.x, y: 0 });
  const f = Floor.focus(layout, far.key);
  assert.equal(far.x + f.x, layout.width / 2);
  assert.equal(far.y + f.y, layout.rows[0].y);
  assert.deepEqual(Floor.focus(layout, 'missing'), { x: 0, y: 0 });
});

test('a desk shows the newest readable line without control bytes', () => {
  assert.equal(Floor.lastLine('Reading files\n╭────╮\n│    │\n'), 'Reading files');
  assert.equal(Floor.lastLine('one\n\x1b[2Ktwo   words\n⠋'), 'two words');
  assert.equal(Floor.lastLine('x'.repeat(90), 20), 'x'.repeat(19) + '…');
  assert.equal(Floor.lastLine(''), '');
});

test('the browser simulation is deterministic and never reports a stuck agent', () => {
  for (const k of ['claude', 'codex'])
    for (let t = 0; t < 60000; t += 1000) {
      const s = Floor.simulated('jarv', k, now + t);
      assert.deepEqual(s, Floor.simulated('jarv', k, now + t));
      const state = Floor.deskState(s, now + t);
      assert.ok(['working', 'quiet'].includes(state.state));
    }
});

test('restored desktops keep the split agents in front and the floor minimized', () => {
  const state = m.fresh();
  const p = state.projects[0];
  p.visible = ['codex', 'claude', 'floor'];
  p.zoom = 'floor';
  p.rects.floor = [0.1, 0.1, 0.8, 0.8];
  const [restored] = m.readProjects([JSON.parse(JSON.stringify(p))]);
  assert.deepEqual(restored.visible, ['codex', 'claude']);
  assert.deepEqual(restored.min, ['floor']);
  assert.equal(restored.zoom, '');
  assert.deepEqual(restored.rects.floor, [0.1, 0.1, 0.8, 0.8]);
  const [again] = m.readProjects([
    { ...JSON.parse(JSON.stringify(p)), visible: ['claude'], min: ['floor', 'floor'] },
  ]);
  assert.deepEqual(again.min, ['floor']);
  assert.deepEqual(m.fresh().projects[0].visible, ['codex', 'claude']);
});

test('Jarvis can address one agent in a named workspace', () => {
  const c = m.parseCommand('Hey Jarvis, tell Codex in Jarv to run the tests.');
  assert.deepEqual(c, { kind: 'handoff', body: 'in Jarv to run the tests.', target: 'codex' });
  assert.deepEqual(m.addressed(c.body, ['AINA', 'jarv']), { name: 'jarv', ask: 'run the tests.' });
  const sales = m.parseCommand('Ask Claude Code in Sales Copilot: draft the follow-up');
  assert.equal(sales.target, 'claude');
  assert.deepEqual(m.addressed(sales.body, ['Sales Copilot']), {
    name: 'Sales Copilot',
    ask: 'draft the follow-up',
  });
  // Separators inside a workspace name stay part of the name. The longest name wins.
  const names = ['Road', 'Road to Rome', 'Ops: Web'];
  assert.deepEqual(m.addressed('in Road to Rome to run the tests', names), {
    name: 'Road to Rome',
    ask: 'run the tests',
  });
  assert.deepEqual(m.addressed('in Road to fix the map', names), { name: 'Road', ask: 'fix the map' });
  assert.deepEqual(m.addressed('in Ops: Web, to deploy', names), { name: 'Ops: Web', ask: 'deploy' });
  assert.equal(m.addressed('in detail: explain the bug', names), null);
  assert.equal(m.addressed('add logging in Road to the map', names), null);
  assert.deepEqual(m.parseCommand('Ask Claude to add logging in the server'), {
    kind: 'handoff',
    body: 'add logging in the server',
    target: 'claude',
  });
  assert.equal(m.parseCommand('Show the agent floor').kind, 'open');
  assert.equal(m.parseCommand('Show the agent floor').body, 'agent floor');
});

// Drive the attention model second by second, as the app does.
function run(s, from, to, opts = {}, state = {}) {
  let raised = [];
  for (let t = from; t <= to; t += 1000) {
    const r = Floor.attend(state, [{ key: 'p:' + s.k, ...s }], { now: now + t, ...opts });
    state = r.next;
    raised = raised.concat(r.raised);
  }
  return { state, raised };
}
const agent = { id: 'a', k: 'codex', live: true, started: now - 1000 };

test('an agent nobody asked anything never needs a look', () => {
  assert.equal(run({ ...agent, last: now, burst: now }, 0, 900000).raised.length, 0);
});

test('output that stops after your Return raises once', () => {
  const s = { ...agent, asked: now, last: now + 5000, burst: now + 1000 };
  const { raised, state } = run(s, 5000, 300000);
  assert.deepEqual(raised.map((f) => [f.reason, f.at]), [['quiet', now + 17000]]);
  assert.equal(Floor.waiting(state).length, 1);
  assert.equal(Floor.nextWaiting(state), 'p:codex');
  const seen = Floor.attend(state, [{ key: 'p:codex', ...s }], { now: now + 301000, viewing: 'p:codex', dwelled: true });
  assert.deepEqual(seen.cleared, ['p:codex']);
});

test('watching an agent stop counts as seen', () => {
  const s = { ...agent, asked: now, last: now + 5000, burst: now + 1000 };
  const watched = run(s, 5000, 9000, { viewing: 'p:codex' });
  assert.equal(run(s, 10000, 200000, {}, watched.state).raised.length, 0);
});

test('no output after a request raises as silent', () => {
  const { raised } = run({ ...agent, asked: now, last: now - 500, burst: now - 900 }, 0, 120000);
  assert.deepEqual(raised.map((f) => f.reason), ['silent']);
});

test('only an exit you did not cause is a failure', () => {
  const end = { ...agent, live: false, last: now, stopped: now, exit: 1 };
  assert.deepEqual(run(end, 0, 5000).raised.map((f) => [f.reason, f.code]), [['failed', 1]]);
  assert.equal(run({ ...end, exit: 143, stopAsked: true }, 0, 5000).raised.length, 0);
  assert.equal(run({ ...end, exit: 130, touched: now - 500 }, 0, 5000).raised.length, 0);
  assert.equal(run({ ...end, exit: 0 }, 0, 5000).raised.length, 0);
  assert.deepEqual(run({ ...end, k: 'coderabbit', exit: 0 }, 0, 5000).raised.map((f) => f.reason), ['done']);
});

test('pasted newlines and terminal replies are not a Return', () => {
  assert.equal(Floor.submits('\r'), true);
  assert.equal(Floor.submits('\x1b[200~one\rtwo\x1b[201~'), false);
  assert.equal(Floor.submits('\x1b\r'), false);
  assert.equal(Floor.typed('\x1b[I'), false);
  assert.equal(Floor.typed('\x1b[<0;10;5M'), false);
  // Color and mode answers, which xterm sends with nobody at the keyboard.
  assert.equal(Floor.typed('\x1b]11;rgb:1010/1010/1010\x07'), false);
  assert.equal(Floor.typed('\x1b]11;rgb:1010/1010/1010\x1b\\'), false);
  assert.equal(Floor.typed('\x1b[?2026;2$y'), false);
  assert.equal(Floor.typed('\x1bP1+r\x1b\\'), false);
  assert.equal(Floor.typed('\x1b[A'), true);
  assert.equal(Floor.typed('\x1b]11;x\x07y'), true);
  assert.equal(Floor.typed('y'), true);
});

test('flag labels state facts and mark the desk', () => {
  for (const reason of ['quiet', 'silent', 'failed', 'done', 'unsent'])
    assert.doesNotMatch(Floor.why({ reason, at: now, code: 1 }, now + 90000), /approv|waiting|finished|thinking/i);
  assert.equal(Floor.why({ reason: 'failed', at: now, code: 2 }, now, true), 'Exit 2');
  assert.equal(Floor.why({ reason: 'done', at: now }, now, true), 'Review ended');
  const key = projects[0].id + ':codex';
  const layout = Floor.plan(projects, lookupFrom({ [key]: { live: true, last: now - 90000 } }), {
    now,
    watch: { [key]: { flag: { key, reason: 'quiet', at: now - 60000 } } },
  });
  assert.equal(layout.rows[0].desks[1].short, 'Stopped · 1m');
});

test('arrow keys move to the nearest desk and stop at the edges', () => {
  const layout = Floor.plan(projects, lookupFrom({}), { now });
  const [a, b] = layout.rows.map((r) => r.desks);
  assert.equal(Floor.neighbor(layout, a[0].key, 'ArrowRight'), a[1].key);
  assert.equal(Floor.neighbor(layout, a[1].key, 'ArrowRight'), b[0].key);
  assert.equal(Floor.neighbor(layout, a[0].key, 'ArrowLeft'), a[0].key);
  assert.equal(Floor.neighbor(layout, a[0].key, 'ArrowUp'), layout.rows[2].desks[0].key);
  assert.equal(Floor.neighbor(layout, 'missing', 'ArrowUp'), a[0].key);
});

test('each new flag uses one channel', () => {
  const base = { onScreen: false, active: true, idle: false, notices: true, native: true };
  assert.equal(Floor.channel({ ...base, onScreen: true }), 'badge');
  assert.equal(Floor.channel(base), 'notice');
  assert.equal(Floor.channel({ ...base, notices: false }), 'badge');
  assert.equal(Floor.channel({ ...base, active: false }), 'native');
  assert.equal(Floor.channel({ ...base, idle: true, onScreen: true }), 'native');
  assert.equal(Floor.channel({ ...base, active: false, native: false }), 'notice');
});

test('native alerts gather for three seconds and repeat at most once a minute', () => {
  const f = { key: 'p:codex', at: now };
  assert.deepEqual(Floor.batch([f], {}, now + 2000), { send: [], hold: [f] });
  assert.deepEqual(Floor.batch([f], {}, now + 3000), { send: [f], hold: [] });
  assert.deepEqual(Floor.batch([f], { 'p:codex': now - 10000 }, now + 3000), { send: [], hold: [f] });
  assert.deepEqual(Floor.batch([f], { 'p:codex': now - 57000 }, now + 3000), { send: [f], hold: [] });
});

test('agent answers state facts and never speak terminal text or prompts', () => {
  const row = (over) => ({ key: 'p:codex', pid: 'p', k: 'codex', label: 'Codex', place: 'Jarv', live: true, started: now - 600000, last: now - 100, ...over });
  const secret = row({ prompt: 'Use token abc', line: 'password hunter2' });
  const one = Floor.report([secret], {}, { scope: 'one', agent: 'codex', now });
  assert.match(one.text, /Codex in Jarv · Working · output now\nReview at launch · running 10m\nStarted with: Use token abc\nLast line/);
  assert.doesNotMatch(one.spoken, /abc|hunter2/);
  assert.equal(one.key, 'p:codex');
  const claude = row({ key: 'q:claude', pid: 'q', k: 'claude', label: 'Claude Code', place: 'AINA', live: false, exit: 1, stopped: now });
  const watch = { 'q:claude': { flag: { key: 'q:claude', reason: 'failed', code: 1, at: now } } };
  assert.equal(Floor.report([secret, claude], watch, { scope: 'needs', now }).text, '1 agent to check.\nClaude Code in AINA · Ended · exit 1');
  assert.equal(Floor.report([secret], {}, { scope: 'needs', now }).text, 'Nobody needs you. 1 session running.');
  assert.equal(Floor.report([], {}, { now }).text, 'No agents are running.');
  assert.equal(Floor.report([secret], {}, { scope: 'one', agent: 'claude', now }), null);
  // Two running matches are both listed. The current workspace wins when it has one.
  const other = row({ key: 'r:codex', pid: 'r', place: 'Daybook' });
  assert.equal(Floor.report([secret, other], {}, { scope: 'one', agent: 'codex', now }).text.split('\n').length, 2);
  assert.match(Floor.report([secret, other], {}, { scope: 'one', agent: 'codex', current: 'r', now }).text, /^Codex in Daybook/);
});

test('alerts sent to the Mac never include terminal text', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/attention.js'), 'utf8');
  assert.doesNotMatch(src, /screenText|lastLine|\.prompt\.|term\.buffer/);
});

test('last time\'s agents start only in the current workspace; others are only offered as a switch', () => {
  const [jarv, aina, daybook] = projects.map((p, i) => ({ ...p, ran: [['claude'], ['codex', 'claude'], undefined][i] }));
  const ok = (p, k) => !(p === aina && k === 'claude');
  const r = Floor.resume([jarv, aina, daybook], daybook.id, ok);
  assert.deepEqual(r.here, []);
  assert.deepEqual(r.elsewhere.map(({ p, ks }) => [p.name, ks]), [['Jarv', ['claude']], ['AINA', ['codex']]]);
  const j = Floor.resume([jarv, aina, daybook], jarv.id, ok);
  assert.deepEqual(j.here.map(({ p, k }) => [p.name, k]), [['Jarv', 'claude']]);
  assert.deepEqual(j.elsewhere.map(({ p }) => p.name), ['AINA']);
  assert.deepEqual(Floor.resume([jarv], jarv.id, () => false), { here: [], elsewhere: [] });
});

test('a second Press Return within 0.7 s is the same press, so a double click sends one Return', () => {
  assert.equal(Floor.again(undefined, now), false);
  assert.equal(Floor.again(0, now), false);
  assert.equal(Floor.again(now - 150, now), true);
  assert.equal(Floor.again(now - 699, now), true);
  assert.equal(Floor.again(now - 700, now), false);
  assert.equal(Floor.again(now - 5000, now), false);
});

test('Return is offered after a paste only while nothing has changed', () => {
  const ok = { key: 'p:codex', current: 'p:codex', pastedAt: now, released: true, working: false, live: true, last: now + 200, shown: true };
  assert.equal(Floor.armed(ok), true);
  for (const bad of [{ released: false }, { working: true }, { live: false }, { current: 'p:claude' }, { last: now + 1501 }, { last: now - 1 }, { last: 0 }, { shown: false }])
    assert.equal(Floor.armed({ ...ok, ...bad }), false, JSON.stringify(bad));
  assert.ok(Floor.echoed('run the tests and tell me', '│ > run the tests\n│   and tell me  │'));
  assert.ok(Floor.echoed('a\nb\nlong', '> [Pasted text #1 +40 lines]'));
  assert.ok(!Floor.echoed('run the tests', 'Do you want to proceed?\n> 1. Yes'));
  assert.ok(!Floor.echoed('run the tests', '> run the tests\nProceed? 1. Yes', '> run the tests'));
  // A short answer is not found inside an approval question, and no question counts as an echo.
  const ask = 'Would you like to run the following command?\n  $ run the tests\n› 1. Yes, proceed (y)\n  2. No (esc)\nPress enter to confirm or esc to cancel';
  assert.ok(!Floor.echoed('yes', ask, '›'));
  assert.ok(!Floor.echoed('run the tests', ask, '›'));
  assert.ok(Floor.echoed('yes', '› yes', '›'));
  assert.ok(Floor.echoed('1. fix it\n2. would you like tea', '› 1. fix it\n  2. would you like tea', '›'));
  assert.ok(Floor.echoed('/Users/m/shot one.png', '› [Image #1]', '›'));
  assert.ok(Floor.echoed('start of a long plan\n'.repeat(3) + 'and finish with the very last step', 'and finish with the very last step', '›'));
  // An earlier numbered prompt and a polite question are not a menu.
  const earlier = '› 1. Fix the header\n  2. Fix the footer\n• Done. Would you like me to run the tests?\n';
  assert.ok(Floor.echoed('yes please do that', earlier + '› yes please do that', earlier + '›'));
  assert.ok(Floor.echoed('1. fix it\n2. ship it', 'Would you like more?\n› 1. fix it\n  2. ship it', 'Would you like more?\n›'));
  // Other menus Claude Code and Codex show, even when they repeat the text.
  for (const [text, menu] of [
    ['continue', 'Do you trust the contents of this directory?\n› 1. Yes, continue\n  2. No, quit\n  Press enter to continue'],
    ['keep the names', 'How should I keep the names?\n› 1. Keep them\n  2. Rename\n  tab to add notes | enter to submit answer'],
    ['1. Yes', 'Do you want to proceed?\n❯ 1. Yes\n  2. No\nEsc to cancel'],
    ['2. No', 'Do you want to proceed?\n  1. Yes\n❯ 2. No\nEsc to cancel'],
    ['2. No', 'Do you want to proceed?\n  1. Yes\n❯ 2. No'],
    ['1. Yes\n2. No', 'Do you want to proceed?\n❯ 1. Yes\n  2. No\nEsc to cancel'],
    ['run the tests', 'run the tests\n❯ Yes\n  No\nEnter to confirm · Esc to cancel'],
  ]) assert.ok(!Floor.echoed(text, menu, '›'), menu);
  // Your answer to a list the agent wrote earlier is not a menu.
  const asked = '⏺ Would you like me to:\n  1. Fix the parser\n  2. Add tests first\n\n> ';
  assert.ok(Floor.echoed('2. Add tests first', asked + '2. Add tests first', asked));
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/floor.js'), 'utf8');
  const paste = src.slice(src.indexOf('function floorPaste'), src.indexOf('// Moves focus to Press Return'));
  assert.doesNotMatch(paste, /api\(|\\r/);
});

test('text pasted and never sent is flagged once, until someone sends, types or looks', () => {
  const row = (x) => ({ key: 'p:codex', id: '1', k: 'codex', live: true, started: now - 90000, last: now - 29000, burst: now - 29500, pasted: now - 29500, touched: now - 29600, ...x });
  const go = (prev, x, t, o = {}) => Floor.attend(prev, [row(x)], { now: t, ...o });
  let r = go({}, {}, now);
  assert.equal(r.raised.length, 0);
  r = go(r.next, {}, now + 1000);
  assert.equal(r.raised[0].reason, 'unsent');
  assert.match(Floor.why(r.raised[0], now + 1000), /Return not pressed/);
  assert.equal(go(r.next, {}, now + 2000).raised.length, 0);
  const sent = go(r.next, { pasted: 0, asked: now + 1500, touched: now + 1500 }, now + 2000);
  assert.deepEqual(sent.cleared, ['p:codex']);
  const seen = go(r.next, {}, now + 3000, { viewing: 'p:codex', dwelled: true });
  assert.deepEqual(seen.cleared, ['p:codex']);
  assert.equal(go(seen.next, {}, now + 9000).raised.length, 0);
});

test('an unsent paste does not silence a later stop', () => {
  const row = (x) => ({ key: 'p:codex', id: '1', k: 'codex', live: true, started: now - 300000, asked: now - 200000, last: now, burst: now - 190000, pasted: now - 31000, touched: now - 31100, ...x });
  let r = Floor.attend({}, [row({})], { now });
  assert.equal(r.raised[0].reason, 'unsent');
  r = Floor.attend(r.next, [row({})], { now: now + 1000, viewing: 'p:codex', dwelled: true });
  r = Floor.attend(r.next, [row({})], { now: now + 20000 });
  assert.equal(r.raised[0].reason, 'quiet');
});

test('a pasted prompt says Return is still to press, and says it the same way everywhere', () => {
  const s = (last) => Floor.deskState({ live: true, last, started: now - 9000, pasted: now - 500 }, now);
  for (const last of [0, now - 100, now - 60000]) {
    assert.equal(s(last).short, 'Pasted · press Return');
    assert.equal(s(last).label, 'Pasted · Return not pressed');
  }
  // The dot still follows output timing only.
  assert.deepEqual([s(0).state, s(now - 100).state, s(now - 60000).state], ['starting', 'working', 'quiet']);
  assert.equal(Floor.deskState({ live: false, exit: 1, pasted: now }, now).short, 'Exit 1');
});
test('the header counts an agent to check once', () => {
  const desks = [{ state: 'failed', attn: {} }, { state: 'quiet', attn: {} }, { state: 'quiet' }, { state: 'working' }];
  const counts = Floor.tally({ rows: [{ desks }] });
  assert.deepEqual([counts.failed, counts.quiet, counts.working], [0, 1, 1]);
});
test('no style rule watches a whole window or the page with :has()', () => {
  // Terminals print many times a second. These rules made every line restyle the page.
  const { readFileSync, readdirSync } = require('node:fs');
  const ui = require('node:path').join(__dirname, '../ui');
  for (const f of readdirSync(ui).filter((f) => f.endsWith('.css'))) {
    const rules = readFileSync(ui + '/' + f, 'utf8').match(/[^{}]*:has\([^{}]*\{/g) || [];
    for (const r of rules) {
      const allowed = /#tabUpdate/.test(r);
      assert.ok(allowed || !/(?:^|[\s,])(?:body|html|:root|#stage|\.win)[^\s,>+~]*:has\(/.test(r), f + ': ' + r.trim().slice(0, 90));
    }
  }
});

test('every approval question in Codex’s public source is recognized', () => {
  // Wording read from openai/codex, tui approval_overlay.rs, January 2, 2027.
  for (const q of [
    'Would you like to run the following command?',
    'Would you like to make the following edits?',
    'Would you like to grant these permissions?',
    'Would you like to send input to terminal 4?',
  ])
    for (const first of ['Yes, proceed', 'Yes, just this once', 'Yes, grant these permissions for this turn'])
      assert.ok(!Floor.echoed('run the tests', '› run the tests\n' + q + '\n› 1. ' + first + '\n  2. No, and tell Codex what to do differently', '›'), q);
});

// Real screens, so a change in how these apps draw shows up here when the recordings are renewed.
const real = Object.fromEntries(Object.entries(require('./agent-screens.json').screens).map(([k, v]) => [k, v.join('\n')]));
test('recorded menus of Claude Code and Codex are never answered by a pasted Return', () => {
  for (const k of ['codexTrust', 'codexApproval', 'codexSignIn', 'claudeTheme', 'claudeTrust', 'claudeApproval', 'claudeQuestion', 'claudeEditNarrow', 'codexApprovalNarrow', 'claudePlan'])
    assert.ok(Floor.asking('', real[k]), k);
  for (const k of ['codexHome', 'codexShort', 'codexDone', 'claudeHome', 'claudeShort', 'claudeTall', 'claudeDone'])
    assert.ok(!Floor.asking('', real[k]), k);
  // Codex ignores a paste on its menu. Claude Code puts it in a typed answer.
  assert.ok(!Floor.echoed('yes', real.codexApprovalPaste, real.codexApproval));
  assert.ok(!Floor.echoed('Blue', real.claudeQuestionPaste, real.claudeQuestion));
  // On an approval, Claude Code moves to its prompt box. Return then sends the message, as the button says.
  assert.ok(Floor.echoed('yes', real.claudeApprovalPaste, real.claudeApproval));
  assert.ok(Floor.echoed('yes', real.codexShort, real.codexHome));
  assert.ok(Floor.echoed('yes', real.claudeShort, real.claudeHome));
  assert.ok(Floor.echoed('1. step\n'.repeat(30), real.claudeTall, real.claudeHome));
});
test('the last line is what the agent said, not its prompt box or hints', () => {
  const last = (k) => Floor.lastLine(Floor.said(real[k]), 90);
  assert.equal(last('claudeDone'), '● Done. All 12 tests pass.');
  assert.equal(last('codexDone'), '• Done. All 12 tests pass.');
  assert.equal(last('claudeApproval'), 'Do you want to proceed?');
  assert.equal(last('claudeQuestion'), 'Which color?');
  assert.equal(last('claudePlan'), 'Would you like to proceed?');
  assert.match(last('claudeEditNarrow'), /^Do you want to create new\d+\.txt\?$/);
  assert.equal(last('codexApprovalNarrow'), '$ touch made-by-test.txt');
  assert.equal(last('codexApproval'), '$ touch made-by-test.txt');
  assert.equal(Floor.said('plain output\nwith no prompt'), 'plain output\nwith no prompt');
});
test('a blinking dot is not output, a turning star, new word or count is', () => {
  const w = Floor.words;
  assert.equal(w('● Creating a file'), w('  Creating a file'));
  // Recorded from a slow reply: for 14 seconds the star was all that changed.
  const star = ['·', '✢', '*', '✶', '✻', '✽'].map((v) => w(v + ' Drizzling…'));
  assert.equal(new Set(star).size, 6);
  assert.notEqual(w('✻ Thinking (3s)'), w('✻ Thinking (4s)'));
  assert.notEqual(w('> y'), w('> ye'));
});
// The page's own reader, with a stand-in terminal.
function reader(rows) {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/agents.js'), 'utf8'),
    from = src.indexOf('function screenText'),
    line = (v) => ({ isWrapped: false, translateToString: () => v });
  const code = src.slice(from, src.indexOf('function copySelection', from)) + '; return { screenText, agentText };';
  const s = { k: 'claude', live: true, term: { rows: rows.length, buffer: { active: { baseY: 0, length: rows.length, getLine: (i) => line(rows[i]) } } } };
  return { s, ...new Function('Floor', 'agents', code)(Floor, ['claude', 'codex']) };
}
test('your answer to a list in Codex is not taken for a menu on the real reading path', () => {
  const list = ['• Would you like me to:', '  1. Fix the parser', '  2. Add tests first', '', '', '› '],
    read = (rows) => { const r = reader(rows); return r.screenText(r.s, 125, true); };
  const before = read(list), after = read([...list.slice(0, 5), '› 2. Add tests first', '', '  gpt-5-codex default · /x']);
  assert.ok(Floor.echoed('2. Add tests first', after, before));
  for (const k of ['codexTrust', 'codexApproval', 'codexSignIn', 'claudeTheme', 'claudeTrust', 'claudeApproval', 'claudeQuestion'])
    assert.ok(Floor.asking('', read(real[k].split('\n'))), k);
});
test('an agent that failed shows what it printed last, not its earlier reply', () => {
  const r = reader(['● Done.', '❯ ', '  ? for shortcuts', 'Error: no space left on device']);
  assert.equal(Floor.lastLine(r.agentText(r.s, 40)), '● Done.');
  r.s.live = false;
  assert.equal(Floor.lastLine(r.agentText(r.s, 40)), 'Error: no space left on device');
});
test('a key that answers an approval without Return starts a new turn', () => {
  for (const key of ['y', 'P', '1', '\x1b[Z']) assert.ok(Floor.picks(key), key);
  for (const key of ['\r', '\x1b', '\x1b[A', 'yes', 'x', ' ']) assert.ok(!Floor.picks(key), key);
  const t = 1e6, row = (v) => [{ key: 'p:codex', id: 'a', k: 'codex', live: true, started: 1, resized: 0, ...v }];
  const first = Floor.attend({}, row({ asked: t, touched: t, burst: t + 100, last: t + 4000 }), { now: t + 17000 });
  assert.equal(first.raised.length, 1);
  // Answered at 20 s with y, three seconds of work, then the next question.
  const again = row({ asked: t + 20000, touched: t + 20000, burst: t + 20100, last: t + 23000 });
  assert.equal(Floor.attend(first.next, again, { now: t + 36000 }).raised.length, 1);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ui/agents.js'), 'utf8');
  assert.match(src, /Floor\.picks\(text\) && Floor\.asking\(/);
});

test('a picked desk comes as close as before on a laptop, and closer on a big window', () => {
  // #80's close-up before the change, for every fit and row count at 1440 x 900 and smaller.
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const old = (fit, rows) => (fit >= 0.72 && rows <= 2 ? fit : Math.max(fit, clamp(fit * 1.3, 0.8, 1.4)));
  for (const [w, h] of [[1440, 900], [1280, 800], [1100, 700], [1920, 900], [1440, 1440], [390, 844], [0, 0]]) {
    assert.equal(Floor.bigWindow(w, h), 1, w + 'x' + h);
    for (let fit = 0.3; fit < 2.4; fit += 0.037)
      for (const rows of [1, 2, 3, 5]) assert.equal(Floor.closeUp(fit, rows, Floor.bigWindow(w, h)), old(fit, rows));
  }
  // Bigger windows: the limits grow with the shorter side, and a readable two-row floor zooms too.
  assert.ok(Math.abs(Floor.bigWindow(2560, 1440) - 1.6) < 1e-9);
  assert.ok(Math.abs(Floor.bigWindow(3440, 1440) - 1.6) < 1e-9);
  assert.ok(Math.abs(Floor.bigWindow(1920, 1080) - 1.2) < 1e-9);
  assert.equal(Floor.wholeFloor(1.126, 2, 1.6), false);
  assert.ok(Math.abs(Floor.closeUp(1.126, 2, 1.6) - 1.126 * 1.3) < 1e-9);
  assert.ok(Math.abs(Floor.closeUp(1.746, 2, 1.6) - 1.4 * 1.6) < 1e-9);
  assert.ok(Floor.closeUp(0.74, 2, 1.2) > 0.74);
  // Never further out than the fit.
  for (let fit = 0.3; fit < 2.4; fit += 0.05) assert.ok(Floor.closeUp(fit, 2, 1.6) >= fit);
});
