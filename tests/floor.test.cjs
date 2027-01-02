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
  assert.equal(long.check, true);
  assert.equal(long.label, 'Quiet 2m · check terminal');
  assert.equal(long.short, 'Quiet · 2m');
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
  assert.equal(desks[jarv.id + ':aux'].check, true);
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

test('a phone floor stacks one pod per line, and the default layout is unchanged', () => {
  const many = Array.from({ length: 4 }, (_, i) => ({
    id: 'x' + String(i).padStart(24, '0'),
    name: 'W' + i,
    hue: i,
  }));
  const table = { [many[3].id + ':shell']: { live: true, last: now - 100, started: now - 9000 } };
  const wide = Floor.plan(many, lookupFrom(table), { now });
  // Leaving cols out (or passing 0) keeps the layout the floor always had: two pods per line here.
  assert.deepEqual(Floor.plan(many, lookupFrom(table), { now, cols: 0 }), wide);
  assert.equal(new Set(wide.rows.map((r) => r.y)).size, 2);
  const tall = Floor.plan(many, lookupFrom(table), { now, cols: 1 });
  // One pod per line, first workspace in front, every pod centered on the same axis.
  assert.deepEqual(
    tall.rows.map((r) => r.id),
    many.map((p) => p.id)
  );
  assert.equal(new Set(tall.rows.map((r) => r.y)).size, 4);
  assert.ok(tall.rows.every((r, i) => !i || r.y < tall.rows[i - 1].y));
  assert.ok(tall.width < wide.width && tall.depth > wide.depth);
  for (const r of tall.rows) {
    const xs = r.desks.map((d) => d.x);
    assert.equal(Math.min(...xs) + Math.max(...xs), tall.width, r.name);
  }
  // Same desks, states and keys either way; only their places differ.
  const strip = (l) => l.rows.flatMap((r) => r.desks.map(({ x, y, ...d }) => d));
  assert.deepEqual(strip(tall), strip(wide));
  // More columns than pods never leaves an empty column.
  assert.deepEqual(
    Floor.plan(many.slice(0, 1), lookupFrom({}), { now, cols: 3 }),
    Floor.plan(many.slice(0, 1), lookupFrom({}), { now })
  );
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
      assert.ok(!state.check);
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

test('the room and close-up limits grow with a big view and stay put at laptop sizes', () => {
  // At or below the 1180 x 630 reference view the limits are the old fixed ones.
  for (const [w, h] of [
    [1178, 628],
    [826, 628],
    [900, 480],
    [0, 0],
  ])
    assert.equal(Floor.roomMax(w, h), 1.1);
  // A big view raises the limit with its shorter side, relative to the reference.
  assert.ok(Math.abs(Floor.roomMax(3046, 1091) - 1.1 * (1091 / 630)) < 1e-9);
  assert.ok(Math.abs(Floor.roomMax(2400, 700) - 1.1 * (700 / 630)) < 1e-9);
  assert.ok(Math.abs(Floor.roomMax(1400, 2000) - 1.1 * (1400 / 1180)) < 1e-9);
  // Close-up at the reference size: what the floor always did.
  const old = (fit, pod, w) => {
    const most = Math.max(fit * 1.6, Math.min(fit * 2.6, 1.2)),
      podFit = (w * 0.82) / pod;
    return Math.min(Math.max(podFit, Math.min(fit * 1.6, podFit)), most);
  };
  for (const fit of [0.3, 0.46, 0.7, 1.1])
    for (const pod of [424, 624, 1024])
      assert.ok(Math.abs(Floor.closeUp(fit, pod, 826, 628) - old(fit, pod, 826)) < 1e-9);
  // A big view: the same close-up as on a laptop, scaled with the view.
  const big = 1091 / 630;
  assert.ok(Math.abs(Floor.closeUp(1.1 * big, 424, 2694, 1091) - 1.6 * 1.1 * big) < 1e-9);
  assert.ok(Floor.closeUp(0.6 * big, 624, 2694, 1091) > Floor.closeUp(0.6 * big, 624, 2694, 628));
  // Never past what frames the pod, and never below 1.6x the fit when the pod allows it.
  assert.equal(Floor.closeUp(1, 2000, 1000, 600), (1000 * 0.82) / 2000);
  assert.ok(Floor.closeUp(0.4, 424, 3000, 1000) >= 0.4 * 1.6);
});
