'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.crypto ??= require('node:crypto').webcrypto;
const { Market: m, readState, fresh, daysEnding } = require('../ui/model.js');
const { coinCloses } = require('../ui/market-feeds.js');
const end = '2025-06-03',
  start = '2025-06-02';
const price = (first, last, via = 'Manual', day = start) => ({
  via,
  points: [
    [day, first],
    [end, last],
  ],
});
const near = (actual, want) => assert.ok(Number.isFinite(actual) && Math.abs(actual - want) < 1e-8);

test('Older desktops upgrade without saving simulated readings', () => {
  const desktop = fresh();
  delete desktop.markets;
  assert.deepEqual(readState(desktop).markets, m.blank());
  assert.throws(() => m.validate(m.example()), /source/);
  assert.throws(() => m.validate({ ...m.blank(), watch: ['AMD'] }));
  assert.throws(() => m.validate({ ...m.blank(), watch: ['SPY', 'SPY'] }));
});
test('Spreadsheet import checks the whole selection before applying changes', () => {
  const a = m.blank();
  const rows = m.manual('Ticker,Date,Close\nAMD,' + end + ',202.10\nUS2Y\t' + start + '\t-0.01');
  const b = m.apply(a, rows, 'Manual', end);
  assert.deepEqual(b.tape.US2Y.points, [[start, -0.01]]);
  assert.deepEqual(a.tape, {});
  for (const text of ['SPY,2025-06-31,9', 'SPY,2025-04-13,2,011', '__proto__,2025-06-02,20'])
    assert.throws(() => m.manual(text));
  for (const data of [
    { AMD: [[end, 101]], SPY: [[end, 0]] },
    { AMD: [[end, NaN]] },
    { US2Y: [['2025-06-04', 4]] },
    {
      AMD: [
        [end, 1],
        [end, 2],
      ],
    },
  ])
    assert.throws(() => m.apply(b, data, 'Manual', end));
  assert.equal(m.move(b.tape, 'AMD').last, 202.1);
});
test('One provider updates matching dates. A switch replaces the series', () => {
  const prices = daysEnding(end, 128).map((d, i) => [d, 100 + i]);
  const a = m.apply(m.blank(), { SPY: prices }, 'Manual', end);
  const b = m.apply(a, { SPY: [[end, 422]] }, 'Manual', end);
  assert.equal(b.tape.SPY.points.length, 120);
  assert.equal(b.tape.SPY.points.at(-1)[1], 422);
  const c = m.apply(b, { SPY: [[end, 466]] }, 'Alpha Vantage', end);
  assert.equal(c.tape.SPY.points.length, 1);
  assert.equal(m.move(c.tape, 'SPY').delta, null);
  assert.throws(() => m.apply(b, { SPY: [[end, 2]] }, 'Coinbase', end));
});
test('Ranking excludes unmatched starts, ends, providers and non-equities', () => {
  const state = m.blank();
  state.tape = {
    SPY: price(100, 102),
    SOXX: price(50, 52.5),
    AMD: price(100, 99),
    'BTC-USD': price(100, 150),
    NVDA: price(100, 101, 'Manual', '2025-05-30'),
    QQQ: price(140, 145, 'Alpha Vantage'),
    HYG: price(98, 99),
  };
  state.tape.HYG.points[1][0] = '2025-06-04';
  const diff = m.relative(state, 1);
  assert.deepEqual(
    diff.map((item) => item.s),
    ['SOXX', 'AMD']
  );
  near(diff[0].pp, 3);
  near(diff[1].pp, -3);
  assert.equal(m.relative(state, 5).length, 0);
});
test('An inverted curve and its change are in bp. Endpoints must align', () => {
  const tape = { US10Y: price(4.11, 4.12), US2Y: price(4.15, 4.19) };
  const curve = () => m.spread(tape, 'US2Y', 'US10Y');
  near(curve().last, -7);
  near(curve().delta, -3);
  tape.US2Y.points.shift();
  assert.equal(curve().delta, null);
  tape.US2Y.via = 'US Treasury';
  assert.equal(curve(), null);
});
test('Current UTC candle is excluded until it closes', () => {
  const midnight = Date.parse(end + 'T00:00:00Z');
  const prior = midnight / 1000 - 86400;
  const bars = [
    [midnight / 1000, 95, 106, 101, 104, 10],
    [prior, 90, 105, 102, 103, 9],
  ];
  assert.deepEqual(coinCloses(bars, midnight - 1), []);
  assert.deepEqual(coinCloses(bars, midnight), [[start, 103]]);
  assert.throws(() => coinCloses([[prior + 1, 98, 100, 99, 99, 1]], midnight));
});
test('Personal catalysts, visibility and notes survive validated restore', () => {
  const e = {
    id: 'x' + '1'.repeat(24),
    day: end,
    symbol: '',
    title: 'Event',
    notes: 'Check date',
    brief: false,
  };
  const a = { ...m.blank(), events: [e], sheet: 'A question.' };
  assert.deepEqual(m.validate(a), a);
  assert.throws(() => m.catalysts([e, e]));
  assert.throws(() => m.catalysts([{ ...e, brief: 'yes' }]));
});

test('chart levels are round, in range and never more than six', () => {
  const { Market } = require('../ui/model.js');
  assert.deepEqual(Market.ticks(128, 143), [130, 135, 140]);
  assert.deepEqual(Market.ticks(3.87, 4.56), [4, 4.2, 4.4]);
  assert.deepEqual(Market.ticks(0, 11500), [0, 5000, 10000]);
  assert.deepEqual(Market.ticks(5, 5), []);
  for (const [lo, hi] of [[0.00012, 0.00019], [-3, 7], [88000, 91234], [0, 1.12], [0.1, 0.4]]) {
    const t = Market.ticks(lo, hi);
    assert.ok(t.length >= 2 && t.length <= 6, lo + ' ' + hi + ': ' + t);
    assert.ok(t.every((v) => v >= lo - 1e-9 && v <= hi + 1e-9));
  }
});
