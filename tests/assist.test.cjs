'use strict';
// The attention queue across Jarv: roster order, sidebar counts, catch-up lines and the
// "while you were away" filter. Output timing and exit codes only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
global.crypto ??= webcrypto;
const m = require('../ui/model.js');
const { Floor } = m;
const now = 1_800_000_000_000;
const clock = (t) => 'T' + Math.round((now - t) / 60000);

// A night of sessions in three workspaces.
const night = [
  // Still working in Daybook.
  [
    'day:claude',
    {
      live: true,
      started: now - 7 * 3600000,
      burst: now - 3600000,
      last: now - 500,
      seen: now - 8 * 3600000,
    },
  ],
  // Went quiet at 3:12 after 48 minutes of output, never read.
  [
    'jarv:codex',
    {
      live: true,
      started: now - 6 * 3600000,
      burst: now - 5 * 3600000 - 48 * 60000,
      last: now - 5 * 3600000,
      seen: now - 6 * 3600000,
    },
  ],
  // CodeRabbit failed two hours ago.
  [
    'sales:coderabbit',
    { live: false, started: now - 3 * 3600000, stopped: now - 2 * 3600000, exit: 1, seen: now - 4 * 3600000 },
  ],
  // A quiet session Mateo already read.
  [
    'jarv:claude',
    { live: true, started: now - 600000, burst: now - 300000, last: now - 120000, seen: now - 1000 },
  ],
  // Ended cleanly and seen.
  ['day:codex', { live: false, started: now - 900000, stopped: now - 60000, exit: 0, seen: now - 1000 }],
];

test('roster: the queue comes first in queue order, then the rest by start time', () => {
  const rows = Floor.roster(night, now);
  assert.deepEqual(
    rows.map((r) => [r.key, r.need || r.state]),
    [
      ['sales:coderabbit', 'failed'],
      ['jarv:codex', 'unread'],
      ['day:claude', 'working'],
      ['day:codex', 'ended'],
      ['jarv:claude', 'quiet'],
    ]
  );
  const codex = rows[1];
  assert.equal(codex.short, 'New output');
  assert.equal(codex.at, now - 5 * 3600000);
  assert.equal(codex.ran, 48 * 60000);
  // A blip is not "work".
  assert.equal(rows.find((r) => r.key === 'jarv:claude').ran, 180000);
  assert.equal(
    Floor.roster(
      [['a:claude', { live: true, started: now - 9000, burst: now - 4000, last: now - 3000 }]],
      now
    )[0].ran,
    0
  );
  // Missing sessions are skipped, and an empty list stays empty.
  assert.deepEqual(Floor.roster([['x:codex', undefined]], now), []);
  assert.deepEqual(Floor.roster([], now), []);
});

test('roster: order among sessions that need nothing is stable while output comes and goes', () => {
  const a = [
    'p:claude',
    { live: true, started: now - 50000, burst: now - 40000, last: now - 100, seen: now },
  ];
  const b = ['p:codex', { live: true, started: now - 90000, burst: now - 40000, last: now - 100, seen: now }];
  const first = Floor.roster([a, b], now).map((r) => r.key);
  // Both quiet now: the order doesn't flip with the last output time.
  const later = Floor.roster([a, b], now + 10000).map((r) => r.key);
  assert.deepEqual(first, ['p:codex', 'p:claude']);
  assert.deepEqual(later, first);
});

test('roster: an agent switching between working and quiet never reorders the list', () => {
  const at = (last) => ({ live: true, started: 0, burst: last - 1000, last, seen: now });
  const a = (last) => ['p:claude', { ...at(last), started: now - 50000 }],
    b = (last) => ['p:codex', { ...at(last), started: now - 90000 }];
  const order = (rows) => rows.map((r) => r.key + '/' + r.state);
  // Claude working and Codex quiet, then the other way round.
  assert.deepEqual(order(Floor.roster([a(now - 100), b(now - 20000)], now)), [
    'p:codex/quiet',
    'p:claude/working',
  ]);
  assert.deepEqual(order(Floor.roster([a(now - 20000), b(now - 100)], now)), [
    'p:codex/working',
    'p:claude/quiet',
  ]);
});

test('needCounts: totals per workspace for the sidebar', () => {
  const q = Floor.queue(night, now);
  assert.deepEqual(Floor.needCounts(q), { total: 2, by: { sales: 1, jarv: 1 } });
  assert.deepEqual(Floor.needCounts([]), { total: 0, by: {} });
});

test('newSince: only what happened after Mateo left counts as news', () => {
  const q = Floor.queue(night, now);
  // Left 3 hours ago: CodeRabbit failed while he was gone; Codex went quiet before he left.
  assert.deepEqual(
    Floor.newSince(q, now - 3 * 3600000).map((v) => v.key),
    ['sales:coderabbit']
  );
  assert.deepEqual(Floor.newSince(q, now - 6 * 3600000).length, 2);
  assert.deepEqual(Floor.newSince(q, now), []);
  // A paste he made before leaving is not news.
  const pasted = [['p:codex', { live: true, pasted: now - 600000, last: now - 600000, seen: now - 600000 }]];
  assert.equal(Floor.queue(pasted, now)[0].need, 'pasted');
  assert.deepEqual(Floor.newSince(Floor.queue(pasted, now), now - 300000), []);
});

test('headline and statusLine: short catch-up lines with clock times for long waits', () => {
  const rows = Floor.roster(night, now);
  assert.equal(Floor.headline(rows), '2 agents need you · 3 running');
  assert.equal(Floor.headline(rows.slice(2)), 'Nothing needs you · 2 running');
  assert.equal(Floor.headline(rows.slice(1, 2)), '1 agent needs you · 1 running');
  const line = (key) =>
    Floor.statusLine(
      rows.find((r) => r.key === key),
      clock,
      now
    );
  assert.equal(line('sales:coderabbit'), 'Exit 1 at T120 · unread');
  assert.equal(line('jarv:codex'), 'New output · quiet since T300 · worked 48m');
  assert.equal(line('day:claude'), 'Working · running 7h 0m');
  assert.equal(line('jarv:claude'), 'Quiet 2m · check terminal · worked 3m');
  assert.equal(line('day:codex'), 'Ended · 1m ago · exit 0');
  // Recent events keep relative times.
  const fresh = Floor.roster(
    [['p:codex', { live: false, started: now - 900000, stopped: now - 240000, exit: 0, seen: now - 300000 }]],
    now
  )[0];
  assert.equal(Floor.statusLine(fresh, clock, now), 'Ended · 4m ago · unread');
  // A paste keeps its reminder.
  const paste = Floor.roster(
    [['p:claude', { live: true, pasted: now - 45000, last: now - 45000, seen: now - 45000 }]],
    now
  )[0];
  assert.equal(Floor.statusLine(paste, clock, now), 'Pasted 45s ago · Return not pressed');
});

test('digest: needs one per line, the rest grouped so a busy night stays short', () => {
  const name = (key) => key.replace(':', '/');
  assert.deepEqual(Floor.digest(Floor.roster(night, now), name, clock, now), [
    '2 agents need you · 3 running',
    'sales/coderabbit · Exit 1 at T120 · unread',
    'jarv/codex · New output · quiet since T300 · worked 48m',
    'day/claude · Working · running 7h 0m',
    'jarv/claude · Quiet 2m · check terminal · worked 3m',
    'day/codex · Ended · 1m ago · exit 0',
  ]);
  const busy = ['a', 'b', 'c', 'd', 'e', 'f'].map((w, i) => [
    w + ':codex',
    { live: true, started: now - 60000 + i, burst: now - 50000, last: now - 100, seen: now },
  ]);
  assert.deepEqual(Floor.digest(Floor.roster(busy, now), name, clock, now), [
    'Nothing needs you · 6 running',
    'Working · a/codex, b/codex, c/codex, d/codex and 2 more',
  ]);
  // More needs than fit: the rest are counted, not dropped silently.
  const many = busy.map(([k, s]) => [k, { ...s, live: false, stopped: now - 1000, exit: 2, seen: 0 }]);
  const lines = Floor.digest(Floor.roster(many, now), name, clock, now, 4);
  assert.equal(lines[0], '6 agents need you · 0 running');
  assert.equal(lines.length, 6);
  assert.equal(lines[5], 'And 2 more need you.');
});

test('catch-up text describes output only, never an approval or a wait', () => {
  const rows = Floor.roster(night, now);
  for (const r of rows) {
    assert.doesNotMatch(r.label + r.short + Floor.statusLine(r, clock, now), /approv|waiting|thinking/i);
  }
});

test('catch-up phrasings route to the agent roster without stealing other commands', () => {
  for (const q of [
    'What did I miss?',
    'catch me up',
    'What happened overnight?',
    'what happened while I was away',
    'What did my agents do overnight?',
    'what did the agents do',
    'Jarvis, what happened last night?',
  ])
    assert.equal(m.parseCommand(q).kind, 'agents', q);
  assert.equal(m.parseCommand('What needs me?').kind, 'nextAgent');
  assert.equal(m.parseCommand("what's next").kind, 'brief');
  assert.equal(m.parseCommand('what happened to NVIDIA').kind, 'ask');
  assert.equal(m.parseCommand('catch me up on the news').kind, 'ask');
});

test('catch-up times older than 20 hours carry their day', () => {
  const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const row = {
    key: 'a:codex',
    need: 'unread',
    label: 'New output · quiet 30h',
    state: 'quiet',
    at: now - 30 * 3600000,
    ran: 0,
  };
  assert.match(
    Floor.statusLine(row, clock, now),
    /^New output · quiet since (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/
  );
  assert.match(
    Floor.statusLine({ ...row, at: now - 2 * 3600000 }, clock, now),
    /^New output · quiet since \d/
  );
});
