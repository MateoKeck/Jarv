'use strict';
// The draft only quotes dated observations. No model invents a reason for a move.
function marketRecap(state, horizon) {
  const tape = state.tape,
    lines = ['Market observations · ' + horizon + (horizon === 1 ? ' interval' : ' intervals')];
  const range = (p) => (p.start ? p.start + ' to ' : '') + p.end + ' · ' + p.via;
  function asset(s) {
    const p = Market.move(tape, s, horizon);
    if (!p) return;
    const delta = p.start
      ? signedMove(p.delta, Market.kind(s) === 'yield' ? 'bp' : '%')
      : 'change unavailable';
    lines.push(s + ' ' + marketValue(s, p.last) + ' (' + delta + ') · ' + range(p));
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
    lines.push(
      '10Y − 2Y ' +
        signedMove(slope.last, 'bp') +
        (slope.start
          ? ' · Slope ' +
            (change === 0
              ? 'unchanged'
              : (change > 0 ? 'steepened' : 'flattened') + ' by ' + numberText(Math.abs(change), 1) + ' bp')
          : ' · Change unavailable') +
        ' · ' +
        range(slope)
    );
  }
  state.watch.filter((s) => Market.kind(s) === 'crypto').forEach(asset);
  if (lines.length === 1)
    state.watch
      .filter((s) => tape[s])
      .slice(0, 5)
      .forEach(asset);
  if (lines.length === 1)
    lines.push(
      'No benchmark, stock or crypto observations to compare. Check the yield curve for individual maturities.'
    );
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
  const symbol = symbols.includes(q)
    ? q
    : symbols.find(
        (s) =>
          (Market.label(s) !== 'US equity' && Market.label(s).toUpperCase() === q) ||
          (Market.kind(s) === 'crypto' && s === q + '-USD')
      );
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
    const pp = Market.excess(state.tape, symbol, 1);
    if (kind !== 'equity' || symbol === 'SPY') lines.push('Choose another stock or ETF to compare with SPY.');
    else if (pp === null) lines.push('Cannot compare. Both observations must match SPY’s dates and source.');
    else lines.push('Versus SPY · ' + signedMove(pp, 'pp') + ' (percentage points)');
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
// Talking points at a glance: the same dated numbers the draft quotes, as chips above the notes.
function callGlance(state, ranked) {
  const tape = state.tape,
    chips = [];
  const chip = (name, value, cls = '', title = '') =>
    '<span class="glanceChip"' +
    (title ? ' title="' + esc(title) + '"' : '') +
    '><small>' +
    esc(name) +
    '</small><b class="' +
    cls +
    '">' +
    value +
    '</b></span>';
  const spy = Market.move(tape, 'SPY', marketHorizon);
  if (spy?.start) chips.push(chip('SPY', signedMove(spy.delta, '%'), moveClass(spy.delta), spy.via));
  const ten = Market.move(tape, 'US10Y', marketHorizon);
  if (ten)
    chips.push(
      chip(
        '10Y',
        marketValue('US10Y', ten.last) +
          (ten.start
            ? ' <i class="' + moveClass(ten.delta) + '">' + signedMove(ten.delta, 'bp') + '</i>'
            : ''),
        '',
        ten.via + ' · ' + marketDay(ten.end)
      )
    );
  const slope = Market.spread(tape, 'US2Y', 'US10Y', marketHorizon);
  if (slope)
    chips.push(chip('10Y − 2Y', signedMove(slope.last, 'bp'), '', slope.via + ' · ' + marketDay(slope.end)));
  if (ranked.length > 1) {
    chips.push(
      chip('Leader vs SPY', esc(ranked[0].s) + ' ' + signedMove(ranked[0].pp, 'pp'), moveClass(ranked[0].pp))
    );
    chips.push(
      chip(
        'Laggard vs SPY',
        esc(ranked.at(-1).s) + ' ' + signedMove(ranked.at(-1).pp, 'pp'),
        moveClass(ranked.at(-1).pp)
      )
    );
  }
  return chips.length
    ? '<div class="callGlance" aria-label="Talking points">' + chips.join('') + '</div>'
    : '';
}
// Why a ticker is missing from the comparison: no readings, other dates, or another source.
function notCompared(state, ranked) {
  const spy = Market.move(state.tape, 'SPY', marketHorizon);
  const shown = new Set(ranked.map((p) => p.s));
  return state.watch
    .filter((s) => Market.kind(s) === 'equity' && s !== 'SPY' && !shown.has(s))
    .map((s) => {
      const p = Market.move(state.tape, s, marketHorizon);
      const why = !p
        ? 'no readings'
        : !p.start
          ? // Too few readings for the chosen window (one day back, or five).
            'under ' + (marketHorizon + 1) + ' readings'
          : spy && p.via !== spy.via
            ? 'other source (' + p.via + ')'
            : spy && p.end === spy.end && p.start !== spy.start
              ? 'starts ' + marketDay(p.start) + ', SPY ' + marketDay(spy.start)
              : 'as of ' + marketDay(p.end);
      return [s, why];
    });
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
    '<section class="marketChart panel callDraft"><header class="deskBar"><h2>Call sheet</h2><button id="practiceCall" class="primary">' +
    ico('timer') +
    'Practice a call</button></header>' +
    callGlance(state, ranked) +
    '<label class="field"><span>' +
    (simulated ? 'Sample · Read only' : 'Local notes · Dates stay fixed until you rebuild') +
    '</span>' +
    '<textarea id="deskNotes" class="edit" maxlength="12000" rows="11" placeholder="What moved? What might explain it? What question will you ask?"></textarea></label>' +
    '<div class="buttonrow"><button id="newRecap" class="secondary">' +
    ico('reset') +
    'Build from readings</button><button class="secondary" id="copyRecap">' +
    ico('copy') +
    'Copy notes</button><span class="stretch"></span><small class="noteCount" aria-live="off"></small></div><p class="subtext">Check dates, sources and corporate actions before use. Keep confidential client details out of personal backups.</p></section>' +
    '<aside class="panel marketChart relativePanel"><h2>Relative to SPY</h2><p class="subtext">' +
    esc(desc) +
    '</p>' +
    '<p class="relativeKey"><span>' +
    ranked.length +
    ' of ' +
    n +
    ' tickers aligned with SPY</span><span>pp = percentage points</span></p>' +
    '<div class="relativeRows"></div></aside>';
  const notes = $('#deskNotes', root),
    count = $('.noteCount', root);
  notes.readOnly = simulated;
  notes.value = simulated ? draft : state.sheet;
  const tally = () =>
    (count.textContent = notes.value.length
      ? notes.value.length.toLocaleString('en-US') + ' / 12,000'
      : simulated
        ? ''
        : 'Empty');
  tally();
  const commit = () => {
    state.sheet = notes.value;
    save();
    tally();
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
    const own = Market.move(state.tape, s, marketHorizon);
    const row = make(
      'button',
      {
        class: 'relativeQuote ' + moveClass(pp),
        title: s + ' ' + signedMove(own.delta, '%') + ' · SPY ' + signedMove(spy.delta, '%'),
      },
      '<b>' +
        esc(s) +
        '<small>' +
        signedMove(own.delta, '%') +
        '</small></b><i aria-hidden="true"></i><b>' +
        signedMove(pp, 'pp') +
        '</b>'
    );
    const bar = $('i', row);
    bar.style.setProperty('--bar', (50 * Math.abs(pp)) / upper + '%');
    row.onclick = () => instrumentSheet(s + ' vs SPY', state.tape, s, 'SPY');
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
  const missing = notCompared(state, ranked);
  if (missing.length && ranked.length)
    rows.after(
      make(
        'p',
        { class: 'notCompared' },
        '<b>Not compared</b> ' +
          missing.map(([s, why]) => esc(s) + ' <span>' + esc(why) + '</span>').join(' · ')
      )
    );
}
