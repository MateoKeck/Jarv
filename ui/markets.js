'use strict';
let marketDemo = false,
  marketSymbol = 'NVDA',
  marketTab = 'watch',
  marketHorizon = 1,
  assetFilter = 'all';
const marketDay = (d) => displayDay(d, { month: 'short', day: 'numeric', year: 'numeric' });
const numberText = (value, digits = 2) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
function signedMove(value, unit) {
  if (!Number.isFinite(value)) return '—';
  const digits = unit === 'bp' ? 1 : 2;
  const magnitude = numberText(Math.abs(value), digits);
  const sign = Number(magnitude.replaceAll(',', '')) === 0 ? '' : value < 0 ? '−' : '+';
  return sign + magnitude + (unit === '%' ? '%' : ' ' + unit);
}
function moveClass(n) {
  return n > 0 ? 'rise' : n < 0 ? 'fall' : 'steady';
}
// Display only: empty readings render as a calm caption instead of a bold dash.
const noQuote = (text = 'No data') => '<span class="novalue">' + text + '</span>';
// Why a change is missing: a single reading, too few readings for the chosen span, or a
// spread whose two yields have no earlier date in common.
function noChange(tape, s) {
  if (s === 'spread') return 'Change unavailable';
  return (tape[s]?.points.length || 0) <= 1
    ? 'First reading'
    : 'Change needs ' + (marketHorizon + 1) + ' readings';
}
function marketValue(s, n) {
  if (!Number.isFinite(n)) return '—';
  if (s === 'spread') return signedMove(n, 'bp');
  if (Market.kind(s) === 'yield') return numberText(n, 2) + '%';
  return '$' + numberText(n, n < 1 ? 5 : 2);
}
function redrawnMarket(key) {
  renderMarkets();
  if (key)
    $$('[data-mkey]', $('#marketSpace'))
      .find((b) => b.dataset.mkey === key)
      ?.focus({ preventScroll: true });
}
function renderMarkets() {
  if (S.area !== 'markets') return;
  const root = $('#marketSpace');
  const state = marketDemo ? Market.example() : S.markets,
    tape = state.tape;
  const tabs = [
    ['watch', 'Watchlist'],
    ['curve', 'Yield curve'],
    ['call', 'Call prep'],
    ['catalysts', 'Catalysts'],
  ];
  root.innerHTML =
    '<main class="dashboard finance"><header class="deskBar">' +
    '<div><h1>Market Desk</h1><p>' +
    (marketDemo
      ? 'Illustrative session · Simulated values only'
      : 'Daily observations · USD · No real-time quotes') +
    '</p></div>' +
    '<div class="buttonrow"><button id="showTape" class="' +
    (marketDemo ? 'example' : 'secondary') +
    '">' +
    (marketDemo ? 'Simulation · Use my desk' : 'View simulation') +
    '</button>' +
    '<button id="tapeSources" class="primary">' +
    ico('connection') +
    'Data sources</button></div></header>' +
    '<div class="tapeGrid"></div>' +
    '<div class="deskBar marketNav"><nav class="viewlinks" aria-label="Market views">' +
    tabs
      .map(
        ([id, name]) =>
          '<button class="' +
          (marketTab === id ? 'chosen' : '') +
          '" data-view="' +
          id +
          '" data-mkey="' +
          id +
          '">' +
          name +
          '</button>'
      )
      .join('') +
    '</nav>' +
    '<label class="returnWindow">Change over <select class="select" data-mkey="window"><option value="1">1 interval</option><option value="5">5 intervals</option></select></label></div>' +
    '<div class="priceArea"></div><p class="disclosures">' +
    (marketDemo ? 'Simulation · The prices and yields in this example are fictional. ' : '') +
    'An interval spans consecutive available readings. Stocks and ETFs use unadjusted prices. Dividends and splits aren’t accounted for. Yield changes are in basis points.</p></main>';
  on('#showTape', () => {
    marketDemo = !marketDemo;
    renderMarkets();
  });
  on('#tapeSources', marketSources);
  $$('[data-view]', root).forEach((b) => {
    b.onclick = () => {
      marketTab = b.dataset.view;
      redrawnMarket(marketTab);
    };
  });
  const period = $('.returnWindow select', root);
  period.value = String(marketHorizon);
  period.onchange = () => {
    marketHorizon = +period.value;
    redrawnMarket('window');
  };
  const summaries = [
    ['SPY', 'S&P 500 ETF'],
    ['US10Y', '10Y Treasury'],
    ['spread', '10Y − 2Y spread'],
  ];
  const fourth =
    state.watch.find((id) => Market.kind(id) === 'crypto') || state.watch.find((id) => id !== 'SPY');
  if (fourth) summaries.push([fourth, Market.label(fourth) === 'US equity' ? fourth : Market.label(fourth)]);
  for (const [s, title] of summaries) {
    const rate = s === 'spread' || Market.kind(s) === 'yield';
    const m =
      s === 'spread'
        ? Market.spread(tape, 'US2Y', 'US10Y', marketHorizon)
        : Market.move(tape, s, marketHorizon);
    const series = s === 'spread' ? [] : tape[s]?.points || [];
    const b = make(
      'button',
      { class: 'summaryQuote' + (m ? '' : ' empty'), 'data-mkey': 'quote' + s },
      '<b>' +
        esc(title) +
        '</b>' +
        (m ? '<span class="tapeSpark ' + moveClass(m.delta) + '">' + microLine(series) + '</span>' : '') +
        (m && Number.isFinite(m.last) ? '<strong>' + marketValue(s, m.last) + '</strong>' : noQuote()) +
        '<span class="quoteDetail">' +
        (m
          ? (Number.isFinite(m.delta)
              ? '<span class="' +
                moveClass(m.delta) +
                '">' +
                signedMove(m.delta, rate ? 'bp' : '%') +
                '</span> · '
              : noChange(tape, s) + ' · ') + marketDay(m.end)
          : s === 'spread'
            ? 'Needs US2Y and US10Y on one date'
            : s +
              ' · ' +
              { yield: 'Par yield', crypto: 'UTC close', equity: 'Daily close' }[Market.kind(s)]) +
        '</span>'
    );
    if (m?.start) b.title = m.via + ' · Change since ' + marketDay(m.start);
    b.onclick = () => {
      marketTab = rate ? 'curve' : 'watch';
      marketSymbol = s === 'spread' ? 'US10Y' : s;
      assetFilter = 'all';
      redrawnMarket('quote' + s);
    };
    $('.tapeGrid', root).append(b);
  }
  const layout = $('.priceArea', root);
  if (marketTab === 'curve') return curvePage(layout, state);
  if (marketTab === 'call') return callPage(layout, state);
  if (marketTab === 'catalysts') return catalystPage(layout);
  watchPage(layout, state);
}
function watchPage(root, state) {
  const tape = state.tape;
  const shown = state.watch.filter((s) => assetFilter === 'all' || Market.kind(s) === assetFilter);
  if (!shown.includes(marketSymbol)) marketSymbol = shown[0] || 'SPY';
  root.innerHTML =
    '<div class="marketChart panel"></div><aside class="symbols panel"><header class="symbolHead">' +
    '<select data-mkey="group" class="select" aria-label="Assets to show"><option value="all">All instruments</option>' +
    '<option value="equity">US stocks &amp; ETFs</option><option value="crypto">Crypto</option></select>' +
    '<button class="mutelink editWatch">' +
    ico('pencil') +
    'Edit list</button></header><div class="symbolRows"></div></aside>';
  const group = $('[data-mkey="group"]', root);
  group.value = assetFilter;
  group.onchange = () => {
    assetFilter = group.value;
    redrawnMarket('group');
  };
  on('.editWatch', manageTickers, root);
  const list = $('.symbolRows', root),
    chart = $('.marketChart', root);
  if (!shown.length) {
    list.append(make('p', {}, 'No symbols in this group.'));
    marketEmpty(
      chart,
      'Choose an instrument',
      'Edit your watchlist to add a BTC, ETH or SOL pair quoted in US dollars.',
      manageTickers,
      'Edit list'
    );
    return;
  }
  const select = (s) => {
    marketSymbol = s;
    $$('button[data-symbol]', list).forEach((el) =>
      el.setAttribute('aria-pressed', String(el.dataset.symbol === s))
    );
    drawInstrument(chart, tape, s);
  };
  // The name reads better than a repeated date. A date appears only when a row lags the newest
  // reading of its own kind.
  // Compare within a kind: crypto trades on weekends, stocks and yields don't.
  const newest = {};
  for (const s of shown) {
    const day = tape[s]?.points.at(-1)?.[0],
      k = Market.kind(s);
    if (day && !(newest[k] >= day)) newest[k] = day;
  }
  for (const s of shown) {
    const m = Market.move(tape, s, marketHorizon),
      series = tape[s]?.points || [];
    const stale = m && m.end < newest[Market.kind(s)];
    const row = make(
      'button',
      { class: 'tickerRow' + (m ? '' : ' empty'), 'data-symbol': s },
      '<span><b>' +
        s +
        '</b><small class="' +
        (stale ? 'stale' : '') +
        '">' +
        (stale ? 'As of ' + marketDay(m.end) : esc(Market.label(s))) +
        '</small></span>' +
        '<span class="symLine ' +
        moveClass(m?.delta) +
        '">' +
        microLine(series) +
        '</span>' +
        (m
          ? '<span><b>' +
            marketValue(s, m.last) +
            '</b><small class="' +
            moveClass(m.delta) +
            '">' +
            (Number.isFinite(m.delta) ? signedMove(m.delta, '%') : noChange(tape, s)) +
            '</small></span>'
          : '<span>' + noQuote() + '</span>')
    );
    if (m?.start) row.title = m.via + ' · Change since ' + marketDay(m.start);
    row.onclick = () => {
      select(s);
      if (small()) chart.scrollIntoView({ block: 'start' });
    };
    list.append(row);
  }
  select(marketSymbol);
}
function marketEmpty(root, title, text, action = marketSources, button = 'Add data') {
  // A desk with no readings also offers the simulation, so the layout can be explored first.
  const tour = !marketDemo && action === marketSources;
  const empty = make(
    'div',
    { class: 'quotesEmpty' },
    '<span class="emptyBadge">' +
      ico('market') +
      '</span>' +
      '<h3>' +
      esc(title) +
      '</h3><p>' +
      esc(text) +
      '</p>' +
      '<div class="buttonrow"><button class="' +
      (tour ? 'primary' : 'secondary') +
      '" data-empty="add">' +
      esc(button) +
      '</button>' +
      (tour ? '<button class="secondary" data-empty="sim">View simulation</button>' : '') +
      '</div>'
  );
  on('[data-empty="add"]', action, empty);
  on(
    '[data-empty="sim"]',
    () => {
      marketDemo = true;
      // The empty state can sit in the instrument dialog; close it so the simulation shows.
      hideSheet();
      renderMarkets();
    },
    empty
  );
  root.append(empty);
}
function microLine(series) {
  const values = series.slice(-20).map((v) => v[1]);
  if (values.length < 2) return '';
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const coords = values.map(
    (n, i) => (i * 80) / (values.length - 1) + ',' + (lo === hi ? 12 : 22 - (20 * (n - lo)) / (hi - lo))
  );
  return (
    '<svg viewBox="0 0 80 24" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.6" points="' +
    coords.join(' ') +
    '"/></svg>'
  );
}
// The detail panel and its dialog. `compare` overlays a second equity (rebased) when both share a source.
function drawInstrument(card, tape, s, compare = '') {
  card.replaceChildren();
  const m = Market.move(tape, s, marketHorizon),
    rate = Market.kind(s) === 'yield',
    excess = Market.excess(tape, s, marketHorizon);
  card.append(
    make(
      'div',
      { class: 'instrumentHeading' },
      '<h2>' +
        s +
        '</h2><span>' +
        Market.label(s) +
        '</span><span class="stretch"></span>' +
        (m ? '<b class="sourceTag">' + esc(m.via) + '</b>' : '')
    )
  );
  if (!m)
    return marketEmpty(
      card,
      'No observations for ' + s,
      'Add dated prices for this instrument to see its moves.'
    );
  const why = m.start ? 'since ' + marketDay(m.start) : 'More observations needed';
  card.append(
    make(
      'div',
      { class: 'instrumentPrice' },
      '<strong>' +
        marketValue(s, m.last) +
        '</strong>' +
        (Number.isFinite(m.delta)
          ? '<b class="moveChip ' +
            moveClass(m.delta) +
            '">' +
            signedMove(m.delta, rate ? 'bp' : '%') +
            '</b>'
          : '') +
        '<span>' +
        why +
        '</span>'
    )
  );
  const vsSpy =
    Market.kind(s) === 'equity' && s !== 'SPY'
      ? excess === null
        ? '<span>SPY comparison unavailable</span>'
        : '<span class="' + moveClass(excess) + '">' + signedMove(excess, 'pp') + '</span> vs. SPY'
      : '';
  const out = make(
    'p',
    { class: 'snapshotDate' },
    'As of ' +
      marketDay(m.end) +
      (Market.kind(s) === 'crypto' ? ' · UTC close' : '') +
      (vsSpy ? ' · ' + vsSpy : '')
  );
  if (Market.kind(s) === 'equity')
    out.title = 'Percentage-point difference vs. SPY over the same dates and data source.';
  card.append(out);
  const rows = tape[s].points;
  // A second line, rebased to the first shared date, shows relative performance without a second axis.
  let extra = {};
  const other = tape[compare];
  if (compare && compare !== s && Market.kind(s) === 'equity' && other?.via === tape[s].via) {
    const theirs = new Map(other.points),
      base = rows.find(([day]) => theirs.has(day));
    if (base)
      extra = {
        overlay: rows.map(([day]) =>
          theirs.has(day) ? (theirs.get(day) * base[1]) / theirs.get(base[0]) : NaN
        ),
        overlayName: compare + ' rebased to ' + marketDay(base[0]),
      };
  }
  pricePlot(
    card,
    rows.map(([day, n]) => [marketDay(day), n]),
    s,
    false,
    extra
  );
}
// Opens an instrument in a wider dialog so the chart keeps its proportions.
function instrumentSheet(title, tape, s, compare = '') {
  const body = sheet(title, '', [done]);
  $('#sheet').classList.add('instrumentSheet');
  drawInstrument(body, tape, s, compare);
}
// Axis ticks land on round values (1, 2, 2.5 or 5 times a power of ten) so labels read cleanly.
function niceTicks(lo, hi, count = 4) {
  const raw = (hi - lo) / count,
    mag = 10 ** Math.floor(Math.log10(raw)),
    f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const ticks = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step) ticks.push(+t.toPrecision(12));
  const text = String(+step.toPrecision(3));
  return { ticks, digits: text.includes('e') ? 5 : (text.split('.')[1] || '').length };
}
function tickText(symbol, n, digits) {
  // A true minus sign, like every move in the app, and never a "-0".
  const text = (d) => {
    const t = numberText(n, d);
    return (/^-0(\.0+)?$/.test(t) ? t.slice(1) : t).replace(/^-/, '−');
  };
  if (Market.kind(symbol) === 'yield') return text(Math.max(2, digits)) + '%';
  return '$' + text(digits);
}
// Use evenly spaced observations. The curve uses tenors as categorical labels.
// extra.overlay: values aligned with labels, drawn dashed (a rebased benchmark or the prior curve).
function pricePlot(parent, labels, symbol, curve, extra = {}) {
  const values = labels.map((r) => r[1]).filter(Number.isFinite);
  // Too little to draw: a chart-sized placeholder that says why and offers the next step.
  if (values.length < 2) {
    const empty = make(
      'div',
      { class: 'plotEmpty' },
      '<p>' +
        (curve
          ? 'At least two maturities on this date are needed for a curve.'
          : 'At least two readings are needed for a chart.') +
        '</p>' +
        (marketDemo ? '' : '<button class="secondary">Paste readings</button>')
    );
    on('button', manualPrices, empty);
    return parent.append(empty);
  }
  const overlay = extra.overlay || [],
    drawn = values.concat(overlay.filter(Number.isFinite));
  const lowest = Math.min(...values),
    highest = Math.max(...values);
  const min = Math.min(...drawn),
    max = Math.max(...drawn),
    gap = Math.max((max - min) * 0.08, Math.abs(max) * 0.001, 0.000001);
  const left = 3,
    width = 594,
    top = 6,
    height = 192;
  const x = (i) => left + (width * i) / (labels.length - 1);
  const y = (v) => top + height * ((max + gap - v) / (max - min + 2 * gap));
  const point = (i, v) => x(i).toFixed(2) + ' ' + y(v).toFixed(2);
  const trace = (list) => {
    let path = '';
    list.forEach((v, i) => {
      if (Number.isFinite(v)) path += (Number.isFinite(list[i - 1]) ? 'L' : 'M') + point(i, v);
    });
    return path;
  };
  const d = trace(labels.map((r) => r[1]));
  const marks = curve
    ? labels
        .map((row, i) =>
          Number.isFinite(row[1])
            ? '<circle cx="' + x(i) + '" cy="' + y(row[1]) + '" r="3.2" fill="#aef0de"/>'
            : ''
        )
        .join('')
    : '';
  // Gridlines at round values inside the plotted band (the band's edges stay clear).
  const scale = niceTicks(min - gap, max + gap),
    grid = scale.ticks.map((t) => [t, y(t)]).filter(([, py]) => py >= top + 4 && py <= top + height - 2);
  const first = labels.find((r) => Number.isFinite(r[1])),
    last = labels.findLast((r) => Number.isFinite(r[1]));
  const windowMove =
    Market.kind(symbol) === 'yield' ? 100 * (last[1] - first[1]) : 100 * (last[1] / first[1] - 1);
  const plot = make(
    'div',
    { class: 'pricePlot' + (curve ? ' curvePlot' : '') },
    '<output></output><div class="plotFrame"><svg aria-hidden="true" viewBox="0 0 600 205" preserveAspectRatio="none">' +
      '<defs><linearGradient id="fillQuote" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#79e2cc" stop-opacity=".30"/><stop offset="1" stop-color="#79e2cc" stop-opacity=".01"/></linearGradient></defs>' +
      '<path d="' +
      grid.map(([, g]) => 'M0 ' + g.toFixed(2) + 'H600').join('') +
      '" stroke="#cee4fd28" stroke-dasharray="3 4"/>' +
      (!curve ? '<path fill="url(#fillQuote)" d="' + d + ' L597 198 L3 198Z"/>' : '') +
      (overlay.length
        ? '<path class="overlayLine" d="' +
          trace(overlay) +
          '" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" fill="none"/>' +
          // On the curve, prior points also get open markers, so a gap in tenors still shows them.
          (curve
            ? overlay
                .map((v, i) =>
                  Number.isFinite(v)
                    ? '<circle class="overlayMark" cx="' + x(i) + '" cy="' + y(v) + '" r="2.6"/>'
                    : ''
                )
                .join('')
            : '')
        : '') +
      '<path d="' +
      d +
      '" stroke="#8de7d2" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/>' +
      marks +
      '<path class="priceCursor" stroke="#ffffff85" stroke-dasharray="4 3"/>' +
      '<circle class="selectedDot" fill="#fff" stroke="#31bea8" stroke-width="2" r="4"/></svg>' +
      '<div class="plotTicks" aria-hidden="true">' +
      grid
        .map(
          ([t, g]) =>
            '<span style="top:' +
            ((100 * g) / 205).toFixed(2) +
            '%">' +
            tickText(symbol, t, scale.digits) +
            '</span>'
        )
        .join('') +
      '</div></div>' +
      '<input type="range" min="0" step="1" aria-label="Inspect ' +
      (curve ? 'maturity' : symbol + ' prices') +
      '">' +
      (curve
        ? '<div class="plotAxis tenorAxis">' +
          labels
            .map(
              (r, i) => '<span style="left:' + ((100 * x(i)) / 600).toFixed(2) + '%">' + esc(r[0]) + '</span>'
            )
            .join('') +
          '</div>'
        : '<div class="plotAxis"><span>' +
          esc(labels[0][0]) +
          '</span><span>' +
          esc(labels.at(-1)[0]) +
          '</span></div>') +
      (overlay.length
        ? '<div class="plotLegend"><span class="keyMain">' +
          esc(curve ? 'Latest' : symbol) +
          '</span><span class="keyOverlay">' +
          esc(extra.overlayName || '') +
          '</span></div>'
        : '') +
      (curve
        ? ''
        : '<dl class="plotStats"><div><dt>Since ' +
          esc(first[0]) +
          '</dt><dd class="' +
          moveClass(windowMove) +
          '">' +
          signedMove(windowMove, Market.kind(symbol) === 'yield' ? 'bp' : '%') +
          '</dd></div>' +
          '<div><dt>Low</dt><dd>' +
          marketValue(symbol, lowest) +
          '</dd></div><div><dt>High</dt><dd>' +
          marketValue(symbol, highest) +
          '</dd></div><div><dt>Readings</dt><dd>' +
          values.length +
          '</dd></div></dl>')
  );
  parent.append(plot);
  const input = $('input', plot),
    dot = $('circle.selectedDot', plot),
    cursor = $('.priceCursor', plot),
    out = $('output', plot);
  input.max = String(labels.length - 1);
  function pointAt(i) {
    const [label, n] = labels[i];
    input.value = String(i);
    // Hover text adds the move from the previous reading (or from the prior curve on the curve).
    const before = curve ? overlay[i] : labels[i - 1]?.[1];
    const step =
      Number.isFinite(n) && Number.isFinite(before)
        ? Market.kind(symbol) === 'yield'
          ? signedMove(100 * (n - before), 'bp')
          : signedMove(100 * (n / before - 1), '%')
        : '';
    out.textContent =
      label +
      ' · ' +
      (Number.isFinite(n) ? marketValue(symbol, n) : 'Unavailable') +
      (step ? ' · ' + step + (curve ? ' vs. prior' : '') : '');
    input.setAttribute('aria-valuetext', out.textContent);
    cursor.setAttribute('d', 'M' + x(i) + ' 6V198');
    dot.style.display = Number.isFinite(n) ? '' : 'none';
    dot.setAttribute('cx', x(i));
    if (Number.isFinite(n)) dot.setAttribute('cy', y(n));
  }
  input.oninput = () => pointAt(Number(input.value));
  const graph = $('svg', plot);
  graph.onpointermove = graph.onpointerdown = (e) => {
    const rect = graph.getBoundingClientRect();
    pointAt(
      clamp(
        Math.round(((((e.clientX - rect.left) * 600) / rect.width - left) / width) * (labels.length - 1)),
        0,
        labels.length - 1
      )
    );
  };
  pointAt(curve ? Market.rates.indexOf('US10Y') : labels.length - 1);
}
// Bills mature within a year, notes in 2 to 10 years, bonds in 20 or 30.
const tenorKind = (s) => (/M$|^US1Y$/.test(s) ? 'Bill' : /^US(20|30)Y$/.test(s) ? 'Bond' : 'Note');
function curvePage(root, state) {
  const tape = state.tape;
  const dates = Market.rates
    .map((s) => tape[s]?.points.at(-1)?.[0])
    .filter(Boolean)
    .sort();
  const latest = dates.at(-1);
  root.innerHTML =
    '<div class="marketChart panel"><h2>Treasury par curve</h2></div><aside class="symbols panel"><header class="symbolHead"><b>By maturity</b><span>Yield · Change</span></header><div class="symbolRows"></div></aside>';
  const chart = $('.marketChart', root),
    list = $('.symbolRows', root);
  const points = [],
    moves = [],
    sources = new Set();
  for (const s of Market.rates) {
    const m = Market.move(tape, s, marketHorizon),
      same = !!m && m.end === latest;
    moves.push(same ? m : null);
    points.push([s.slice(2), same ? m.last : undefined]);
    if (same) sources.add(m.via);
  }
  // Bars share one scale so the rows read as the curve's shift, tenor by tenor.
  const widest = Math.max(0.1, ...moves.map((m) => Math.abs(m?.delta || 0)));
  Market.rates.forEach((s, i) => {
    const m = moves[i];
    const item = make(
      'button',
      { class: 'termRow tickerRow' + (m ? '' : ' empty'), 'data-term': s },
      '<span class="tenor"><b>' +
        s.slice(2) +
        '</b><small>' +
        tenorKind(s) +
        '</small></span>' +
        (m
          ? '<i class="shiftBar ' +
            moveClass(m.delta) +
            '" aria-hidden="true" style="--bar:' +
            (Number.isFinite(m.delta) ? (50 * Math.abs(m.delta)) / widest : 0).toFixed(1) +
            '%"></i><span class="termYield">' +
            marketValue(s, m.last) +
            '</span><span class="' +
            moveClass(m.delta) +
            '">' +
            (Number.isFinite(m.delta) ? signedMove(m.delta, 'bp') : noChange(tape, s)) +
            '</span>'
          : '<span class="termEmpty">' +
            noQuote(tape[s] ? 'Not on ' + marketDay(latest) : 'No data') +
            '</span>')
    );
    item.title =
      'Treasury ' +
      s.slice(2) +
      ' · ' +
      (m ? m.via + (m.start ? ' · Change since ' + marketDay(m.start) : '') : 'Unavailable at this date');
    item.onclick = () => instrumentSheet('Treasury ' + s.slice(2), tape, s);
    list.append(item);
  });
  list.after(
    make(
      'p',
      { class: 'tenorKey' },
      '<span><b>Bills</b> 1 year or less</span><span><b>Notes</b> 2 to 10 years</span><span><b>Bonds</b> 20 and 30 years</span>'
    )
  );
  if (!latest)
    return marketEmpty(
      chart,
      'Add daily par yields',
      'Enter yields in percentage points. A value of 4.10 means 4.10%.'
    );
  const spread = Market.spread(tape, 'US2Y', 'US10Y', marketHorizon);
  chart.append(
    make('p', { class: 'snapshotDate' }, 'As of ' + marketDay(latest) + ' · ' + [...sources].join(' / '))
  );
  const pairs = spread && spread.end === latest;
  chart.append(
    make(
      'div',
      { class: 'instrumentPrice' },
      (pairs ? '<strong>' + marketValue('spread', spread.last) + '</strong>' : noQuote('No spread')) +
        (pairs && spread.start
          ? '<b class="moveChip ' + moveClass(spread.delta) + '">' + signedMove(spread.delta, 'bp') + '</b>'
          : '') +
        '<span>10Y − 2Y · ' +
        (pairs && spread.start ? 'since ' + marketDay(spread.start) : 'Change unavailable') +
        '</span>'
    )
  );
  if (sources.size > 1)
    chart.append(
      make(
        'p',
        { class: 'helptext' },
        'Sources differ. Open each maturity to inspect it. The curve is hidden.'
      )
    );
  else {
    // The prior curve (dashed) uses one shared earlier date, so the shift is like for like.
    // The prior curve uses the most common start date. With no tenor able to reach back that
    // far (one pasted day, or a long interval), there is no prior curve to draw.
    const counts = new Map();
    for (const m of moves) if (m?.start) counts.set(m.start, (counts.get(m.start) || 0) + 1);
    const prior = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const before = Market.rates.map((s, i) =>
      prior && moves[i]?.start === prior ? tape[s].points.at(-(1 + marketHorizon))[1] : NaN
    );
    pricePlot(
      chart,
      points,
      'US10Y',
      true,
      prior && before.filter(Number.isFinite).length > 1
        ? { overlay: before, overlayName: marketDay(prior) }
        : {}
    );
  }
  // Term spreads a rates desk quotes, each only when both legs share the latest date and source.
  const legs = [
    ['US3M', 'US10Y', '10Y − 3M'],
    ['US5Y', 'US30Y', '30Y − 5Y'],
  ];
  const ten = Market.move(tape, 'US10Y', marketHorizon);
  const cells = [
    ten?.end === latest
      ? [
          '10Y yield',
          marketValue('US10Y', ten.last),
          Number.isFinite(ten.delta) ? signedMove(ten.delta, 'bp') : '',
          ten.delta,
        ]
      : ['10Y yield', '', '', 0],
    ...legs.map(([a, b, name]) => {
      const p = Market.spread(tape, a, b, marketHorizon);
      return p && p.end === latest
        ? [name, marketValue('spread', p.last), p.start ? signedMove(p.delta, 'bp') : '', p.delta]
        : [name, '', '', 0];
    }),
  ];
  chart.append(
    make(
      'dl',
      { class: 'plotStats termStats' },
      cells
        .map(
          ([name, value, change, delta]) =>
            '<div><dt>' +
            name +
            '</dt><dd>' +
            (value || noQuote()) +
            (change ? ' <small class="' + moveClass(delta) + '">' + change + '</small>' : '') +
            '</dd></div>'
        )
        .join('')
    )
  );
  chart.append(
    make(
      'p',
      { class: 'helptext' },
      'Only yields on this date appear. Select a maturity for its full history.'
    )
  );
}
function changeTape(next) {
  S.markets = next;
  marketDemo = false;
  save();
  renderMarkets();
}
function manageTickers() {
  const current = S.markets;
  const b = sheet(
    'Edit my watchlist',
    '<label class="field"><span>US stock and ETF symbols, one per line or separated by commas</span><textarea id="tickers" class="edit mono" rows="5" maxlength="500" spellcheck="false"></textarea></label>' +
      '<div class="tickerPreview"><header aria-live="polite"><b></b><small></small></header><div class="chipRow"></div></div>' +
      '<p class="subtext">Choose up to 32 symbols, including SPY as the benchmark. For crypto use BTC-USD, ETH-USD or SOL-USD. Treasury yields are always available under Yield curve.</p>',
    [
      cancel,
      [
        'Review list',
        () => {
          const watch = [
            ...new Set([
              'SPY',
              ...$('#tickers', b)
                .value.toUpperCase()
                .split(/[,\s]+/)
                .filter(Boolean),
            ]),
          ];
          if (!watch.every(Market.tradable) || watch.length > 32)
            throw Error('Use valid US tickers or supported crypto pairs.');
          const removed = current.watch.filter((s) => !watch.includes(s));
          const commit = () => {
            if (S.markets !== current) throw Error('Market data changed. Reopen Edit list.');
            const tape = { ...current.tape };
            removed.forEach((k) => delete tape[k]);
            assetFilter = 'all';
            marketTab = 'watch';
            changeTape({ ...current, watch, tape });
          };
          if (removed.length)
            ask(
              'Remove ' + removed.join(', ') + '?',
              'This also removes the locally saved prices for these instruments.',
              'Save list',
              commit,
              true
            );
          else {
            commit();
            hideSheet();
          }
        },
        'primary',
      ],
    ]
  );
  const box = $('#tickers', b);
  box.value = current.watch.join(', ');
  // Preview what Review list will see: SPY first, duplicates dropped, invalid symbols flagged.
  const preview = () => {
    const typed = box.value
      .toUpperCase()
      .split(/[,\s]+/)
      .filter(Boolean);
    const list = [...new Set(['SPY', ...typed])];
    const bad = list.filter((s) => !Market.tradable(s)).length;
    $('.tickerPreview b', b).textContent = list.length + ' of 32';
    $('.tickerPreview small', b).textContent =
      (bad ? bad + (bad === 1 ? ' symbol to fix' : ' symbols to fix') : 'Ready to review') +
      (list.length > 32 ? ' · ' + (list.length - 32) + ' over the limit' : '');
    $('.tickerPreview small', b).className = bad || list.length > 32 ? 'warn' : '';
    $('.tickerPreview .chipRow', b).innerHTML = list
      .map((s) => {
        const ok = Market.tradable(s),
          added = ok && !current.watch.includes(s);
        return (
          '<em class="symChip' +
          (ok ? (added ? ' added' : '') : ' bad') +
          '" title="' +
          esc(ok ? Market.label(s) + (added ? ' · New' : '') : 'Not a US ticker or supported crypto pair') +
          '">' +
          esc(s) +
          '</em>'
        );
      })
      .join('');
    const gone = current.watch.filter((s) => !list.includes(s));
    if (gone.length)
      $('.tickerPreview .chipRow', b).insertAdjacentHTML(
        'beforeend',
        gone
          .map((s) => '<em class="symChip removed" title="Removed with its saved prices">' + esc(s) + '</em>')
          .join('')
      );
  };
  box.oninput = preview;
  preview();
}
function manualPrices() {
  const body = sheet(
    'Paste daily readings',
    '<p>Use unadjusted closing prices in US dollars. Enter par yields as a percent, such as 4.11. Use a date on each line.</p>' +
      '<label class="field"><span>Symbol, date, value<small class="pasteCount"></small></span><textarea id="tapeInput" class="edit mono" rows="7" maxlength="200000" spellcheck="false" autofocus placeholder="SPY,YYYY-MM-DD,price&#10;US10Y,YYYY-MM-DD,yield"></textarea></label>' +
      '<div class="pasteExample"><span>Example</span><code>SPY,2026-12-31,590.12</code><code>US10Y,2026-12-31,4.37</code></div>' +
      '<p class="subtext">Commas and tabs work. Keeps up to 120 readings per symbol. Use symbols from your watchlist or a Treasury maturity:</p>' +
      '<div class="chipRow">' +
      Market.rates.map((r) => '<em class="symChip">' + r + '</em>').join('') +
      '</div>',
    [
      cancel,
      [
        'Review',
        () => {
          const base = S.markets,
            incoming = Market.manual($('#tapeInput', body).value);
          const next = Market.apply(base, incoming, 'Manual'),
            symbols = Object.keys(incoming);
          const switched = symbols.filter((s) => base.tape[s] && base.tape[s].via !== 'Manual');
          ask(
            'Import personal readings?',
            symbols.join(', ') +
              '. Matching dates will be replaced.' +
              (switched.length
                ? ' All provider history for ' + switched.join(', ') + ' will be replaced.'
                : ''),
            'Import',
            () => {
              if (base !== S.markets) throw Error('The desk changed. Review again.');
              marketSymbol = symbols[0];
              assetFilter = 'all';
              marketTab = Market.kind(marketSymbol) === 'yield' ? 'curve' : 'watch';
              changeTape(next);
              toast('Readings imported.');
            }
          );
        },
        'primary',
      ],
    ]
  );
  const input = $('#tapeInput', body),
    count = $('.pasteCount', body);
  input.oninput = () => {
    const lines = input.value.split(/\r?\n/).filter((l) => l.trim());
    const names = new Set(lines.map((l) => l.split(/[,\t]/)[0].trim().toUpperCase()).filter(Boolean));
    names.delete('SYMBOL');
    names.delete('TICKER');
    count.textContent = lines.length
      ? lines.length.toLocaleString('en-US') +
        (lines.length === 1 ? ' line · ' : ' lines · ') +
        names.size +
        (names.size === 1 ? ' symbol' : ' symbols')
      : '';
  };
}
function marketSources() {
  const tape = S.markets.tape,
    held = Object.keys(tape);
  // Desk status at a glance: how many instruments have readings, from which sources, and how fresh.
  const bySource = {};
  for (const s of held) bySource[tape[s].via] = (bySource[tape[s].via] || 0) + 1;
  const newest = held
    .map((s) => tape[s].points.at(-1)[0])
    .sort()
    .at(-1);
  const watched = S.markets.watch.filter((s) => tape[s]).length,
    rates = Market.rates.filter((s) => tape[s]).length;
  const b = sheet(
    'Market data',
    '<div class="deskStatus"><div><b>' +
      watched +
      '<small> of ' +
      S.markets.watch.length +
      '</small></b><span>Watchlist with readings</span></div><div><b>' +
      rates +
      '<small> of 10</small></b><span>Treasury maturities</span></div><div><b>' +
      (newest ? marketDay(newest).replace(', ' + new Date().getFullYear(), '') : noQuote()) +
      '</b><span>Newest reading</span></div></div>' +
      (held.length
        ? '<div class="chipRow sourceChips">' +
          Object.entries(bySource)
            .map(([via, n]) => '<em class="sourceTag">' + esc(via) + ' · ' + n + '</em>')
            .join('') +
          '</div>'
        : '') +
      '<div class="island"><h3>' +
      ico('pencil') +
      'My readings</h3><p class="helptext">Paste closing prices or percentage yields from a spreadsheet. Use a single source per symbol and check any large moves for corporate actions.</p>' +
      '<div class="buttonrow"><button id="pasteQuotes" class="primary">Paste readings</button><button id="myList" class="secondary">Edit list</button></div></div>' +
      '<div class="island"><h3>' +
      ico('download') +
      'Get daily data</h3><p class="helptext">On the Mac, request US Treasury par yields and Coinbase daily closes. Add your own Alpha Vantage key for US equities and ETFs. Nothing refreshes in the background.</p>' +
      (mac
        ? '<div class="buttonrow"><button id="feedSetup" class="primary">Choose sources</button></div>'
        : '<p class="subtext">Find the Mac download under Web preview.</p>') +
      '</div><div class="island"><h3>' +
      ico('shield') +
      'Backup</h3><p class="helptext">Backups include your watchlist, readings, catalysts and call prep. Simulations stay separate.</p><div class="buttonrow"><button class="secondary" id="outTape">Export my desk</button><button class="secondary" id="inTape">Restore desk</button></div></div>' +
      '<p class="subtext">Use sources you are licensed to access, store and share.</p>',
    [done]
  );
  on('#pasteQuotes', manualPrices, b);
  on('#feedSetup', () => selectFeeds(b), b);
  on('#myList', manageTickers, b);
  on('#outTape', () => download({ schema: 'jarv.markets.v1', data: S.markets }, 'markets'), b);
  on(
    '#inTape',
    () =>
      pickJSON('markets', (obj) => {
        if (obj?.schema !== 'jarv.markets.v1') throw Error('Choose a Market Desk backup.');
        const next = Market.validate(obj.data);
        if (Object.values(next.tape).some((series) => series.points.at(-1)[0] > dayKey()))
          throw Error('The backup contains future observations.');
        ask(
          'Replace Market Desk?',
          'This replaces your watchlist, readings, catalysts and call prep. Source labels and dates in this backup are unverified. Export a backup first.',
          'Replace',
          () => changeTape(next),
          true
        );
      }),
    b
  );
}
