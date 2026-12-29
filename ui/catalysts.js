'use strict';
const eventLabel = (e) => (e.symbol ? e.symbol + ' · ' : '') + e.title;
function openCatalysts() {
  marketDemo = false;
  marketTab = 'catalysts';
  goArea('markets');
}
function catalystPage(root) {
  const sim = marketDemo;
  root.innerHTML =
    '<section class="marketChart panel"><header class="deskBar"><h2>Upcoming</h2><button class="primary" id="addEvent">' +
    (sim ? 'Open my calendar' : 'New catalyst') +
    '</button></header>' +
    '<div id="futureEvents"></div></section><aside class="marketChart panel"><h2>Past</h2><div id="earlierEvents"></div></aside>';
  on('#addEvent', sim ? openCatalysts : () => editCatalyst(), root);
  const today = dayKey(),
    events = sim ? [] : S.markets.events;
  const rows = (sel, items, empty) => {
    const list = $(sel, root);
    if (!items.length) list.append(make('p', { class: 'helptext' }, empty));
    for (const e of items) {
      const row = make(
        'button',
        { class: 'eventReading' },
        '<span>' + marketDay(e.day) + '</span><b>' + esc(eventLabel(e)) + '</b>'
      );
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
    'After an event, return here to compare your thesis with the outcome.'
  );
  root.append(
    make(
      'p',
      { class: 'subtext' },
      'Personal calendar · Dates are entered manually. Verify with the issuer or agency before a call.'
    )
  );
}
function editCatalyst(old = null) {
  const b = sheet(
    old ? 'Edit catalyst' : 'New catalyst',
    field('Event', 'eventTitle', old?.title || '', 'maxlength="140" autofocus') +
      field('Local date', 'eventDay', old?.day || dayKey(), 'type="date"') +
      field(
        'Ticker or tenor · Optional',
        'eventSymbol',
        old?.symbol || '',
        'maxlength="12" placeholder="NVDA, SOXX, US10Y"'
      ) +
      '<label class="field"><span>Source, question, result and follow-up</span><textarea class="edit" id="eventNotes" rows="4" maxlength="3000"></textarea></label>' +
      '<label><input type="checkbox" id="eventBrief"> Include title in the Jarvis brief on that day and the day before</label>',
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
}
function catalystDetails(e) {
  const text = marketDay(e.day) + ' · ' + eventLabel(e) + (e.notes ? '\n' + e.notes : '');
  const b = sheet(
    'Market catalyst',
    '<p class="lines">' +
      esc(text) +
      '</p>' +
      '<div class="buttonrow"><button class="secondary" id="prepBlock">Find prep time</button><button class="secondary" id="addBriefNote">Add to call sheet</button></div>',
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
