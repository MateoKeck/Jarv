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
    '<section class="marketChart panel callDraft"><header class="deskBar"><h2>Call sheet</h2><button id="newRecap" class="secondary">Build from readings</button></header>' +
    '<label class="field"><span>' +
    (simulated ? 'Sample · Read only' : 'Local notes · Dates stay fixed until you rebuild') +
    '</span>' +
    '<textarea id="deskNotes" class="edit" maxlength="12000" rows="11" placeholder="What moved? What might explain it? What question will you ask?"></textarea></label>' +
    '<div class="buttonrow"><button class="primary" id="copyRecap">Copy notes</button></div><p class="subtext">Check dates, sources and corporate actions before use. Keep confidential client details out of personal backups.</p></section>' +
    '<aside class="panel marketChart"><h2>Relative to SPY</h2><p class="subtext">' +
    esc(desc) +
    '</p>' +
    '<p class="helptext">' +
    ranked.length +
    ' of ' +
    n +
    ' tickers share both SPY dates and its source. Differences are in percentage points.</p>' +
    '<div class="relativeRows"></div></aside>';
  const notes = $('#deskNotes', root);
  notes.readOnly = simulated;
  notes.value = simulated ? draft : state.sheet;
  const commit = () => {
    state.sheet = notes.value;
    save();
  };
  if (!simulated) notes.oninput = commit;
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
