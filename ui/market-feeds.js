'use strict';
function coinCloses(bars, now = Date.now()) {
  const points = [];
  for (const bar of bars) {
    const time = bar[0],
      close = bar[4];
    if (!Number.isSafeInteger(time) || time <= 0 || time % 86400 || !Number.isFinite(close))
      throw Error('Invalid UTC candle.');
    if ((time + 86400) * 1000 <= now) points.push([new Date(time * 1000).toISOString().slice(0, 10), close]);
  }
  return points;
}
function parYields(xml, month) {
  if (/<!doctype|<!entity/i.test(xml)) throw Error('Unsupported XML.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.documentElement.localName !== 'feed' || doc.querySelector('parsererror'))
    throw Error('Invalid Treasury response.');
  const data = {};
  for (const entry of doc.getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'entry')) {
    const read = (name) =>
      entry
        .getElementsByTagNameNS('http://schemas.microsoft.com/ado/2007/08/dataservices', name)[0]
        ?.textContent.trim();
    const day = read('NEW_DATE')?.slice(0, 10);
    if (!isDay(day) || day.slice(0, 7).replace('-', '') !== month) throw Error('Unexpected Treasury date.');
    for (const s of Market.rates) {
      const n = read('BC_' + s.slice(2, -1) + (s.endsWith('Y') ? 'YEAR' : 'MONTH'));
      if (n) (data[s] ??= []).push([day, Number(n)]);
    }
  }
  if (!Object.keys(data).length) throw Error('No published par yields in this month.');
  return data;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { coinCloses };

let fetchingFeeds = false;
// A Treasury request is keyed by month (202612); people read "Dec 2026 yields".
function feedName(symbol, kind) {
  return kind === 'yield' && /^\d{6}$/.test(symbol)
    ? new Date(+symbol.slice(0, 4), +symbol.slice(4) - 1, 15).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }) + ' yields'
    : symbol;
}
async function selectFeeds(parent) {
  if (fetchingFeeds) throw Error('The current provider request is still finishing.');
  let key = await api('marketKey', { action: 'status' });
  if (!parent.isConnected || !$('#sheet').open) return;
  const current = S.markets;
  // Each choice shows its newest saved date, so stale symbols are easy to pick.
  const saved = (s) => {
    const last = current.tape[s]?.points.at(-1)?.[0];
    return last ? marketDay(last).replace(', ' + new Date().getFullYear(), '') : 'No data';
  };
  const choices = (kind) =>
    '<div class="feedChecks">' +
    current.watch
      .filter((s) => Market.kind(s) === kind)
      .map(
        (s) =>
          '<label class="feedPick"><input type="checkbox" data-feed="' +
          s +
          '"' +
          (kind === 'crypto' ? ' checked' : '') +
          '><span><b>' +
          s +
          '</b><small>' +
          saved(s) +
          '</small></span></label>'
      )
      .join('') +
    '</div>';
  const parDay = Market.rates
    .map((s) => current.tape[s]?.points.at(-1)?.[0])
    .filter(Boolean)
    .sort()
    .at(-1);
  const b = sheet(
    'Request daily data',
    '<div class="island feedSource"><label class="choiceRow"><input data-feed="par" type="checkbox" checked><span><b>US Treasury par yields</b><small>This month and last · 10 maturities · ' +
      (parDay ? 'Saved through ' + marketDay(parDay) : 'No saved yields') +
      '</small></span></label></div>' +
      (current.watch.some((s) => Market.kind(s) === 'crypto')
        ? '<div class="island feedSource"><h3>Coinbase <small>Closed UTC days</small></h3>' +
          choices('crypto') +
          '</div>'
        : '') +
      '<div class="island feedSource" id="equityFeeds"><h3>Alpha Vantage <small>Raw US closes</small><span class="stretch"></span><button class="mutelink" id="pickAll">Select all</button></h3><p class="helptext">Each selected symbol uses one request. Check your plan and limits first.</p><div class="buttonrow"><button class="secondary" id="keySet"></button><button class="secondary" id="keyClear">Clear key</button></div>' +
      choices('equity') +
      '</div><p class="subtext">Jarv sends selected symbols to their providers. Review the returned dates before saving.</p>',
    [
      cancel,
      [
        'Fetch selected',
        () => {
          const selected = $$('[data-feed]:checked', b).map((el) => el.dataset.feed);
          if (!selected.length) throw Error('Select a source.');
          if (!key && selected.some((s) => s !== 'par' && Market.kind(s) === 'equity'))
            throw Error('Add an Alpha Vantage key for this session or deselect the stocks.');
          return fetchFeeds(selected, current);
        },
        'primary',
      ],
    ]
  );
  function paint() {
    $('#keySet', b).textContent = key ? 'Key active · Change' : 'Add session key';
    $('#keyClear', b).hidden = !key;
  }
  const setKey = async (action) => {
    key = await api('marketKey', { action });
    paint();
  };
  on('#keySet', () => setKey('set'), b);
  on('#keyClear', () => setKey('clear'), b);
  // Select all toggles the equity boxes together; each request still counts toward the plan.
  const equities = $$('#equityFeeds [data-feed]', b),
    pickAll = $('#pickAll', b);
  const sync = () => (pickAll.textContent = equities.every((c) => c.checked) ? 'Select none' : 'Select all');
  equities.forEach((c) => (c.onchange = sync));
  on(
    '#pickAll',
    () => {
      const next = !equities.every((c) => c.checked);
      equities.forEach((c) => (c.checked = next));
      sync();
    },
    b
  );
  pickAll.hidden = !equities.length;
  paint();
}

async function fetchFeeds(selected, current) {
  const first = dayKey().slice(0, 8) + '01';
  const jobs = selected.flatMap((s) =>
    s === 'par'
      ? [shiftDay(first, -1), first].map((d) => [d.slice(0, 7).replace('-', ''), 'yield'])
      : [[s, Market.kind(s)]]
  );
  const b = sheet(
    'Fetching selected data',
    '<p role="status"></p><div class="fetchBar" aria-hidden="true"><i></i></div><p class="subtext">Closing this window stops remaining requests and discards results. A started request may count toward your quota.</p>',
    [cancel]
  );
  const active = () => b.isConnected && $('#sheet').open;
  let next = current,
    equityFailed = false;
  const good = new Map(),
    errors = [];
  fetchingFeeds = true;
  try {
    for (const [i, [symbol, kind]] of jobs.entries()) {
      if (!active()) return;
      if (kind === 'equity' && equityFailed) {
        errors.push([symbol, Market.vendor.equity, 'Skipped after an equity request failed.']);
        continue;
      }
      const via = Market.vendor[kind];
      $('p', b).textContent = i + 1 + ' of ' + jobs.length + ' · ' + via + ' · ' + feedName(symbol, kind);
      $('.fetchBar i', b).style.width = ((100 * (i + 0.5)) / jobs.length).toFixed(1) + '%';
      try {
        const raw = await api('marketGet', { symbol, kind });
        if (!active()) return;
        const incoming =
          kind === 'yield' ? parYields(raw, symbol) : { [symbol]: kind === 'crypto' ? coinCloses(raw) : raw };
        next = Market.apply(next, incoming, via);
        for (const [s, points] of Object.entries(incoming)) {
          const end = points
            .map((p) => p[0])
            .sort()
            .at(-1);
          good.set(s, end);
        }
      } catch (e) {
        if (kind === 'equity') equityFailed = true;
        errors.push([feedName(symbol, kind), via, e.message || String(e)]);
      }
      if (kind === 'equity' && !equityFailed && i + 1 < jobs.length)
        await new Promise((resolve) => setTimeout(resolve, 1250));
    }
  } finally {
    fetchingFeeds = false;
  }
  if (!active()) return;
  const names = [...good.keys()];
  const switched = names.filter((s) => current.tape[s]?.via === 'Manual');
  // One row per symbol: what arrived and through which date, then what failed and why.
  const lines = [...good].map(
    ([s, end]) =>
      '<li class="ok">' +
      ico('check') +
      '<b>' +
      esc(s) +
      '</b><span>' +
      esc(next.tape[s].via) +
      '</span><span>Through ' +
      marketDay(end) +
      (end < next.tape[s].points.at(-1)[0] ? '<small>Newer saved date kept</small>' : '') +
      '</span></li>'
  );
  sheet(
    'Review daily data',
    (lines.length
      ? '<p>' +
        lines.length +
        (lines.length === 1 ? ' symbol' : ' symbols') +
        ' received. Matching dates will be replaced. The latest 120 observations are kept per symbol.</p>'
      : '<p>No observations received. Your desk is unchanged.</p>') +
      (switched.length
        ? '<p class="warn">Replaces all manual history for ' + esc(switched.join(', ')) + '.</p>'
        : '') +
      (lines.length || errors.length
        ? '<ul class="feedResults">' +
          lines.join('') +
          errors
            .map(
              ([name, via, why]) =>
                '<li class="failed"><i>!</i><b>' +
                esc(name) +
                '</b><span>' +
                esc(via) +
                '</span><span>' +
                esc(why) +
                '</span></li>'
            )
            .join('') +
          '</ul>'
        : ''),
    !names.length
      ? [done]
      : [
          cancel,
          [
            'Save readings',
            () => {
              if (current !== S.markets) throw Error('The desk changed. Request the data again.');
              marketSymbol = names.find((s) => Market.kind(s) !== 'yield') || 'US10Y';
              assetFilter = 'all';
              marketTab = Market.kind(marketSymbol) === 'yield' ? 'curve' : 'watch';
              changeTape(next);
              hideSheet();
            },
            'primary',
          ],
        ]
  );
}
