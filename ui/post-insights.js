'use strict';
function creatorStats(root) {
  const key = studio.service || '',
    report = Creator.summary(S.posts, key);
  const count = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
  const showRate = (n) => (n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));
  root.innerHTML =
    '<header class="deskBar"><button id="returnStudio" class="mutelink">' +
    ico('prev') +
    'Creator Studio</button>' +
    '<select id="analyzePlatform" aria-label="Platform" class="select"><option value="">Both platforms</option><option value="ig">Instagram</option><option value="tt">TikTok</option></select>' +
    '</header><h1>Post analytics</h1><p class="subtext">Private log · Latest cumulative reading for each manually recorded post.</p>' +
    '<div class="postStats"></div><div class="deskBar studioTabs"><h2>Compare posts</h2>' +
    '<select class="select" id="compareMetric" aria-label="Rank by"><option value="views">Views</option><option value="rate">Interactions per 100 views</option><option value="follows">Follows</option></select></div>' +
    '<section id="insightRows" class="studioPanel"></section><p class="subtext">Interactions include likes, comments, shares and saves. The combined rate uses total interactions per 100 views for posts with all four counts and positive views. Platforms may count views differently.</p>';
  on(
    '#returnStudio',
    () => {
      studio.stats = false;
      compose();
    },
    root
  );
  const service = $('#analyzePlatform', root),
    order = $('#compareMetric', root);
  service.value = key;
  order.value = studio.metric || 'views';
  service.onchange = () => {
    studio.service = service.value;
    renderCreator();
    $('#analyzePlatform').focus();
  };
  order.onchange = () => {
    studio.metric = order.value;
    renderCreator();
    $('#compareMetric').focus();
  };
  const coverage = (n) => n + ' of ' + report.rows.length + ' posts';
  const boxes = $('.postStats', root);
  for (const [label, value, detail] of [
    ['Posted', count(report.rows.length), 'Platform entries'],
    ['Views', report.viewPosts ? count(report.views) : '—', coverage(report.viewPosts)],
    ['Interactions per 100 views', showRate(report.rate), coverage(report.ratePosts)],
  ])
    boxes.append(
      make(
        'div',
        { class: 'studioPanel' },
        '<h3>' +
          label +
          '</h3>' +
          (value === '—' ? '<strong class="novalue">No data</strong>' : '<strong>' + value + '</strong>') +
          '<span>' +
          detail +
          '</span>'
      )
    );
  const rows = $('#insightRows', root);
  if (!report.rows.length)
    return rows.append(
      make(
        'p',
        { class: 'helptext' },
        'After publishing, choose Mark posted in a project. Log the totals shown on that platform here.'
      )
    );
  const metric = (x) => (order.value === 'rate' ? x.rate : x.counts?.[order.value]);
  const ranked = report.rows.sort((a, b) => (metric(b) ?? -1) - (metric(a) ?? -1));
  const max = metric(ranked[0]) || 1;
  for (const row of ranked) {
    const { p, k, counts } = row;
    const n = metric(row);
    const card = make(
      'button',
      { class: 'insightRow' },
      '<span><b>' +
        esc(Creator.label(p)) +
        '</b><small>' +
        Creator.brand[k] +
        (counts ? ' · As of ' + studioDay(counts.day) : ' · Add a reading') +
        '</small></span>' +
        '<i aria-hidden="true"></i><b>' +
        (order.value === 'rate' ? showRate(n) : count(n)) +
        '</b>'
    );
    card.style.setProperty('--share', (100 * (n || 0)) / max + '%');
    card.onclick = () => metricHistory(p, k);
    rows.append(card);
  }
}
function metricHistory(p, k) {
  const rows = p[k].stats;
  const b = sheet(
    Creator.brand[k] + ' · Readings',
    '<h3>' +
      esc(Creator.label(p)) +
      '</h3>' +
      '<p class="subtext">Use the running totals for this post. The most recent date appears in Analytics. Select a reading to correct it.</p>',
    [
      done,
      [
        'Open project',
        () => {
          hideSheet();
          studio.stats = false;
          compose(p, k);
        },
      ],
      ['Add reading', () => editCounts(p, k), 'primary'],
    ]
  );
  for (const item of rows.slice().reverse()) {
    const summary = Object.entries(Creator.totals)
      .filter(([s]) => item[s] != null)
      .map(([s, t]) => item[s].toLocaleString('en-US') + ' ' + t.toLowerCase())
      .join(' · ');
    const card = make(
      'button',
      { class: 'eventReading' },
      '<b>' + studioDay(item.day) + '</b><span>' + summary + '</span>'
    );
    card.onclick = () => editCounts(p, k, item);
    b.append(card);
  }
}
function editCounts(p, k, old = null) {
  const c = p[k];
  const update = (rows) => {
    if (!S.posts.includes(p) || !c.posted) throw Error('Reopen this project.');
    c.stats = Creator.snapshots(rows);
    save();
    renderCreator();
    metricHistory(p, k);
  };
  const b = sheet(
    'Log totals · ' + Creator.brand[k],
    '<p>' +
      esc(Creator.label(p)) +
      '</p>' +
      field('As of', 'statsDay', old?.day || dayKey(), 'type="date"') +
      '<div class="countFields">' +
      Object.entries(Creator.totals)
        .map(([key, title]) =>
          field(title, 'm-' + key, old?.[key] ?? '', 'inputmode="numeric" maxlength="11"')
        )
        .join('') +
      '</div>' +
      '<p class="subtext">Leave unknown counts blank. Enter 0 only when the platform shows zero. Use follows attributed to this post.</p>',
    [
      cancel,
      ...(old
        ? [
            [
              'Remove',
              () =>
                ask(
                  'Remove this reading?',
                  studioDay(old.day) + ' · ' + Creator.brand[k],
                  'Remove',
                  () => update(c.stats.filter((s) => s !== old)),
                  true
                ),
            ],
          ]
        : []),
      [
        'Save totals',
        () => {
          const day = $('#statsDay', b).value;
          if (day > dayKey() || day < dayKey(new Date(c.posted)))
            throw Error('Choose a day between posting and today.');
          const reading = { day };
          for (const key of Object.keys(Creator.totals)) {
            const val = $('#m-' + key, b).value.trim();
            if (!val) continue;
            if (!/^\d+$/.test(val)) throw Error('Enter counts as whole numbers, without separators.');
            reading[key] = Number(val);
          }
          if (c.stats.some((s) => s !== old && s.day === day))
            throw Error('There is already a reading for this day. Open it to edit.');
          update([...c.stats.filter((s) => s !== old), reading]);
        },
        'primary',
      ],
    ]
  );
}
