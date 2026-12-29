'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { Market } = require('../ui/model.js');
const context = vm.createContext({ Market });
const file = require.resolve('../ui/practice-call.js');
vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
const { callFacts } = context;
const start = '2025-01-02',
  end = '2025-01-03';
const prices = (close) => [
  [start, 100],
  [end, close],
];
const sample = () =>
  Market.apply(
    Market.blank(),
    {
      SPY: prices(101),
      SOXX: prices(105),
      NVDA: prices(103),
    },
    'Manual',
    end
  );

test('a practice call can lead SPY and lag the sector over the same interval', () => {
  const state = sample();
  state.sheet = 'Private call notes';
  const old = JSON.stringify(state);
  const facts = callFacts(state, 'NVDA', 'SOXX', 1);
  assert.equal(facts.source, 'Manual');
  assert.equal(facts.start, start);
  assert.equal(facts.end, end);
  const display = Array.from(facts.rows, (r) => [r.label, r.value.toFixed(2), r.unit]);
  assert.deepEqual(display, [
    ['NVDA', '3.00', '%'],
    ['vs SPY', '2.00', 'pp'],
    ['vs SOXX', '-2.00', 'pp'],
  ]);
  assert.equal(JSON.stringify(state), old);
  assert.doesNotMatch(JSON.stringify(facts), /Private call notes/);
});

test('each benchmark must independently match both dates and the source', () => {
  for (const [symbol, unaffected, expected] of [
    ['SPY', 'SOXX', '-2.00'],
    ['SOXX', 'SPY', '2.00'],
  ]) {
    for (const defect of ['start', 'end', 'source', 'missing']) {
      const data = sample();
      const series = data.tape[symbol];
      if (defect === 'start') series.points[0][0] = '2024-12-31';
      if (defect === 'end') series.points[1][0] = '2025-01-06';
      if (defect === 'source') series.via = 'Alpha Vantage';
      if (defect === 'missing') delete data.tape[symbol];
      const { rows } = callFacts(data, 'NVDA', 'SOXX', 1);
      const values = new Map(rows.map((r) => [r.label, r.value]));
      const label = symbol + ' ' + defect;
      assert.equal(values.get('vs ' + symbol), null, label);
      assert.equal(values.get('vs ' + unaffected)?.toFixed(2), expected, label);
      assert.equal(values.get('NVDA')?.toFixed(2), '3.00', label);
    }
  }
});

test('skip duplicate, non-equity and unlisted comparisons and insufficient history', () => {
  const data = sample();
  for (const other of ['', 'NVDA', 'SPY', 'BTC-USD', 'US10Y', 'OTHER']) {
    const facts = callFacts(data, 'NVDA', other, 1);
    assert.equal(facts.rows.length, 2, other);
    assert.equal(facts.rows[1].label, 'vs SPY');
  }
  assert.equal(callFacts(data, 'SPY', '', 1).rows.length, 1);
  assert.equal(callFacts(data, 'NVDA', 'SOXX', 5), null);
  assert.equal(callFacts(Market.example(), 'BTC-USD', 'SOXX', 1), null);
  assert.equal(callFacts(Market.example(), 'NVDA', 'SOXX', 5).source, 'Simulation');
});
