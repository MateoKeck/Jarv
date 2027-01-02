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
  keepFocus($('#marketSpace'), drawMarkets);
}
function drawMarkets() {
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
          '<button ' +
          (marketTab === id ? 'aria-current="page" ' : '') +
          'class="' +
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
    const b = make(
      'button',
      { class: 'summaryQuote', 'data-mkey': 'quote' + s },
      '<b>' +
        esc(title) +
        '</b>' +
        (m ? '<strong>' + marketValue(s, m.last) + '</strong>' : '<strong class="nil">No data yet</strong>') +
        '<span class="quoteDetail">' +
        (m
          ? '<span class="' +
            moveClass(m.delta) +
            '">' +
            signedMove(m.delta, rate ? 'bp' : '%') +
            '</span> · ' +
            marketDay(m.end)
          : s === 'spread'
            ? 'Needs aligned yields'
            : '') +
        '</span>' +
        (m && s !== 'spread' ? '<span class="symLine ' + moveClass(m.delta) + '">' + microLine(tape[s]?.points || []) + '</span>' : '')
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
  // The chart shows the date. A row repeats it only when its reading is older than the newest one.
  const newest = shown.map((s) => tape[s]?.points.at(-1)?.[0] || '').sort().at(-1);
  for (const s of shown) {
    const m = Market.move(tape, s, marketHorizon),
      series = tape[s]?.points || [];
    const row = make(
      'button',
      { class: 'tickerRow', 'data-symbol': s },
      '<span><b>' +
        s +
        '</b><small>' +
        esc(Market.label(s)) +
        (!m ? ' · No data' : m.end !== newest ? ' · ' + marketDay(m.end) : '') +
        '</small></span>' +
        '<span class="symLine ' +
        moveClass(m?.delta) +
        '">' +
        microLine(series) +
        '</span>' +
        '<span><b>' +
        (m ? marketValue(s, m.last) : '') +
        '</b><small class="' +
        moveClass(m?.delta) +
        '">' +
        (m ? signedMove(m.delta, '%') : '') +
        '</small></span>'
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
  const empty = make(
    'div',
    { class: 'emptyState' },
    ico('market') +
      '<h3>' +
      esc(title) +
      '</h3><p>' +
      esc(text) +
      '</p>' +
      '<button class="secondary">' +
      esc(button) +
      '</button>'
  );
  on('button', action, empty);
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
function drawInstrument(card, tape, s) {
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
        '</span><span class="stretch"></span><b>' +
        (m?.via || 'Unavailable') +
        '</b>'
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
        '<b class="' +
        moveClass(m.delta) +
        '">' +
        signedMove(m.delta, rate ? 'bp' : '%') +
        '</b><span>' +
        why +
        '</span>'
    )
  );
  const out = make(
    'p',
    { class: 'snapshotDate' },
    marketDay(m.end) +
      (Market.kind(s) === 'crypto' ? ' · UTC close' : '') +
      (Market.kind(s) === 'equity' && s !== 'SPY'
        ? ' · ' + (excess === null ? 'SPY comparison unavailable' : signedMove(excess, 'pp') + ' vs. SPY')
        : '')
  );
  if (Market.kind(s) === 'equity')
    out.title = 'Percentage-point difference vs. SPY over the same dates and data source.';
  card.append(out);
  const rows = tape[s].points;
  pricePlot(
    card,
    rows.map(([day, n]) => [marketDay(day), n]),
    s,
    false
  );
}

// Use evenly spaced observations. The curve uses tenors as categorical labels.
// A third value in a row is the earlier reading it is compared with.
function pricePlot(parent, labels, symbol, curve, before = '') {
  const values = labels.map((r) => r[1]).filter(Number.isFinite),
    all = values.concat(before ? labels.map((r) => r[2]).filter(Number.isFinite) : []);
  if (values.length < 2)
    return parent.append(make('p', { class: 'helptext' }, 'At least two readings are needed for a chart.'));
  const min = Math.min(...all),
    max = Math.max(...all),
    rate = Market.kind(symbol) === 'yield',
    // Yields are quoted to 0.01, so a flat line near zero doesn't need finer levels.
    gap = Math.max((max - min) * 0.08, Math.abs(max) * 0.001, rate ? 0.005 : 0.000001);
  const left = 3,
    width = 594,
    top = 6,
    height = 192;
  const x = (i) => left + (width * i) / (labels.length - 1);
  const y = (v) => top + height * ((max + gap - v) / (max - min + 2 * gap));
  const point = (i, v) => x(i).toFixed(2) + ' ' + y(v).toFixed(2);
  const path = (n) =>
    labels.map((row, i) => (Number.isFinite(row[n]) ? (Number.isFinite(labels[i - 1]?.[n]) ? 'L' : 'M') + point(i, row[n]) : '')).join('');
  const d = path(1),
    old = before ? path(2) : '',
    levels = Market.ticks(min - gap, max + gap).filter((v) => y(v) > top + 4 && y(v) < top + height - 4);
  // Enough decimals to write every level exactly, even when there is only one.
  let digits = rate ? 2 : 0;
  while (digits < 8 && levels.some((v) => Math.abs(Number(v.toFixed(digits)) - v) > 1e-10)) digits++;
  const level = (v) => (rate ? numberText(v, digits) + '%' : '$' + numberText(v, digits));
  const first = labels.find((r) => Number.isFinite(r[1])),
    end = labels.findLast((r) => Number.isFinite(r[1])),
    change = curve ? 0 : rate ? 100 * (end[1] - first[1]) : 100 * (end[1] / first[1] - 1);
  const marks = curve
    ? labels
        .map((row, i) =>
          Number.isFinite(row[1])
            ? (old && Number.isFinite(row[2]) ? '<circle cx="' + x(i) + '" cy="' + y(row[2]) + '" r="2.4" fill="#b9b4ec"/>' : '') +
              '<circle cx="' + x(i) + '" cy="' + y(row[1]) + '" r="3.2" fill="#aef0de"/>'
            : ''
        )
        .join('')
    : '';
  const plot = make(
    'div',
    { class: 'pricePlot' },
    '<output></output><div class="plotBox"><svg aria-hidden="true" viewBox="0 0 600 205" preserveAspectRatio="none">' +
      '<defs><linearGradient id="fillQuote" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#79e2cc" stop-opacity=".30"/><stop offset="1" stop-color="#79e2cc" stop-opacity=".01"/></linearGradient></defs>' +
      '<path d="' +
      levels.map((v) => 'M0 ' + y(v).toFixed(2) + 'H600').join('') +
      '" stroke="#cee4fd28" stroke-dasharray="3 4"/>' +
      (!curve ? '<path fill="url(#fillQuote)" d="' + d + ' L597 198 L3 198Z"/>' : '') +
      (old ? '<path d="' + old + '" stroke="#b9b4ec" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/>' : '') +
      '<path d="' +
      d +
      '" stroke="#8de7d2" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/>' +
      marks +
      '<path class="priceCursor" stroke="#ffffff85" stroke-dasharray="4 3"/>' +
      '<circle class="selectedDot" fill="#fff" stroke="#31bea8" stroke-width="2" r="4"/></svg><div class="plotLevels" aria-hidden="true">' +
      levels.map((v) => '<span style="top:' + ((100 * y(v)) / 205).toFixed(2) + '%">' + level(v) + '</span>').join('') +
      '</div></div>' +
      '<input type="range" min="0" step="1" aria-label="Inspect ' +
      (curve ? 'maturity' : symbol + ' prices') +
      '">' +
      (curve
        ? '<div class="plotAxis tenors">' +
          labels.map((row, i) => '<span style="left:' + (x(i) / 6).toFixed(2) + '%">' + esc(row[0]) + '</span>').join('')
        : '<div class="plotAxis"><span>' + esc(labels[0][0]) + '</span><span>' + esc(labels.at(-1)[0]) + '</span>') +
      '</div>' +
      '<div class="plotRange"><span>' +
      (curve
        ? old
          ? '<i class="oldLine"></i>' + esc(before)
          : 'Tenors · Equal spacing'
        : '<b class="' + moveClass(change) + '">' + signedMove(change, rate ? 'bp' : '%') + '</b> since ' + esc(first[0]) + ' · ' + values.length + ' observations') +
      '</span>' +
      '<span>Low ' +
      marketValue(symbol, Math.min(...values)) +
      ' · High ' +
      marketValue(symbol, Math.max(...values)) +
      '</span></div>'
  );
  // Widen the level column for long prices, so they never cover the line.
  plot.style.setProperty('--levels', Math.max(3.6, ...levels.map((v) => level(v).length * 0.5 + 0.3)) + 'rem');
  parent.append(plot);
  const input = $('input', plot),
    dot = $('circle.selectedDot', plot),
    cursor = $('.priceCursor', plot),
    out = $('output', plot);
  input.max = String(labels.length - 1);
  function pointAt(i) {
    const [label, n, was] = labels[i];
    input.value = String(i);
    out.textContent = label + ' · ' + (Number.isFinite(n) ? marketValue(symbol, n) : 'Unavailable') +
      (old && Number.isFinite(n) && Number.isFinite(was) ? ' · ' + signedMove(100 * (n - was), 'bp') : '');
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
    sources = new Set(),
    starts = new Set();
  for (const s of Market.rates) {
    const m = Market.move(tape, s, marketHorizon),
      same = !!m && m.end === latest;
    const item = make(
      'button',
      { class: 'termRow tickerRow', 'data-term': s },
      '<b>' +
        Market.label(s) +
        '</b><span>' +
        marketValue(s, same ? m.last : null) +
        '</span>' +
        '<span class="' +
        moveClass(same ? m.delta : null) +
        '">' +
        signedMove(same ? m.delta : null, 'bp') +
        '</span>'
    );
    points.push([s.slice(2), same ? m.last : undefined, same && m.start ? m.last - m.delta / 100 : undefined]);
    if (same) {
      sources.add(m.via);
      starts.add(m.start || '');
    }
    item.title = same
      ? m.via + (m.start ? ' · Change since ' + marketDay(m.start) : '')
      : 'Unavailable at this date';
    item.onclick = () => {
      const body = sheet('Treasury ' + s.slice(2), '', [done]);
      drawInstrument(body, tape, s);
    };
    list.append(item);
  }
  if (!latest)
    return marketEmpty(
      chart,
      'Add daily par yields',
      'Enter yields in percentage points. A value of 4.10 means 4.10%.'
    );
  const spread = Market.spread(tape, 'US2Y', 'US10Y', marketHorizon);
  chart.append(make('p', { class: 'snapshotDate' }, marketDay(latest) + ' · ' + [...sources].join(' / ')));
  const pairs = spread && spread.end === latest;
  chart.append(
    make(
      'div',
      { class: 'instrumentPrice' },
      '<strong>' +
        marketValue('spread', pairs ? spread.last : null) +
        '</strong><span>10Y − 2Y · ' +
        (pairs && spread.start
          ? signedMove(spread.delta, 'bp') + ' since ' + marketDay(spread.start)
          : 'Change unavailable') +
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
  // The earlier curve needs one shared date, or it would mix days.
  else pricePlot(chart, points, 'US10Y', true, starts.size === 1 && [...starts][0] ? marketDay([...starts][0]) : '');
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
    '<label class="field"><span>US stock and ETF symbols, one per line or separated by commas</span><textarea id="tickers" class="edit" rows="5" maxlength="500" spellcheck="false"></textarea></label>' +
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
  $('#tickers', b).value = current.watch.join(', ');
}
function manualPrices() {
  const body = sheet(
    'Paste daily readings',
    '<p>Use unadjusted closing prices in US dollars. Enter par yields as a percent, such as 4.11. Use a date on each line.</p>' +
      '<label class="field"><span>Symbol, date, value</span><textarea id="tapeInput" class="edit mono" rows="7" maxlength="200000" spellcheck="false" autofocus placeholder="SPY,YYYY-MM-DD,price&#10;US10Y,YYYY-MM-DD,yield"></textarea></label>' +
      '<p class="subtext">Commas and tabs work. Use symbols from your watchlist or ' +
      Market.rates.join(', ') +
      '. Keeps up to 120 readings per symbol.</p>',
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
}
function marketSources() {
  const b = sheet(
    'Market data',
    '<div class="island"><h3>My readings</h3><p class="helptext">Paste closing prices or percentage yields from a spreadsheet. Use a single source per symbol and check any large moves for corporate actions.</p>' +
      '<div class="buttonrow"><button id="pasteQuotes" class="primary">Paste readings</button><button id="myList" class="secondary">Edit list</button></div></div>' +
      '<div class="island"><h3>Get daily data</h3><p class="helptext">On the Mac, request US Treasury par yields and Coinbase daily closes. Add your own Alpha Vantage key for US equities and ETFs. Nothing refreshes in the background.</p>' +
      (mac
        ? '<button id="feedSetup" class="primary">Choose sources</button>'
        : '<p class="subtext">Find the Mac download under Web preview.</p>') +
      '</div><div class="buttonrow"><button class="secondary" id="outTape">Export my desk</button><button class="secondary" id="inTape">Restore desk</button></div>' +
      '<p class="subtext">Simulations stay separate. Backups include your watchlist, readings, catalysts and call prep. Use sources you are licensed to access, store and share.</p>',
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
