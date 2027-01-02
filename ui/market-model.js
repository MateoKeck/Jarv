'use strict';
// All movements are price changes or yield differences. No order functions.
function makeMarket({ isDay, dayKey, shiftDay }) {
  const rates = ['US3M', 'US6M', 'US1Y', 'US2Y', 'US3Y', 'US5Y', 'US7Y', 'US10Y', 'US20Y', 'US30Y'];
  const coins = ['BTC-USD', 'ETH-USD', 'SOL-USD'];
  const initial = [
    'SPY',
    'QQQ',
    'IWM',
    'SOXX',
    'NVDA',
    'AMD',
    'AVGO',
    'MU',
    'TLT',
    'HYG',
    'BTC-USD',
    'ETH-USD',
  ];
  const names = {
    SPY: 'S&P 500 ETF',
    QQQ: 'Nasdaq-100 ETF',
    IWM: 'Russell 2000 ETF',
    SOXX: 'Semiconductor ETF',
    NVDA: 'NVIDIA',
    AMD: 'Advanced Micro Devices',
    AVGO: 'Broadcom',
    MU: 'Micron',
    TLT: 'Long Treasury ETF',
    HYG: 'High yield corporate ETF',
    'BTC-USD': 'Bitcoin',
    'ETH-USD': 'Ethereum',
    'SOL-USD': 'Solana',
  };
  const blank = () => ({ watch: initial.slice(), tape: {}, sheet: '', events: [] });
  const kind = (symbol) => (rates.includes(symbol) ? 'yield' : coins.includes(symbol) ? 'crypto' : 'equity');
  const tradable = (s) =>
    typeof s === 'string' &&
    !rates.includes(s) &&
    (coins.includes(s) || /^[A-Z][A-Z0-9]{0,5}(?:[.-][A-Z]{1,2})?$/.test(s));
  const label = (s) => names[s] || (rates.includes(s) ? 'Treasury ' + s.slice(2) : 'US equity');
  const vendor = { equity: 'Alpha Vantage', yield: 'US Treasury', crypto: 'Coinbase' };
  function points(rows, symbol) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 2000)
      throw Error('Check the observations for ' + symbol + '.');
    const sorted = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2) throw Error('Expected date and value for ' + symbol + '.');
      const [date, value] = row;
      if (
        !isDay(date) ||
        date < '1900-01-01' ||
        !Number.isFinite(value) ||
        (kind(symbol) === 'yield' ? Math.abs(value) > 100 : value < 0.00001 || value > 1e8)
      )
        throw Error('Check the date and value for ' + symbol + '.');
      if (sorted.has(date)) throw Error('More than one ' + symbol + ' reading on ' + date + '.');
      sorted.set(date, value);
    }
    return [...sorted].sort(([a], [b]) => a.localeCompare(b)).slice(-120);
  }
  function validate(state) {
    if (
      !state ||
      !Array.isArray(state.watch) ||
      state.watch.length > 32 ||
      !state.watch.includes('SPY') ||
      state.watch.some((s) => !tradable(s)) ||
      new Set(state.watch).size !== state.watch.length ||
      !state.tape ||
      Array.isArray(state.tape) ||
      typeof state.tape !== 'object'
    )
      throw Error('Invalid market watchlist.');
    const watch = state.watch.slice(),
      tape = {};
    for (const [s, series] of Object.entries(state.tape)) {
      if (!watch.includes(s) && !rates.includes(s)) throw Error('Unknown market symbol.');
      if (!series || !['Manual', vendor[kind(s)]].includes(series.via)) throw Error('Unknown market source.');
      tape[s] = { points: points(series.points, s), via: series.via };
    }
    const sheet = state.sheet ?? '';
    if (typeof sheet !== 'string' || sheet.length > 12000) throw Error('Invalid call notes.');
    return { watch, tape, sheet, events: catalysts(state.events ?? []) };
  }
  function catalysts(list) {
    const seen = new Set();
    if (!Array.isArray(list) || list.length > 150) throw Error('Keep up to 150 market events.');
    return list
      .map((row) => {
        if (!row) throw Error('Missing market event.');
        const { id, day, symbol, title, notes, brief } = row;
        if (
          typeof id !== 'string' ||
          !/^x[0-9a-f]{24}$/.test(id) ||
          seen.has(id) ||
          !isDay(day) ||
          day < '1900-01-01' ||
          (symbol !== '' && !tradable(symbol) && !rates.includes(symbol)) ||
          typeof title !== 'string' ||
          !title.trim() ||
          title.length > 140 ||
          typeof notes !== 'string' ||
          notes.length > 3000 ||
          typeof brief !== 'boolean'
        )
          throw Error('Check the event title, date, symbol and notes.');
        seen.add(id);
        return { id, day, symbol, title: title.trim(), notes, brief };
      })
      .sort((a, b) => a.day.localeCompare(b.day));
  }
  function apply(state, incoming, via, maxDay = dayKey()) {
    // Build the full change in memory before replacing any observations.
    const tape = { ...state.tape };
    for (const [s, entries] of Object.entries(incoming)) {
      if (!state.watch.includes(s) && !rates.includes(s))
        throw Error('Add ' + s + ' to your watchlist first.');
      if (via !== 'Manual' && via !== vendor[kind(s)]) throw Error('Incompatible source for ' + s + '.');
      const next = points(entries, s);
      if (next.at(-1)[0] > maxDay) throw Error('Observation dates cannot be in the future.');
      const old = state.tape[s];
      // A feed switch never splices differently priced series together.
      const combined = new Map(old?.via === via ? old.points : []);
      for (const [d, v] of next) combined.set(d, v);
      tape[s] = { points: points([...combined], s), via };
    }
    return { ...state, tape };
  }
  function manual(text) {
    if (typeof text !== 'string' || text.length > 200000) throw Error('Paste up to 200,000 characters.');
    const list = text.trim().split(/\r?\n/),
      data = {};
    for (const [i, line] of list.entries()) {
      if (!line.trim()) continue;
      const cols = line
        .trim()
        .split(/[,\t]/)
        .map((s) => s.trim());
      const [name, date, num] = cols,
        s = name.toUpperCase();
      if (i === 0 && /^(symbol|ticker)$/i.test(name) && date?.toLowerCase() === 'date') continue;
      if (
        cols.length !== 3 ||
        !(tradable(s) || rates.includes(s)) ||
        !isDay(date) ||
        !/^[+-]?\d+(\.\d+)?$/.test(num)
      )
        throw Error(
          'Check line ' + (i + 1) + '. Use symbol, YYYY-MM-DD, number. Leave out thousands separators.'
        );
      (data[s] ??= []).push([date, Number(num)]);
    }
    if (!Object.keys(data).length) throw Error('Paste at least one dated observation.');
    return data;
  }
  function move(tape, s, horizon = 1) {
    const series = tape[s],
      recent = series?.points.at(-1);
    if (!recent) return null;
    const prior = series.points.at(-(1 + horizon));
    return {
      end: recent[0],
      last: recent[1],
      start: prior?.[0],
      via: series.via,
      delta: !prior
        ? null
        : kind(s) === 'yield'
          ? 100 * (recent[1] - prior[1])
          : 100 * (recent[1] / prior[1] - 1),
    };
  }
  // Round values for a chart axis: steps of 1, 2 or 5, up to five of them.
  function ticks(lo, hi) {
    if (!(hi > lo)) return [];
    const rough = (hi - lo) / 4,
      ten = 10 ** Math.floor(Math.log10(rough)),
      step = [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= rough * 0.999),
      out = [];
    for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
    return out;
  }
  function excess(tape, s, horizon = 1, benchmark = 'SPY') {
    if (kind(s) !== 'equity' || kind(benchmark) !== 'equity' || s === benchmark) return null;
    const a = move(tape, s, horizon),
      b = move(tape, benchmark, horizon);
    if (!a?.start || a.start !== b?.start || a.end !== b.end || a.via !== b.via) return null;
    return a.delta - b.delta;
  }
  function relative(state, horizon) {
    return state.watch
      .map((s) => ({ s, pp: excess(state.tape, s, horizon) }))
      .filter((item) => Number.isFinite(item.pp))
      .sort((a, b) => b.pp - a.pp || a.s.localeCompare(b.s));
  }
  function spread(tape, short, long, horizon = 1) {
    const a = move(tape, short, horizon),
      b = move(tape, long, horizon);
    if (!a || !b || a.end !== b.end || a.via !== b.via) return null;
    const paired = a.start && a.start === b.start;
    return {
      end: b.end,
      last: 100 * (b.last - a.last),
      start: paired ? b.start : undefined,
      delta: paired ? b.delta - a.delta : null,
      via: b.via,
    };
  }
  function example() {
    // Fixed historical labels with fictional values. Never persisted or exported.
    const state = blank();
    const bases = [
      566, 480, 201, 210, 132, 114, 223, 96, 92, 79, 82000, 2650, 4.35, 4.22, 4.06, 3.92, 3.87, 4, 4.14, 4.32,
      4.53, 4.48,
    ];
    for (const [i, s] of [...initial, ...rates].entries()) {
      let d = '2025-03-28',
        rows = [];
      for (let n = 0; n < 80 && rows.length < 52; n++, d = shiftDay(d, -1)) {
        if (kind(s) !== 'crypto' && [0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue;
        const t = 52 - rows.length;
        const a = Math.sin(t * (0.26 + i * 0.023) + i * 0.84),
          b = Math.cos(t * 2.456 + i),
          c = Math.cos(t * 0.11 + i);
        const v =
          kind(s) === 'yield'
            ? bases[i] + a * 0.06 + b * 0.011
            : bases[i] * (1 + 0.021 * a + 0.006 * b + 0.014 * c + ((i % 2 === 0 ? 1.4 : -0.74) * t) / 1000);
        rows.unshift([d, Math.round(v * 100) / 100]);
      }
      state.tape[s] = { points: rows, via: 'Simulation' };
    }
    return state;
  }
  return {
    rates,
    coins,
    kind,
    label,
    tradable,
    vendor,
    blank,
    validate,
    apply,
    manual,
    move,
    ticks,
    spread,
    excess,
    relative,
    catalysts,
    example,
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeMarket;
