'use strict';
const eventLabel = (e) => (e.symbol ? e.symbol + ' · ' : '') + e.title;
function openCatalysts() {
  marketDemo = false;
  marketTab = 'catalysts';
  goArea('markets');
}
// Whole days between two local dates, and a short countdown that reads at a glance.
const daysApart = (from, to) => Math.round((fromKey(to) - fromKey(from)) / 864e5);
function countdown(day, today = dayKey()) {
  const n = daysApart(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  const span = Math.abs(n),
    words =
      span < 14
        ? span + ' days'
        : span < 63
          ? Math.round(span / 7) + ' weeks'
          : Math.round(span / 30.4) + ' months';
  return n > 0 ? 'In ' + words : words + ' ago';
}
// A calendar leaf: month, day number, weekday.
const dateLeaf = (day) =>
  '<span class="dateLeaf" aria-hidden="true"><small>' +
  displayDay(day, { month: 'short' }) +
  '</small><b>' +
  Number(day.slice(8)) +
  '</b><small>' +
  displayDay(day, { weekday: 'short' }) +
  '</small></span>';
function catalystPage(root) {
  const sim = marketDemo;
  root.innerHTML =
    '<section class="marketChart panel eventPanel"><header class="deskBar"><h2>Upcoming</h2><button class="primary" id="addEvent">' +
    (sim ? 'Open my calendar' : ico('plus') + 'New catalyst') +
    '</button></header>' +
    '<div id="futureEvents"></div></section><aside class="marketChart panel eventPanel"><h2>Past</h2><div id="earlierEvents"></div></aside>';
  on('#addEvent', sim ? openCatalysts : () => editCatalyst(), root);
  const today = dayKey(),
    events = sim ? [] : S.markets.events;
  const rows = (sel, items, empty, past) => {
    const list = $(sel, root);
    if (!items.length)
      list.append(
        make(
          'div',
          { class: 'eventsEmpty' },
          '<span class="emptyBadge">' + ico(past ? 'notes' : 'calendar') + '</span><p>' + esc(empty) + '</p>'
        )
      );
    for (const e of items) {
      const n = daysApart(today, e.day),
        soon = n >= 0 && n <= 2;
      const row = make(
        'button',
        { class: 'eventReading' + (past ? ' past' : '') + (soon ? ' soon' : '') },
        dateLeaf(e.day) +
          '<span class="eventText"><b>' +
          esc(e.title) +
          '</b><span class="eventMeta">' +
          (e.symbol ? '<em class="symChip">' + esc(e.symbol) + '</em>' : '') +
          '<span class="when">' +
          countdown(e.day, today) +
          '</span>' +
          (e.brief ? '<span class="inBrief">In brief</span>' : '') +
          '</span>' +
          (e.notes.trim()
            ? '<small class="eventNote">' + esc(e.notes.trim().split('\n')[0]) + '</small>'
            : '') +
          '</span>'
      );
      row.title = marketDay(e.day) + ' · ' + eventLabel(e);
      row.onclick = () => catalystDetails(e);
      list.append(row);
    }
  };
  rows(
    '#futureEvents',
    events.filter((e) => e.day >= today),
    sim
      ? 'Open your desk to record real events.'
      : 'Choose an earnings call, rate decision or product launch. Enter its date from a source you trust.'
  );
  rows(
    '#earlierEvents',
    events.filter((e) => e.day < today).reverse(),
    'After an event, return here to compare your thesis with the outcome.',
    true
  );
  root.append(
    make(
      'p',
      { class: 'subtext eventFoot' },
      'Personal calendar · Dates are entered manually. Verify with the issuer or agency before a call.'
    )
  );
}
function editCatalyst(old = null) {
  const b = sheet(
    old ? 'Edit catalyst' : 'New catalyst',
    field(
      'Event',
      'eventTitle',
      old?.title || '',
      'maxlength="140" autofocus placeholder="CPI release, NVDA earnings, FOMC decision"'
    ) +
      '<div class="grid2">' +
      field('Local date', 'eventDay', old?.day || dayKey(), 'type="date"') +
      field(
        'Ticker or tenor · Optional',
        'eventSymbol',
        old?.symbol || '',
        'maxlength="12" placeholder="NVDA, SOXX, US10Y"'
      ) +
      '</div><p class="subtext eventWhen"></p>' +
      '<label class="field"><span>Source, question, result and follow-up</span><textarea class="edit" id="eventNotes" rows="4" maxlength="3000" placeholder="Source: issuer or agency calendar&#10;Question: what would change the view?&#10;Result and follow-up after the event"></textarea></label>' +
      '<label class="choiceRow"><input type="checkbox" id="eventBrief"> Include the title in the Jarvis brief on that day and the day before</label>',
    [
      cancel,
      [
        'Save event',
        () => {
          const all = S.markets.events;
          if (old && !all.includes(old)) throw Error('This event changed. Reopen it to edit.');
          const entry = {
            id: old?.id || uid(),
            title: $('#eventTitle', b).value.trim(),
            day: $('#eventDay', b).value,
            symbol: $('#eventSymbol', b).value.trim().toUpperCase(),
            notes: $('#eventNotes', b).value,
            brief: $('#eventBrief', b).checked,
          };
          const events = Market.catalysts([...all.filter((e) => e !== old), entry]);
          hideSheet();
          changeTape({ ...S.markets, events });
        },
        'primary',
      ],
    ]
  );
  $('#eventNotes', b).value = old?.notes || '';
  $('#eventBrief', b).checked = !!old?.brief;
  // A readout under the date, so "01/08/2027" also reads as "Friday, January 8 · In 6 days".
  const date = $('#eventDay', b),
    when = $('.eventWhen', b);
  const readout = () =>
    (when.textContent = isDay(date.value)
      ? displayDay(date.value, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) +
        ' · ' +
        countdown(date.value)
      : 'Choose a date.');
  date.oninput = readout;
  readout();
}
function catalystDetails(e) {
  const text = marketDay(e.day) + ' · ' + eventLabel(e) + (e.notes ? '\n' + e.notes : '');
  const b = sheet(
    e.title,
    '<div class="eventHead">' +
      dateLeaf(e.day) +
      '<div><b>' +
      displayDay(e.day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) +
      '</b><span class="eventMeta">' +
      (e.symbol ? '<em class="symChip">' + esc(e.symbol) + '</em>' : '') +
      '<span class="when">' +
      countdown(e.day) +
      '</span>' +
      (e.brief ? '<span class="inBrief">In Jarvis brief</span>' : '') +
      '</span></div></div>' +
      (e.notes.trim()
        ? '<p class="lines eventNotes">' + esc(e.notes) + '</p>'
        : '<p class="subtext">No notes yet. Add the source, your question, and the result after the event.</p>') +
      '<div class="buttonrow"><button class="secondary" id="prepBlock">' +
      ico('calendar') +
      'Find prep time</button><button class="secondary" id="addBriefNote">' +
      ico('noteadd') +
      'Add to call sheet</button></div>',
    [
      [
        'Delete',
        () =>
          ask(
            'Delete this event?',
            eventLabel(e),
            'Delete',
            () => {
              changeTape({ ...S.markets, events: S.markets.events.filter((row) => row !== e) });
            },
            true
          ),
        'secondary lead danger',
      ],
      ['Edit', () => editCatalyst(e)],
      done,
    ]
  );
  on('#prepBlock', () => suggestTime('Review ' + eventLabel(e), 25), b);
  on(
    '#addBriefNote',
    () => {
      const sheet = [S.markets.sheet, 'Personal notes · ' + text].filter(Boolean).join('\n\n');
      if (sheet.length > 12000) throw Error('Shorten the call sheet before appending.');
      hideSheet();
      marketTab = 'call';
      changeTape({ ...S.markets, sheet });
      $('#deskNotes')?.focus();
    },
    b
  );
}
