'use strict';
// The draft only quotes dated observations. No model invents a reason for a move.
function marketRecap(state, horizon) {
  const tape = state.tape,
    lines = ['Market observations · ' + horizon + (horizon === 1 ? ' interval' : ' intervals')];
  // Dates most readings share go in the heading. A line shows its own only when it differs.
  const range = (p) => (p.start ? marketDay(p.start) + ' → ' : '') + marketDay(p.end) + ' · ' + p.via;
  const dated = [];
  const add = (text, p) => dated.push([lines.push(text) - 1, range(p)]);
  function asset(s) {
    const p = Market.move(tape, s, horizon);
    if (!p) return;
    const delta = p.start
      ? signedMove(p.delta, Market.kind(s) === 'yield' ? 'bp' : '%')
      : 'change unavailable';
    add(s + ' ' + marketValue(s, p.last) + ' (' + delta + ')', p);
  }
  asset('SPY');
  const ranked = Market.relative(state, horizon);
  if (ranked.length) {
    const lead = ranked[0],
      lag = ranked.at(-1);
    const points = (p) => p.s + ' ' + signedMove(p.pp, 'pp');
    lines.push(
      'Versus SPY over the same dates · ' +
        (ranked.length === 1
          ? points(lead)
          : ranked.length + ' aligned tickers · Highest ' + points(lead) + ' · Lowest ' + points(lag))
    );
  }
  for (const s of ['SOXX', 'TLT', 'HYG', 'US2Y', 'US10Y']) asset(s);
  const slope = Market.spread(tape, 'US2Y', 'US10Y', horizon);
  if (slope) {
    const change = Number(slope.delta?.toFixed(1));
    add(
      '10Y − 2Y ' +
        signedMove(slope.last, 'bp') +
        (slope.start
          ? ' · Slope ' +
            (change === 0
              ? 'unchanged'
              : (change > 0 ? 'steepened' : 'flattened') + ' by ' + numberText(Math.abs(change), 1) + ' bp')
          : ' · Change unavailable'),
      slope
    );
  }
  state.watch.filter((s) => Market.kind(s) === 'crypto').forEach(asset);
  if (lines.length === 1)
    state.watch
      .filter((s) => tape[s])
      .slice(0, 5)
      .forEach(asset);
  const tally = {};
  for (const [, r] of dated) tally[r] = (tally[r] || 0) + 1;
  const shared = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
  for (const [i, r] of dated) if (r !== shared) lines[i] += ' · ' + r;
  if (lines.length === 1)
    lines.push(
      'No benchmark, stock or crypto observations to compare. Check the yield curve for individual maturities.'
    );
  if (shared) lines.splice(1, 0, shared);
  lines.push(
    'Raw USD price changes exclude dividends and split adjustments. pp = percentage points. bp = basis points.'
  );
  return lines.join('\n');
}
// Read only daily observations. The Jarvis reply excludes the call sheet,
// catalyst notes and the simulation, even if that view is open.
function marketAnswer(state, command) {
  if (Object.values(state.tape).some((series) => series.via === 'Simulation'))
    return { message: 'Jarvis only reads saved observations. Switch to your own desk and add readings.' };
  const symbols = [...state.watch, ...Market.rates];
  const q = command.body.trim().replace(/^\$/, '').toUpperCase();
  if (!q) {
    if (!Object.keys(state.tape).length)
      return { message: 'Your desk has no saved readings yet. Open Data sources to add them.' };
    return { message: 'Saved data · No live quotes\n\n' + marketRecap(state, 1) };
  }
  // An exact ticker always wins over a company name or crypto shorthand.
  const find = (q) =>
    symbols.includes(q)
      ? q
      : symbols.find(
          (s) =>
            (Market.label(s) !== 'US equity' && Market.label(s).toUpperCase() === q) ||
            (Market.kind(s) === 'crypto' && s === q + '-USD')
        );
  const symbol = find(q);
  if (!symbol) return { message: 'Try a ticker on your watchlist or a Treasury maturity such as US10Y.' };
  const p = Market.move(state.tape, symbol);
  if (!p) return { symbol, message: 'No saved readings for ' + symbol + '. Open Data sources to add them.' };
  const kind = Market.kind(symbol);
  const lines = [
    symbol + ' · ' + marketValue(symbol, p.last) + ' on ' + marketDay(p.end),
    'Saved ' + (kind === 'yield' ? 'yield' : 'price') + ' · ' + p.via + ' · No live quotes',
    p.start
      ? signedMove(p.delta, kind === 'yield' ? 'bp' : '%') + ' since ' + marketDay(p.start)
      : 'Only one observation. Change unavailable.',
  ];
  if (command.compare) {
    const other = command.against ? find(command.against) : 'SPY',
      pp = other ? Market.excess(state.tape, symbol, 1, other) : null;
    if (!other) lines.push('Cannot compare. ' + command.against + ' isn’t on your watchlist.');
    else if (kind !== 'equity' || Market.kind(other) !== 'equity' || symbol === other) lines.push('Choose another stock or ETF to compare with ' + other + '.');
    else if (pp === null) lines.push('Cannot compare. Both observations must match ' + other + '’s dates and source.');
    else lines.push('Versus ' + other + ' · ' + signedMove(pp, 'pp') + ' (percentage points)');
  }
  if (kind === 'equity') lines.push('Prices are unadjusted for splits and dividends.');
  return { symbol, message: lines.join('\n') };
}
function openSavedMarket(symbol) {
  marketDemo = false;
  assetFilter = 'all';
  marketHorizon = 1;
  marketTab = !symbol ? 'call' : Market.kind(symbol) === 'yield' ? 'curve' : 'watch';
  if (symbol) marketSymbol = symbol;
  goArea('markets');
}
// The numbers a call opens with, from the same saved readings as the notes.
function keyNumbers(state, ranked) {
  const move = (s) => Market.move(state.tape, s, marketHorizon),
    spy = move('SPY'),
    ten = move('US10Y'),
    slope = Market.spread(state.tape, 'US2Y', 'US10Y', marketHorizon),
    rows = [];
  const put = (name, value, tone, from) => rows.push({ name, value, tone, from });
  const source = (m) => m.via + ' · ' + marketDay(m.end);
  if (spy?.start) put('SPY', signedMove(spy.delta, '%'), moveClass(spy.delta), source(spy));
  if (ten) put('10Y Treasury', marketValue('US10Y', ten.last) + (ten.start ? ' ' + signedMove(ten.delta, 'bp') : ''), '', source(ten));
  if (slope) put('10Y − 2Y', signedMove(slope.last, 'bp'), '', source(slope));
  if (ranked.length > 1)
    for (const [name, r] of [['Best vs SPY', ranked[0]], ['Worst vs SPY', ranked.at(-1)]])
      put(name, r.s + ' ' + signedMove(r.pp, 'pp'), moveClass(r.pp), source(move(r.s)));
  return rows.length
    ? '<dl class="keyNumbers">' +
        rows.map((r) => '<div title="' + esc(r.from) + '"><dt>' + r.name + '</dt><dd class="' + r.tone + '">' + esc(r.value) + '</dd></div>').join('') +
        '</dl>'
    : '';
}
function callPage(root, state) {
  const ranked = Market.relative(state, marketHorizon);
  const simulated = marketDemo;
  const draft =
    (simulated ? 'SIMULATION · Fictional observations\n\n' : '') + marketRecap(state, marketHorizon);
  const n = state.watch.filter((s) => Market.kind(s) === 'equity' && s !== 'SPY').length;
  const spy = Market.move(state.tape, 'SPY', marketHorizon);
  const desc = spy?.start
    ? marketDay(spy.start) + ' → ' + marketDay(spy.end) + ' · ' + spy.via
    : 'SPY change unavailable';
  root.innerHTML =
    '<section class="marketChart panel callDraft"><header class="deskBar"><h2>Call sheet</h2><button id="practiceCall" class="primary">Practice a call</button></header>' +
    keyNumbers(state, ranked) +
    '<label class="field"><span>' +
    (simulated ? 'Sample · Read only' : 'Local notes · Dates stay fixed until you rebuild') +
    '</span>' +
    '<textarea id="deskNotes" class="edit" maxlength="12000" rows="11" placeholder="What moved? What might explain it? What question will you ask?"></textarea></label>' +
    '<div class="buttonrow"><button id="newRecap" class="secondary">Build from readings</button><button class="secondary" id="copyRecap">Copy notes</button></div><p class="subtext">Check dates, sources and corporate actions before use. Keep confidential client details out of personal backups.</p></section>' +
    '<aside class="panel marketChart"><h2>Relative to SPY</h2><p class="subtext">' +
    esc(desc) +
    '</p>' +
    (ranked.length
      ? '<p class="helptext">' + ranked.length + ' of ' + n + ' tickers share both SPY dates and its source. Differences are in percentage points.</p>'
      : '') +
    '<div class="relativeRows"></div></aside>';
  const notes = $('#deskNotes', root);
  notes.readOnly = simulated;
  notes.value = simulated ? draft : state.sheet;
  const commit = () => {
    state.sheet = notes.value;
    save();
  };
  if (!simulated) notes.oninput = commit;
  on('#practiceCall', () => practiceCall(state, simulated, marketHorizon), root);
  $('#newRecap', root).hidden = simulated;
  on(
    '#newRecap',
    () => {
      const insert = () => {
        notes.value = draft + '\n\nEvidence to verify\n\nQuestion for the call\n';
        commit();
        notes.focus();
      };
      if (notes.value)
        ask(
          'Replace your call sheet?',
          'Copy any notes you want to keep before rebuilding.',
          'Rebuild',
          insert,
          true
        );
      else insert();
    },
    root
  );
  on(
    '#copyRecap',
    () => {
      if (!notes.value.trim()) throw Error('Write notes or build a sheet first.');
      return copy(notes.value);
    },
    root
  );
  const rows = $('.relativeRows', root);
  const upper = Math.max(0.01, ...ranked.map((p) => Math.abs(p.pp)));
  for (const { s, pp } of ranked) {
    const row = make(
      'button',
      { class: 'relativeQuote ' + moveClass(pp) },
      '<b>' + esc(s) + '</b><i aria-hidden="true"></i><b>' + signedMove(pp, 'pp') + '</b>'
    );
    const bar = $('i', row);
    bar.style.setProperty('--bar', (50 * Math.abs(pp)) / upper + '%');
    row.onclick = () => {
      const body = sheet(s + ' vs SPY', '', [done]);
      drawInstrument(body, state.tape, s);
    };
    rows.append(row);
  }
  if (!ranked.length)
    rows.append(
      make(
        'p',
        { class: 'subtext' },
        'Add SPY and stock closes over the same dates. Try one interval if you have fewer than six readings.'
      )
    );
}
