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
async function selectFeeds(parent) {
  if (fetchingFeeds) throw Error('The current provider request is still finishing.');
  let key = await api('marketKey', { action: 'status' });
  if (!parent.isConnected || !$('#sheet').open) return;
  const current = S.markets;
  const choices = (kind) =>
    '<div class="feedChecks">' +
    current.watch
      .filter((s) => Market.kind(s) === kind)
      .map(
        (s) =>
          '<label><input type="checkbox" data-feed="' +
          s +
          '"' +
          (kind === 'crypto' ? ' checked' : '') +
          '> ' +
          s +
          '</label>'
      )
      .join('') +
    '</div>';
  const b = sheet(
    'Request daily data',
    '<div class="island"><label><input data-feed="par" type="checkbox" checked> US Treasury · This month and last</label></div>' +
      (current.watch.some((s) => Market.kind(s) === 'crypto')
        ? '<div class="island"><h3>Coinbase · Closed UTC days</h3>' + choices('crypto') + '</div>'
        : '') +
      '<div class="island"><h3>Alpha Vantage · Raw US closes</h3><p class="helptext">Each selected symbol uses one request. Check your plan and limits first.</p><div class="buttonrow"><button class="secondary" id="keySet"></button><button class="secondary" id="keyClear">Clear key</button></div>' +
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
    '<p role="status"></p><p class="subtext">Closing this window stops remaining requests and discards results. A started request may count toward your quota.</p>',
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
        errors.push(symbol + ' skipped after an equity request failed.');
        continue;
      }
      const via = Market.vendor[kind];
      $('p', b).textContent = i + 1 + ' of ' + jobs.length + ' · ' + via + ' · ' + symbol;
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
        errors.push(via + ' · ' + symbol + ' · ' + (e.message || e));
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
  const lines = [...good].map(
    ([s, end]) =>
      s +
      ' · ' +
      next.tape[s].via +
      ' through ' +
      end +
      (end < next.tape[s].points.at(-1)[0] ? ' · newer saved date kept' : '')
  );
  sheet(
    'Review daily data',
    (lines.length
      ? '<p>Matching dates will be replaced. The latest 120 observations are kept per symbol.</p>'
      : '<p>No observations received. Your desk is unchanged.</p>') +
      (switched.length
        ? '<p class="warn">Replaces all manual history for ' + esc(switched.join(', ')) + '.</p>'
        : '') +
      errors.map((e) => '<p class="warn">' + esc(e) + '</p>').join('') +
      lines.map((l) => '<p class="helptext">' + esc(l) + '</p>').join(''),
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
