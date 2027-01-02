'use strict';
// Example data is generated in memory. It is never imported, saved, or used by Jarvis.
let showSampleHealth = false,
  healthDate = '',
  period = 7,
  metric = 'steps';
const dailyKeys = ['steps', 'energy', 'minutes'];
// Daily totals read best as bars; body measures (sleep, heart rate, HRV) as a line.
const barKeys = ['steps', 'energy', 'minutes', 'distance', 'workouts'];
const sessionWord = (n) => (n === 1 ? 'session' : 'sessions');
function mockHistory() {
  const days = {};
  daysEnding(dayKey(), 90).forEach((day, i) => {
    const x = Math.sin(i * 2.04),
      y = Math.cos(i * 0.92);
    const steps = Math.round(8400 + 2260 * x + 1360 * y);
    const row = {
      steps,
      distance: steps * 0.00073,
      energy: Math.round(430 + 141 * x + 104 * y),
      minutes: Math.round(38 + 13 * x + 17 * y),
      sleep: 7.6 + 0.51 * y + 0.42 * x,
      rhr: 57 + y * 4 - x * 2,
      hrv: 53 + 8.3 * x + 3 * y,
      workouts: steps > 7200 ? 1 : 0,
    };
    if (day === dayKey())
      Object.assign(row, {
        steps: 7684,
        minutes: 26,
        energy: 347,
        distance: 5.3,
        sleep: 7.65,
        hrv: 58,
        rhr: 56,
        workouts: 1,
      });
    days[day] = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, { source: 'Example', value: v }]));
  });
  return days;
}
function measurement(k, val, compact = false) {
  if (!Number.isFinite(val)) return '—';
  if (k === 'sleep') {
    const mins = Math.round(val * 60);
    return compact ? val.toFixed(1) + ' h' : Math.floor(mins / 60) + 'h ' + two(mins % 60) + 'm';
  }
  return val.toLocaleString('en-US', {
    maximumFractionDigits: ['distance', 'hrv', 'rhr'].includes(k) ? 1 : 0,
  });
}
function unit(k) {
  return ['steps', 'sleep', 'workouts'].includes(k) ? '' : metrics[k].unit;
}
// Display only: a calm label instead of a bold dash when a day has no reading.
const noReading = '<span class="novalue">No data</span>';
function lastReading(history, days, k) {
  for (let i = days.length - 1; i >= 0; i--) {
    const v = history[days[i]]?.[k]?.value;
    if (Number.isFinite(v)) return { day: days[i], value: v };
  }
  return null;
}
const latestDate = (hist) => Object.keys(hist).sort().pop() || dayKey();
function drawRings(row, limits) {
  const curves = dailyKeys
    .map((k, i) => {
      const r = 84 - i * 19,
        length = 2 * Math.PI * r,
        m = metrics[k];
      const v = clamp((row[k]?.value ?? 0) / limits[k], 0, 1),
        end = (v - 0.25) * 2 * Math.PI;
      const circle =
        '<circle cx="100" cy="100" r="' + r + '" stroke="' + m.color + '" stroke-width="13" fill="none" ';
      // Track: a neutral groove with a faint tint, so empty rings read as slots, not olive/brown stains.
      return (
        '<circle class="ringTrack" cx="100" cy="100" r="' +
        r +
        '" stroke-width="13" fill="none"/>' +
        circle +
        'class="ringTint" opacity=".07"/>' +
        (v
          ? circle +
            'class="ring" transform="rotate(-90 100 100)" stroke-linecap="round" stroke-dasharray="' +
            length * v +
            ' ' +
            length +
            '"/>' +
            '<circle cx="' +
            (100 + r * Math.cos(end)) +
            '" cy="' +
            (100 + r * Math.sin(end)) +
            '" r="3.4" fill="#fff" fill-opacity=".84"/>'
          : '')
      );
    })
    .join('');
  return (
    '<svg viewBox="0 0 200 200" aria-hidden="true">' +
    curves +
    '<path d="M80 101h11l7-15 8 29 6-14h8" fill="none" stroke="white" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>'
  );
}
function sparkline(k, data) {
  const values = data.filter(Number.isFinite);
  // Same footprint with or without readings, so card values never jump.
  if (!values.length)
    return '<svg class="sparkEmpty" aria-hidden="true" viewBox="0 0 150 31" preserveAspectRatio="none"><path d="M4 27H146" stroke="currentColor" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/></svg>';
  const hi = Math.max(...values),
    lo = Math.min(...values);
  // Sessions are counts: one small column per day, a stub for a logged rest day.
  if (k === 'workouts')
    return (
      '<svg aria-hidden="true" viewBox="0 0 150 31" preserveAspectRatio="none"><path class="sparkBase" d="M4 29.5H146" stroke="currentColor" vector-effect="non-scaling-stroke"/>' +
      data
        .map((v, i) =>
          Number.isFinite(v)
            ? '<rect x="' +
              (4 + (i * 142) / data.length + 1.5).toFixed(2) +
              '" width="' +
              (142 / data.length - 3).toFixed(2) +
              '" y="' +
              (v ? 29 - (24 * v) / Math.max(hi, 1) : 27.5).toFixed(2) +
              '" height="' +
              (v ? (24 * v) / Math.max(hi, 1) : 1.5).toFixed(2) +
              '" fill="currentColor" opacity="' +
              (v ? 0.9 : 0.35) +
              '"/>'
            : ''
        )
        .join('') +
      '</svg>'
    );
  let cont = false,
    d = '',
    dots = '';
  data.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      cont = false;
      return;
    }
    const x = 4 + (i * 142) / (data.length - 1),
      y = hi === lo ? 15 : 4 + (22 * (hi - v)) / (hi - lo);
    d += (cont ? ' L' : 'M') + x + ' ' + y;
    cont = true;
    dots += '<circle cx="' + x + '" cy="' + y + '" r="1.4" fill="currentColor"/>';
  });
  return (
    '<svg aria-hidden="true" viewBox="0 0 150 31" preserveAspectRatio="none"><path class="sparkBase" d="M4 29.5H146" stroke="currentColor" vector-effect="non-scaling-stroke"/><path d="' +
    d +
    '" stroke-width="1.65" fill="none" stroke="currentColor" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
    dots +
    '</svg>'
  );
}
function renderHealth() {
  if (S.area !== 'health') return;
  const example = showSampleHealth,
    history = example ? mockHistory() : S.health;
  if (!healthDate) healthDate = latestDate(history);
  const row = history[healthDate] || {},
    limits = example ? defaultGoals : S.goals;
  const el = $('#healthSpace');
  el.innerHTML =
    '<div class="dashboard healthdash">' +
    '<header class="dashTitle"><h1>Health &amp; fitness</h1><div class="buttonrow">' +
    '<button id="demoHealth" class="' +
    (example ? 'example' : 'secondary') +
    '">' +
    (example ? 'Example data · Use mine' : 'View example') +
    '</button>' +
    '<button id="logHealth" class="secondary">' +
    ico('pencil') +
    'Log day</button>' +
    '<button id="connectHealth" class="primary">' +
    ico('phone') +
    'Connect</button></div></header>' +
    '<div class="period">' +
    iconbtn('prev', 'Previous day') +
    '<input type="date" class="dateField" id="healthDay" aria-label="Day to view" value="' +
    healthDate +
    '">' +
    iconbtn('next', 'Next day') +
    '<button class="go-today">Today</button><span class="dayReadout">' +
    displayDay(healthDate, { weekday: 'long', month: 'long', day: 'numeric' }) +
    (example ? ' · Example' : '') +
    '</span><span class="stretch"></span><button class="secondary records">' +
    ico('receipt') +
    'Records</button></div>' +
    '<div class="healthpanels"><article class="dashCard movement"><div class="cardtop"><h3>' +
    ico('pulse') +
    'Daily movement</h3>' +
    '<button class="mutelink goalsbutton">' +
    ico('target') +
    'Targets</button></div>' +
    '<div class="ringspan"><div class="rings">' +
    drawRings(row, limits) +
    '</div><div class="ringdata"></div></div></article>' +
    '<article class="dashCard trend"></article></div><article class="dashCard targetTrack"></article><div class="metricgrid"></div>' +
    '<div class="healthNote"><span>' +
    ico('shield') +
    (example
      ? 'Sample measurements. Switch to your records to log or import a day.'
      : 'Local daily totals, kept on this device. Days without a reading show No data.') +
    '</span><button class="mutelink" id="clearHealth">' +
    (example ? 'Use my records' : 'Manage records') +
    '</button></div></div>';
  function select(day) {
    if (isDay(day)) {
      healthDate = day;
      renderHealth();
    }
  }
  on('.period .iconbutton', () => select(shiftDay(healthDate, -1)), el);
  on('.period .iconbutton:nth-of-type(2)', () => select(shiftDay(healthDate, 1)), el).disabled =
    healthDate >= dayKey() && healthDate >= latestDate(history);
  $('#healthDay').onchange = (e) => select(e.target.value);
  on('.go-today', () => select(dayKey()), el).disabled = healthDate === dayKey();
  on('#demoHealth', toggleHealthDemo);
  on('#clearHealth', example ? toggleHealthDemo : healthActions);
  on('#logHealth', () => logDay(example ? dayKey() : healthDate));
  on('#connectHealth', healthConnect);
  on('.goalsbutton', goalSettings, el);
  on('.records', () => recordTable(history, example), el);
  const change = (k) => {
    metric = k;
    renderHealth();
    if (small()) $('.trend').scrollIntoView({ block: 'start', behavior: lessMotion() ? 'auto' : 'smooth' });
  };
  for (const k of dailyKeys) {
    const m = metrics[k],
      v = row[k]?.value;
    const b = make(
      'button',
      {
        class: 'ringmetric',
        'aria-pressed': String(k === metric),
        title: m.label + ' trend · ' + (row[k]?.source || 'No data'),
      },
      '<span>' +
        ico(m.icon) +
        m.label +
        '</span><div>' +
        (Number.isFinite(v)
          ? '<b>' +
            measurement(k, v) +
            '</b> <small>/ ' +
            measurement(k, limits[k]) +
            ' ' +
            unit(k) +
            '</small>'
          : noReading + ' <small>· Target ' + measurement(k, limits[k]) + ' ' + m.unit + '</small>') +
        '</div>'
    );
    b.style.setProperty('--tone', m.color);
    b.onclick = () => change(k);
    $('.ringdata', el).append(b);
  }
  const recent = daysEnding(healthDate, 14);
  const secondary = ['sleep', 'rhr', 'hrv', 'distance', 'workouts'];
  for (const k of secondary) {
    const m = metrics[k],
      v = row[k]?.value,
      has = Number.isFinite(v);
    // Without a reading on this day, the footer points to the latest one in the last two weeks.
    const last = has ? null : lastReading(history, recent, k);
    const week =
      k === 'workouts'
        ? daysEnding(healthDate, 7).reduce((n, d) => n + (history[d]?.workouts?.value || 0), 0)
        : 0;
    const foot = has
      ? k === 'workouts'
        ? week + ' ' + sessionWord(week) + ' in 7 days'
        : esc(row[k].source)
      : last
        ? 'Last ' +
          measurement(k, last.value) +
          (k === 'workouts' ? (last.value === 1 ? ' session' : ' sessions') : unit(k) ? ' ' + unit(k) : '') +
          ' · ' +
          displayDay(last.day)
        : 'No readings in 14 days';
    const b = make(
      'button',
      {
        class: 'metcard dashCard ' + (metric === k ? 'picked' : '') + (has ? '' : ' empty'),
        title: m.label + ' trend · ' + (row[k]?.source || 'No data'),
      },
      '<span>' +
        ico(m.icon) +
        esc(m.label) +
        '</span>' +
        '<div class="metvalue">' +
        (has
          ? '<strong>' +
            measurement(k, v) +
            '</strong> <small>' +
            (k === 'workouts' ? sessionWord(v) : unit(k)) +
            '</small>'
          : noReading) +
        '</div>' +
        sparkline(
          k,
          recent.map((d) => history[d]?.[k]?.value)
        ) +
        '<small class="metfoot">' +
        foot +
        '</small>'
    );
    b.style.setProperty('--tone', m.color);
    b.onclick = () => change(k);
    $('.metricgrid', el).append(b);
  }
  trend($('.trend', el), history);
  weeklyTarget($('.targetTrack', el), history, limits, select);
}

let targetKey = 'minutes';
function weeklyTarget(card, history, limits, selectDay) {
  const k = targetKey,
    m = metrics[k],
    target = limits[k],
    data = targetProgress(history, k, healthDate, target);
  card.style.setProperty('--tone', m.color);
  card.innerHTML =
    '<div class="targetCopy"><header><h3>Target history</h3><select class="select" aria-label="Weekly target metric">' +
    dailyKeys.map((id) => '<option value="' + id + '">' + metrics[id].label + '</option>').join('') +
    '</select></header>' +
    '<p>' +
    (data.recorded
      ? '<b>' + data.hits + ' of ' + data.recorded + '</b> recorded days met your current target'
      : 'No readings in these seven days') +
    ' · ' +
    measurement(k, target) +
    ' ' +
    m.unit +
    '</p><small></small></div><div class="targetDates"></div>' +
    '<button class="secondary planWorkout">' +
    ico('calendar') +
    'Plan a workout</button>';
  const input = $('select', card);
  input.value = k;
  input.onchange = () => {
    targetKey = input.value;
    weeklyTarget(card, history, limits, selectDay);
    $('select', card).focus({ preventScroll: true });
  };
  const magnitude = Math.round(Math.abs(data.delta || 0) * 10) / 10;
  const change =
    data.delta === null
      ? 'No matched days a week earlier.'
      : (magnitude === 0 ? '' : data.delta > 0 ? '+' : '−') +
        magnitude.toLocaleString('en-US', { maximumFractionDigits: 1 }) +
        ' ' +
        m.unit +
        ' per day vs. a week earlier · ' +
        data.matched +
        ' matched';
  $('small', card).textContent = change + (healthDate === dayKey() ? ' · Today may be partial' : '');
  for (const { day, reading } of data.days) {
    const desc =
      displayDay(day) +
      ' · ' +
      (reading ? measurement(k, reading.value) + ' ' + m.unit + ' · ' + reading.source : 'No reading');
    const met = reading && reading.value >= target;
    const button = make(
      'button',
      { title: desc, 'aria-label': desc, 'data-date': day },
      '<span>' +
        displayDay(day, { weekday: 'narrow' }) +
        '</span>' +
        '<span class="targetRing ' +
        (!reading ? 'unrecorded' : met ? 'met' : '') +
        '">' +
        (met ? ico('check') : reading ? Number(day.slice(8)) : '') +
        '</span>'
    );
    button.style.setProperty('--pct', Math.min(100, (100 * (reading?.value || 0)) / target) + '%');
    button.onclick = () => {
      metric = k;
      selectDay(day);
      $('.targetTrack [data-date="' + day + '"]')?.focus({ preventScroll: true });
    };
    $('.targetDates', card).append(button);
  }
  on('.planWorkout', () => suggestTime('Workout', 30), card);
}
function toggleHealthDemo() {
  showSampleHealth = !showSampleHealth;
  healthDate = '';
  renderHealth();
}
function trend(box, history) {
  const k = metric,
    m = metrics[k],
    dates = daysEnding(healthDate, period);
  const rows = dates.map((day) => history[day]?.[k]);
  const values = rows.map((x) => x?.value).filter(Number.isFinite);
  const average = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  const limits = showSampleHealth ? defaultGoals : S.goals,
    target = dailyKeys.includes(k) ? limits[k] : null,
    bars = barKeys.includes(k);
  const total = values.reduce((s, v) => s + v, 0),
    hits = target ? values.filter((v) => v >= target).length : 0;
  box.style.setProperty('--tone', m.color);
  // With nothing to plot, the empty state speaks alone (no repeated value/footer lines).
  box.classList.toggle('noValues', !values.length);
  box.innerHTML =
    '<div class="cardtop"><button class="mutelink metricSel">' +
    ico(m.icon) +
    '<b>' +
    esc(m.label) +
    '</b>' +
    ico('down') +
    '</button><div class="periodswitch">' +
    [7, 30, 90]
      .map(
        (n) =>
          '<button data-n="' +
          n +
          '" aria-label="' +
          n +
          ' days" class="' +
          (period === n ? 'chosen' : '') +
          '">' +
          n +
          'd</button>'
      )
      .join('') +
    '</div></div>' +
    '<div class="nowval"><strong></strong> <small></small><em class="nowNote"></em></div><div class="chartFrame"></div><div class="statsFoot"><span class="origin"></span>' +
    '<span>' +
    (!values.length
      ? 'No readings in ' + period + ' days'
      : k === 'workouts'
        ? total + ' ' + sessionWord(total) + ' · ' + values.length + ' of ' + period + ' days logged'
        : measurement(k, average) +
          ' ' +
          unit(k) +
          ' avg · ' +
          (target
            ? 'Target met ' + hits + ' of ' + values.length + (values.length === 1 ? ' day' : ' days')
            : values.length + (values.length === 1 ? ' day' : ' days'))) +
    '</span></div>';
  on(
    '.metricSel',
    (b) =>
      menu(
        b,
        Object.entries(metrics).map(([key, spec]) => [
          spec.label,
          () => {
            metric = key;
            renderHealth();
          },
          spec.icon,
          key === k ? '✓' : '',
        ])
      ),
    box
  );
  $$('[data-n]', box).forEach(
    (btn) =>
      (btn.onclick = () => {
        period = +btn.dataset.n;
        trend(box, history);
      })
  );
  const plot = $('.chartFrame', box);
  const show = (i) => {
    const v = rows[i]?.value,
      has = Number.isFinite(v);
    $('.nowval', box).classList.toggle('empty', !has);
    $('.nowval strong', box).textContent = has ? measurement(k, v) : 'No data';
    $('.nowval small', box).textContent = has ? (k === 'workouts' ? sessionWord(v) : unit(k)) : '';
    // Share of today's target, so the headline number carries its context.
    // Never round a miss up to 100%.
    const share = has && target ? Math.round((100 * v) / target) : 0;
    $('.nowNote', box).textContent =
      has && target ? (v < target ? Math.min(share, 99) : share) + '% of target' : '';
    $('.nowNote', box).classList.toggle('met', has && !!target && v >= target);
    $('.origin', box).textContent = displayDay(dates[i]) + ' · ' + (rows[i]?.source || 'No data');
  };
  show(period - 1);
  if (!values.length) {
    const first = !Object.keys(history).length;
    plot.classList.add('chartEmpty');
    plot.innerHTML =
      '<div class="healthEmpty"><span class="emptyBadge">' +
      ico(m.icon) +
      '</span><h4>' +
      (first ? 'Start your health log' : 'No ' + m.label.toLowerCase() + ' in these ' + period + ' days') +
      '</h4><p class="helptext">' +
      (first
        ? 'Log a day by hand or import a summary from your iPhone. Everything stays on this device.'
        : 'Pick a longer range or another metric, or log a day.') +
      '</p><div class="buttonrow">' +
      (first
        ? '<button class="primary" data-empty="log">' +
          ico('pencil') +
          'Log day</button><button class="secondary" data-empty="import">Import a summary</button>'
        : (period < 90 ? '<button class="secondary" data-empty="wider">Show 90 days</button>' : '') +
          '<button class="secondary" data-empty="log">' +
          ico('pencil') +
          'Log day</button>') +
      '</div></div>';
    on('[data-empty="import"]', healthConnect, plot);
    on('[data-empty="log"]', () => logDay(showSampleHealth ? dayKey() : healthDate), plot);
    on(
      '[data-empty="wider"]',
      () => {
        period = 90;
        trend(box, history);
      },
      plot
    );
    return;
  }
  const yTop = Math.max(...values, target || 0, 1) * 1.12,
    lo = bars ? 0 : Math.min(...values) * 0.8;
  // Bars keep a half-bar margin at each end so the first and last days are not clipped.
  const bw = bars ? Math.max(1.6, Math.min(44, (588 / period) * 0.62)) : 0;
  const x = (i) => 6 + bw / 2 + (i * (588 - bw)) / (period - 1),
    y = (v) => 132 - ((v - lo) * 127) / (yTop - lo);
  let polygon = '',
    group = '',
    line = '',
    dots = '',
    columns = '',
    began = false,
    prev = 0;
  if (bars)
    rows.forEach((row, i) => {
      if (!row) return;
      const v = row.value,
        top = Math.min(y(v), 132.5);
      // A logged zero keeps a stub on the baseline; a day with no record draws nothing.
      const met = !target || v >= target;
      columns +=
        '<path class="' +
        (met ? 'bar' : 'bar under') +
        '" d="M' +
        (x(i) - bw / 2).toFixed(2) +
        ' 134V' +
        top.toFixed(2) +
        'h' +
        bw.toFixed(2) +
        'V134Z"/>';
    });
  else
    // Only connect adjacent observed days. Do not interpolate missing records as zeros.
    rows.forEach((row, i) => {
      if (!row) {
        began = false;
        return;
      }
      const v = row.value;
      if (!began) group = 'M ' + x(i) + ' 134 ';
      line += (began ? 'L' : 'M') + x(i) + ' ' + y(v) + ' ';
      group += 'L ' + x(i) + ' ' + y(v) + ' ';
      if (!rows[i + 1]) polygon += group + 'L ' + x(i) + ' 134 Z ';
      if (period <= 7 || !began || !rows[i + 1])
        dots += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="3" fill="' + m.color + '"/>';
      began = true;
    });
  const pct = (v) => ((100 * y(v)) / 138).toFixed(2) + '%';
  const refs =
    (target
      ? '<span class="refLabel goal" style="top:' +
        pct(target) +
        '">Target ' +
        measurement(k, target) +
        '</span>'
      : '') +
    (values.length > 1 && k !== 'workouts'
      ? '<span class="refLabel avg" style="top:' +
        pct(average) +
        '">Avg ' +
        measurement(k, average, true) +
        '</span>'
      : '');
  plot.innerHTML =
    '<div class="trendPlot"><svg class="trendSvg" viewBox="0 0 600 138" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><linearGradient id="shadegrad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="' +
    m.color +
    '" stop-opacity=".35"/><stop offset="1" stop-color="' +
    m.color +
    '" stop-opacity=".015"/></linearGradient></defs>' +
    '<path d="M 0 134 H 600" stroke="#ffffff2e"/>' +
    (bars
      ? '<g fill="' + m.color + '">' + columns + '</g>'
      : '<path d="' +
        polygon +
        '" fill="url(#shadegrad)"/><path d="' +
        line +
        '" vector-effect="non-scaling-stroke" stroke-width="2.4" stroke-linejoin="round" stroke="' +
        m.color +
        '" fill="none"/>' +
        dots) +
    (values.length > 1 && k !== 'workouts'
      ? '<path class="avgLine" d="M 0 ' + y(average) + ' H 600" vector-effect="non-scaling-stroke"/>'
      : '') +
    (target
      ? '<path class="goalLine" d="M 0 ' +
        y(target) +
        ' H 600" stroke="' +
        m.color +
        '" vector-effect="non-scaling-stroke"/>'
      : '') +
    '<path class="cursor" stroke="#fff7"/><circle class="point" r="5" fill="' +
    m.color +
    '" stroke="#181e24" stroke-width="2"/></svg>' +
    refs +
    '</div><div class="chartlabels' +
    (bars && period === 7 ? ' atBars' : '') +
    '">' +
    [0, 1, 2, 3, 4, 5, 6]
      .map(
        (n) =>
          // Under the week's wide bars, each day sits centred on its own column.
          (bars && period === 7
            ? '<span style="left:' + ((100 * x(Math.round((n * (period - 1)) / 6))) / 600).toFixed(2) + '%">'
            : '<span>') +
          displayDay(
            dates[Math.round((n * (period - 1)) / 6)],
            period === 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
          ) +
          '</span>'
      )
      .join('') +
    '</div>';
  plot.classList.toggle('barChart', bars);
  plot.tabIndex = 0;
  plot.setAttribute('aria-label', m.label + ' chart. Move left and right to inspect days.');
  function cursor(i) {
    prev = i;
    const point = $('.point', plot);
    point.style.display = rows[i] ? '' : 'none';
    if (rows[i]) {
      point.setAttribute('cx', x(i));
      point.setAttribute('cy', Math.min(y(rows[i].value), 132));
    }
    $('.cursor', plot).setAttribute('d', 'M ' + x(i) + ' 4 V 134');
    show(i);
  }
  plot.onpointermove = (e) => {
    const r = plot.getBoundingClientRect();
    cursor(clamp(Math.round(((e.clientX - r.x) / r.width) * (period - 1)), 0, period - 1));
  };
  plot.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') cursor(period - 1);
  };
  plot.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      cursor(clamp(prev + (e.key === 'ArrowLeft' ? -1 : 1), 0, period - 1));
      $('#announcement').setAttribute('role', 'status');
      const v = rows[prev]?.value;
      toast(
        displayDay(dates[prev]) +
          ' · ' +
          (Number.isFinite(v) ? (measurement(k, v) + ' ' + unit(k)).trim() : 'No data'),
        1400
      );
    }
  };
  cursor(period - 1);
}
function recordTable(hist, example) {
  const k = metric,
    m = metrics[k],
    days = daysEnding(healthDate, period).reverse();
  const limits = example ? defaultGoals : S.goals,
    target = dailyKeys.includes(k) ? limits[k] : null;
  const logged = days.filter((d) => Number.isFinite(hist[d]?.[k]?.value));
  const vals = logged.map((d) => hist[d][k].value);
  const best = logged.reduce((a, d) => (!a || hist[d][k].value > hist[a][k].value ? d : a), '');
  // Heart rate is better low; every other record reads "best" as the highest day.
  const low =
    k === 'rhr' ? logged.reduce((a, d) => (!a || hist[d][k].value < hist[a][k].value ? d : a), '') : '';
  const top = Math.max(...vals, target || 0, 1e-9);
  const qty = (v) =>
    measurement(k, v) + (k === 'workouts' ? ' ' + sessionWord(v) : unit(k) ? ' ' + unit(k) : '');
  const stat = (label, value) => '<div><span>' + label + '</span><b>' + value + '</b></div>';
  const body = sheet(
    (example ? 'Example · ' : '') + m.label + ' records',
    '<div class="recordHead"><span>' +
      displayDay(days.at(-1)) +
      ' – ' +
      displayDay(days[0]) +
      '</span><div class="periodswitch">' +
      [7, 30, 90]
        .map(
          (n) =>
            '<button data-rn="' +
            n +
            '" aria-pressed="' +
            (period === n) +
            '" class="' +
            (period === n ? 'chosen' : '') +
            '">' +
            n +
            'd</button>'
        )
        .join('') +
      '</div></div>' +
      '<div class="recordStats">' +
      stat('Logged', logged.length + ' of ' + period + ' days') +
      (vals.length
        ? k === 'workouts'
          ? stat('Total', qty(vals.reduce((a, v) => a + v, 0)))
          : stat('Average', qty(vals.reduce((a, v) => a + v, 0) / vals.length))
        : stat('Average', noReading)) +
      (target
        ? stat(
            'Target met',
            vals.length ? vals.filter((v) => v >= target).length + ' of ' + vals.length : noReading
          )
        : low
          ? stat('Lowest', qty(hist[low][k].value) + ' <small>' + displayDay(low) + '</small>')
          : stat(
              'Best',
              best ? qty(hist[best][k].value) + ' <small>' + displayDay(best) + '</small>' : noReading
            )) +
      '</div>' +
      '<table class="recordTable"><thead><tr><th>Day</th><th class="num">' +
      esc(m.label) +
      '</th><th><span class="sr">Share of ' +
      (target ? 'target' : 'best day') +
      '</span></th><th>Source</th></tr></thead><tbody>' +
      days
        .map((d) => {
          const x = hist[d]?.[k];
          const met = x && target && x.value >= target;
          return (
            '<tr class="' +
            (x ? '' : 'missing') +
            '"><td>' +
            displayDay(d, { weekday: 'short', month: 'short', day: 'numeric' }) +
            '</td><td class="num">' +
            (x
              ? measurement(k, x.value) + ' <small>' + (k === 'workouts' ? '' : unit(k)) + '</small>'
              : noReading) +
            '</td><td class="barCell">' +
            (x
              ? '<i class="' +
                (met ? 'met' : target ? 'under' : '') +
                '" style="width:' +
                Math.max(1.5, (84 * x.value) / top).toFixed(1) +
                '%"></i>' +
                (met ? ico('check') : '')
              : '') +
            '</td><td>' +
            (x ? '<span class="srcPill">' + esc(x.source) + '</span>' : '') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>',
    [done]
  );
  $('#sheet').classList.add('recordSheet');
  body.style.setProperty('--tone', m.color);
  $$('[data-rn]', body).forEach(
    (b) =>
      (b.onclick = () => {
        period = +b.dataset.rn;
        renderHealth();
        recordTable(example ? mockHistory() : S.health, example);
      })
  );
}

function afterHealthWrite(date = '') {
  showSampleHealth = false;
  healthDate = date || latestDate(S.health);
  save();
  renderHealth();
  refreshAssist();
}
function logDay(initial) {
  let day = initial;
  const b = sheet(
    'Log a day',
    '<div class="logDate">' +
      field('Date', 'recordDate', day, 'type="date" max="' + dayKey() + '"') +
      '<b class="logDayName"></b></div>' +
      '<p class="subtext">Only changed fields are saved as Manual. Empty fields keep existing totals. Values stay in ' +
      (mac ? 'your local Jarv file' : 'this browser profile') +
      ' in plain text.</p>' +
      '<div class="measurements"></div>',
    [
      cancel,
      [
        'Save',
        () => {
          if (!isDay(day) || day > dayKey()) throw Error('Choose today or a past day.');
          const values = {};
          for (const [k, m] of Object.entries(metrics)) {
            const field = $('#log-' + k, b);
            if (!field.validity.valid) throw Error('Check ' + m.label + ' (' + m.unit + ').');
            if (field.value === '' || Number(field.value) === S.health[day]?.[k]?.value) continue;
            values[k] = healthValue(k, Number(field.value));
          }
          if (!Object.keys(values).length) throw Error('Enter or change at least one total.');
          mergeTotals(S.health, { [day]: values }, 'Manual');
          hideSheet();
          afterHealthWrite(day);
          toast('Saved ' + displayDay(day));
        },
        'primary',
      ],
    ]
  );
  // Grouped like a training log: movement, recovery, then sessions. Fields keep their ids.
  const groups = [
    ['Movement', 'pulse', ['steps', 'energy', 'minutes', 'distance']],
    ['Recovery', 'moon', ['sleep', 'rhr', 'hrv']],
    ['Training', 'weights', ['workouts']],
  ];
  function reload() {
    const d = $('#recordDate', b).value;
    day = isDay(d) ? d : '';
    const row = S.health[day] || {};
    $('.measurements', b).innerHTML = groups
      .map(
        ([name, icon, keys]) =>
          '<fieldset class="logGroup"><legend>' +
          ico(icon) +
          name +
          '</legend><div class="logFields">' +
          keys
            .map((k) => {
              const m = metrics[k];
              return (
                '<label class="field" style="--tone:' +
                m.color +
                '"><span>' +
                esc(m.label) +
                (k === 'sleep' ? ' (decimal hr)' : unit(k) ? ' (' + unit(k) + ')' : '') +
                '</span><input class="edit" id="log-' +
                k +
                '" value="' +
                esc(row[k]?.value ?? '') +
                '" type="number" min="' +
                (m.min || 0) +
                '" max="' +
                m.max +
                '" step="' +
                (m.int ? 1 : 'any') +
                '" placeholder="Not logged">' +
                '<small class="fieldNote">' +
                (row[k] ? '<span>' + esc(row[k].source) + '</span>' : '') +
                (k === 'sleep' ? '<span class="sleepRead" aria-live="polite"></span>' : '') +
                '</small></label>'
              );
            })
            .join('') +
          '</div></fieldset>'
      )
      .join('');
    // Decimal hours are easy to mistype; show them as hours and minutes while typing.
    const sleep = $('#log-sleep', b),
      read = $('.sleepRead', b);
    const hours = () =>
      (read.textContent =
        sleep.value !== '' && Number.isFinite(+sleep.value) && +sleep.value >= 0 && +sleep.value <= 25
          ? '= ' + measurement('sleep', +sleep.value)
          : '');
    sleep.oninput = hours;
    hours();
    $('.logDayName', b).textContent = day
      ? displayDay(day, { weekday: 'long', month: 'long', day: 'numeric' })
      : '';
  }
  $('#sheet').classList.add('logSheet');
  $('#recordDate', b).onchange = reload;
  reload();
}
function goalSettings() {
  // Recent history helps set a target that stretches without being out of reach.
  const recent = daysEnding(dayKey(), 30);
  const history = (k) => recent.map((d) => S.health[d]?.[k]?.value).filter(Number.isFinite);
  const b = sheet(
    'Movement targets',
    '<p>Choose your own daily targets. Ring progress stops at 100%. Counts keep increasing.</p>' +
      dailyKeys
        .map((k) => {
          const m = metrics[k],
            vals = history(k);
          return (
            '<div class="goalRow" style="--tone:' +
            m.color +
            '">' +
            field(
              m.label + ' ' + unit(k),
              'limit-' + k,
              S.goals[k],
              'type="number" min="1" step="1" max="' + m.max + '"'
            ) +
            '<p class="goalHint" data-goal="' +
            k +
            '">' +
            (vals.length
              ? 'Last 30 days · avg ' +
                measurement(k, vals.reduce((a, v) => a + v, 0) / vals.length) +
                ' · <b></b>'
              : 'No readings in the last 30 days') +
            '</p></div>'
          );
        })
        .join(''),
    [
      cancel,
      [
        'Save',
        () => {
          const vals = {};
          for (const k of dailyKeys) {
            const input = $('#limit-' + k, b);
            if (!input.validity.valid || !input.value || +input.value < 1)
              throw Error('Enter a positive whole number for each target.');
            vals[k] = healthValue(k, Number(input.value));
          }
          S.goals = vals;
          hideSheet();
          afterHealthWrite();
          toast('Personal targets saved');
        },
        'primary',
      ],
    ]
  );
  for (const k of dailyKeys) {
    const input = $('#limit-' + k, b),
      out = $('[data-goal="' + k + '"] b', b),
      vals = history(k);
    if (!out) continue;
    const count = () => {
      const goal = +input.value;
      out.textContent =
        goal > 0 ? 'met on ' + vals.filter((v) => v >= goal).length + ' of ' + vals.length + ' days' : '';
    };
    input.oninput = count;
    count();
  }
}
function healthActions(btn) {
  menu(btn, [
    ['Import data', healthConnect, 'upload'],
    ['Backup and restore', backups, 'download'],
    null,
    [
      'Delete ' + displayDay(healthDate) + '…',
      S.health[healthDate] ? () => clearRecords(healthDate) : null,
      'trash',
      '',
      'danger',
    ],
    ['Delete all health records…', () => clearRecords(''), 'trash', '', 'danger'],
  ]);
}
function clearRecords(day) {
  ask(
    'Delete ' + (day ? displayDay(day) : 'all health records') + '?',
    'This deletes ' +
      (day ? 'the selected day' : 'every measurement') +
      ' from Jarv on this device. Apple Health and any files you exported are separate.',
    'Delete',
    () => {
      if (day) delete S.health[day];
      else S.health = {};
      eraseReply();
      afterHealthWrite(day);
      toast('Records removed');
    },
    true
  );
}
function healthBrief() {
  const latest = latestDate(S.health),
    row = S.health[latest];
  if (!row)
    return 'No personal totals yet. Open Health to log your day or bring in an Apple Health summary. Example data is excluded.';
  return (
    'Latest measurements · ' +
    displayDay(latest, { month: 'long', day: 'numeric', year: 'numeric' }) +
    '\n' +
    Object.entries(metrics)
      .filter(([k]) => row[k])
      .map(
        ([k, m]) => m.label + '   ' + measurement(k, row[k].value) + ' ' + unit(k) + '   ·   ' + row[k].source
      )
      .join('\n')
  );
}
function fitnessReply(query) {
  const match = personalMetric(S.health, query);
  const show = () => {
    showSampleHealth = false;
    healthDate = match?.day || latestDate(S.health);
    period = 7;
    if (match) metric = match.key;
    goArea('health');
  };
  if (!match) return { message: healthBrief(), show };
  const { key, day, reading, latest, mean, count } = match;
  const dateLabel = (d) => displayDay(d, { month: 'short', day: 'numeric', year: 'numeric' });
  const quantity = (value) => (measurement(key, value) + ' ' + unit(key)).trim();
  const title = metrics[key].label + ' · ' + dateLabel(day) + '\n';
  if (!reading) {
    const next = latest
      ? 'Latest entry · ' + dateLabel(latest)
      : 'Log a measurement or import an Apple Health summary. Example data is excluded.';
    return { message: title + 'No personal reading for this date.\n' + next, show };
  }
  const average = key === 'workouts' ? mean.toFixed(1) : quantity(mean);
  const message =
    title +
    quantity(reading.value) +
    '   ·   ' +
    reading.source +
    '\n7-day average · ' +
    average +
    ' (' +
    count +
    ' recorded ' +
    (count === 1 ? 'day' : 'days') +
    ')';
  return { message, show };
}
function importTotals(data, source) {
  const days = parseHealth(data),
    dates = Object.keys(days).sort();
  let num = 0,
    duplicates = 0;
  const types = new Set();
  for (const d of dates)
    for (const k of Object.keys(days[d])) {
      num++;
      types.add(k);
      if (S.health[d]?.[k]) duplicates++;
    }
  const fallback =
    source === 'Apple export'
      ? '<p class="subtext">XML totals can differ from Fitness. For steps and distance, Jarv takes one source per day to avoid summing overlapping phones and watches. Prefer the iPhone companion for merged totals.</p>'
      : '';
  const b = sheet(
    'Import ' + source + ' totals?',
    '<div class="importStats"><div><b>' +
      num.toLocaleString('en-US') +
      '</b><span>Measurements</span></div><div><b>' +
      dates.length +
      '</b><span>' +
      (dates.length === 1 ? 'Day' : 'Days') +
      '</span></div><div><b>' +
      displayDay(dates[0]) +
      (dates.length > 1 ? ' – ' + displayDay(dates[dates.length - 1]) : '') +
      '</b><span>' +
      dates[0].slice(0, 4) +
      (dates[dates.length - 1].slice(0, 4) !== dates[0].slice(0, 4)
        ? '–' + dates[dates.length - 1].slice(0, 4)
        : '') +
      '</span></div></div>' +
      '<div class="metricChips">' +
      Array.from(types)
        .map(
          (k) =>
            '<em style="--tone:' +
            metrics[k].color +
            '">' +
            ico(metrics[k].icon) +
            esc(metrics[k].label) +
            '</em>'
        )
        .join('') +
      '</div>' +
      fallback +
      (duplicates
        ? '<label class="choiceRow"><input type="checkbox" id="replaceHealth"> Replace ' +
          duplicates +
          ' overlapping measurements</label>'
        : '') +
      '<p>Totals stay in ' +
      (mac ? 'your local Jarv file' : 'this browser profile') +
      ' in plain text. New totals fill gaps. No raw samples are kept.</p>',
    [
      cancel,
      [
        'Import',
        () => {
          const overwrite = !!$('#replaceHealth', b)?.checked;
          const pending = pendingTotals(S.health, days, overwrite);
          const count = Object.values(pending).reduce((n, row) => n + Object.keys(row).length, 0);
          if (!count) throw Error('No new values. Choose Replace to refresh these days.');
          mergeTotals(S.health, pending, source);
          hideSheet();
          goArea('health');
          afterHealthWrite(latestDate(pending));
          toast(count + ' measurements imported');
        },
        'primary',
      ],
    ]
  );
}
function healthConnect() {
  // Freshness: the newest imported day and the newest manual day, so it is clear when to import again.
  const newest = (sources) =>
    Object.keys(S.health)
      .filter((d) => Object.values(S.health[d]).some((r) => sources.includes(r.source)))
      .sort()
      .at(-1);
  const imported = newest(['Apple Health', 'Apple export']),
    manual = newest(['Manual']);
  const age = imported ? Math.round((fromKey(dayKey()) - fromKey(imported)) / 864e5) : null;
  const body = sheet(
    'Connect Health',
    '<p class="healthFresh ' +
      (age === null ? 'none' : age <= 2 ? 'fresh' : 'stale') +
      '"><i></i>' +
      (imported
        ? 'Latest Apple Health day · ' + displayDay(imported) + (age > 2 ? ' · ' + age + ' days ago' : '')
        : 'No Apple Health import yet') +
      (manual ? '<span>Manual entries through ' + displayDay(manual) + '</span>' : '') +
      '</p>' +
      '<div class="island"><h3>' +
      ico('phone') +
      ' iPhone &amp; Apple Watch</h3>' +
      '<p class="helptext">The optional Jarv Health app reads the last 30 days from Apple Health on your iPhone. Select which data to share, then AirDrop a summary to your Mac.</p>' +
      '<div class="buttonrow"><button id="summaryIn" class="primary">' +
      ico('upload') +
      'Import summary</button><button id="companionHelp" class="mutelink">iPhone setup</button></div></div>' +
      '<div class="island"><h3>' +
      ico('folder') +
      ' Apple Health export</h3>' +
      '<p class="helptext">For a one-time import without Xcode, choose Export All Health Data from your profile in the Health app. Move the ZIP privately to your Mac. The Mac app reads the last 90 days.</p>' +
      '<div class="buttonrow"><button class="secondary" id="zipBtn">' +
      (mac ? 'Choose ZIP on this Mac' : 'Get the Mac app') +
      '</button></div></div>' +
      '<div class="island"><h3>Other wearables</h3><p class="helptext">Use data your wearable already writes to Apple Health. A configured Daybook server can also show its fitness brief, including a WHOOP score when available.</p>' +
      (mac
        ? '<div class="buttonrow"><button class="secondary" id="dbHealth">Show Daybook brief</button></div>'
        : '') +
      '</div>' +
      '<p class="subtext">Imports are snapshots. Repeat when you want fresh data. Keep health files out of Git, chat, and shared folders.</p>',
    [done]
  );
  on('#summaryIn', () => pickJSON('summary', (v) => importTotals(v, 'Apple Health')), body);
  on('#companionHelp', phoneHelp, body);
  on(
    '#dbHealth',
    async () => {
      if (!daybookOn) {
        return connections();
      }
      const response = await api('daybook', { type: 'health' });
      sheet(
        'Daybook fitness brief',
        '<p class="lines">' +
          esc(response.spoken) +
          '</p><p class="subtext">This brief is not saved in your charts.</p>',
        [done]
      );
    },
    body
  );
  on(
    '#zipBtn',
    async (btn) => {
      if (!mac) return macGuide();
      btn.disabled = true;
      btn.textContent = 'Reading locally…';
      try {
        const data = await api('zip');
        if (data) importTotals(JSON.parse(data), 'Apple export');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Choose ZIP on this Mac';
      }
    },
    body
  );
}
function phoneHelp() {
  sheet(
    'Set up Jarv Health',
    '<ol class="inst-list"><li>Open <code>companions/JarvHealth/JarvHealth.xcodeproj</code> from Jarv in Xcode on your Mac.</li>' +
      '<li>Choose your signing team and a connected iPhone. Check that HealthKit is enabled, then select Run.</li>' +
      '<li>On the phone, tap Connect Apple Health. Grant read access only to the measurements you want.</li>' +
      '<li>Choose Share summary and AirDrop the file to your Mac. Open Health in Jarv, choose Connect, then Import summary.</li></ol>' +
      '<p class="subtext">If signing or HealthKit is unavailable, use an Apple Health export instead. The iPhone app also works on its own.</p>',
    [['Back', healthConnect], done]
  );
}
