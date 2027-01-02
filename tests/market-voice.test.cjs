'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { Market, parseCommand } = require('../ui/model.js');
const context = vm.createContext({ Market, displayDay: (day) => day });
for (const script of ['markets', 'call-sheet']) {
  const file = require.resolve('../ui/' + script + '.js');
  vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
}
const first = '2025-01-02',
  last = '2025-01-03';
const moves = (v) => [
  [first, 100],
  [last, v],
];
function reply(desk, text) {
  const c = parseCommand(text);
  assert.equal(c.kind, 'market');
  return context.marketAnswer(desk, c);
}
test('the market brief reads dated observations and skips notes and simulations', () => {
  const prompt = 'Hey Jarvis, read my market brief.';
  assert.match(reply(Market.blank(), prompt).message, /no saved readings/);
  assert.match(reply(Market.example(), prompt).message, /only reads saved observations/);
  const real = Market.apply(Market.blank(), { SPY: moves(105) }, 'Manual', last);
  real.sheet = 'Private note';
  const { message } = reply(real, prompt);
  assert.match(message, /No live quotes/);
  assert.match(message, /2025-01-02 → 2025-01-03 · Manual/);
  assert.match(message, /^SPY \$105\.00 \(\+5\.00%\)$/m);
  assert.doesNotMatch(message, /Private note/);
  assert.equal(parseCommand('Open Market Desk').kind, 'open');
  assert.equal(parseCommand('Open my daily brief').kind, 'priorities');
});
test('comparisons need both dates and a shared source', () => {
  const q = 'How did NVIDIA do versus SPY?';
  const data = { SPY: moves(101), NVDA: moves(105) };
  const d = Market.apply(Market.blank(), data, 'Manual', last);
  const a = reply(d, q);
  assert.equal(a.symbol, 'NVDA');
  assert.ok(a.message.includes('+4.00 pp'));
  assert.equal(reply(d, 'Compare NVDA to SPY.').message, a.message);
  d.tape.SPY.via = 'Alpha Vantage';
  assert.match(reply(d, q).message, /Cannot compare/);
  d.tape.SPY.via = 'Manual';
  d.tape.SPY.points[0][0] = '2024-12-31';
  assert.match(reply(d, q).message, /Cannot compare/);
});
test('two tickers compare directly and a missing one says so', () => {
  const d = Market.apply(Market.blank(), { NVDA: moves(105), AMD: moves(102) }, 'Manual', last);
  assert.ok(reply(d, 'yo nvda vs amd').message.includes('Versus AMD · +3.00 pp'));
  assert.match(reply(d, 'compare nvidia to tesla').message, /TSLA isn’t on your watchlist/);
  assert.match(reply(d, 'compare nvidia to the s&p').message, /match SPY’s dates/);
});
test('Treasury, share class and crypto questions resolve the intended instrument', () => {
  const desk = Market.blank();
  desk.watch.push('BRK.B', 'BTC');
  const d = Market.apply(
    desk,
    {
      US10Y: [
        [first, 3.5],
        [last, 3.4],
      ],
      'BTC-USD': [[last, 3]],
    },
    'Manual',
    last
  );
  const yieldReply = reply(d, 'What is the ten-year Treasury yield?');
  assert.equal(yieldReply.symbol, 'US10Y');
  assert.ok(yieldReply.message.includes('−10.0 bp'));
  assert.equal(reply(d, 'Quote $BRK.B.').symbol, 'BRK.B');
  assert.equal(reply(d, 'Quote BTC').symbol, 'BTC');
  const bitcoin = reply(d, "What's the price of Bitcoin?");
  assert.equal(bitcoin.symbol, 'BTC-USD');
  assert.match(bitcoin.message, /Only one observation/);
  assert.equal(reply(d, 'Quote missing').symbol, undefined);
});
