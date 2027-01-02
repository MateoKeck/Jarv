'use strict';
// Example data is generated in memory. It is never imported, saved, or used by Jarvis.
let showSampleHealth = false,
  healthDate = '',
  period = 7,
  metric = 'steps';
const dailyKeys = ['steps', 'energy', 'minutes'];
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
// The week behind a single reading. Distances and workouts add up, the rest average.
function sevenDays(k, values) {
  const seen = values.filter(Number.isFinite),
    total = seen.reduce((n, v) => n + v, 0);
  if (!seen.length) return 'No readings in 7 days';
  if (k === 'distance') return measurement(k, Math.round(total * 10) / 10) + ' km in 7 days';
  if (k === 'workouts') return measurement(k, total) + ' in 7 days';
  return seen.length < 3 ? seen.length + ' of 7 days recorded' : measurement(k, k === 'sleep' ? total / seen.length : Math.round(total / seen.length)) + (seen.length < 7 ? ' avg, ' + seen.length + ' of 7 days' : ' avg, 7 days');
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
      return (
        circle +
        'opacity=".17"/>' +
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
  if (!values.length) return '';
  const hi = Math.max(...values),
    lo = Math.min(...values);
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
    '<svg aria-hidden="true" viewBox="0 0 150 31" preserveAspectRatio="none"><path d="' +
    d +
    '" stroke-width="1.65" fill="none" stroke="currentColor" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
    dots +
    '</svg>'
  );
}
function renderHealth() {
  keepFocus($('#healthSpace'), drawHealth);
}
function drawHealth() {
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
    '<button class="go-today">Today</button><span class="stretch"></span><button class="secondary records">' +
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
      : 'Local daily totals.') +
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
  on('.go-today', () => select(dayKey()), el);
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
        (v == null ? '<small>Goal ' : '<b>' + measurement(k, v) + '</b> <small>/ ') +
        measurement(k, limits[k]) +
        ' ' +
        unit(k) +
        '</small></div>'
    );
    b.style.setProperty('--tone', m.color);
    b.onclick = () => change(k);
    $('.ringdata', el).append(b);
  }
  const recent = daysEnding(healthDate, 14);
  const secondary = ['sleep', 'rhr', 'hrv', 'distance', 'workouts'];
  for (const k of secondary) {
    const m = metrics[k],
      v = row[k]?.value;
    const b = make(
      'button',
      {
        class: 'metcard dashCard ' + (metric === k ? 'picked' : ''),
        title: m.label + ' trend · ' + (row[k]?.source || 'No data'),
      },
      '<span>' +
        ico(m.icon) +
        esc(m.label) +
        '</span>' +
        (v == null
          ? '<div><strong class="nil">Not logged</strong></div>'
          : '<div><strong>' + measurement(k, v) + '</strong> <small>' + unit(k) + '</small></div>') +
        sparkline(
          k,
          recent.map((d) => history[d]?.[k]?.value)
        ) +
        '<small>' +
        sevenDays(k, recent.slice(-7).map((d) => history[d]?.[k]?.value)) +
        '</small>'
    );
    b.style.setProperty('--tone', m.color);
    b.onclick = () => change(k);
    $('.metricgrid', el).append(b);
  }
  trend($('.trend', el), history, limits);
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
        (met ? ico('check') : '') +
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
function trend(box, history, limits) {
  keepFocus(box, () => drawTrend(box, history, limits));
}
function drawTrend(box, history, limits) {
  const k = metric,
    m = metrics[k],
    dates = daysEnding(healthDate, period);
  const rows = dates.map((day) => history[day]?.[k]);
  const values = rows.map((x) => x?.value).filter(Number.isFinite);
  const average = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  box.style.setProperty('--tone', m.color);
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
          ' days" aria-pressed="' +
          (period === n) +
          '" class="' +
          (period === n ? 'chosen' : '') +
          '">' +
          n +
          'd</button>'
      )
      .join('') +
    '</div></div>' +
    '<div class="nowval"><strong></strong> <small></small></div><div class="chartFrame"></div><div class="statsFoot"><span class="origin"></span>' +
    '<span>' +
    (values.length ? measurement(k, average) + ' ' + unit(k) + ' avg · ' + values.length + (values.length === 1 ? ' day' : ' days') : '') +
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
        trend(box, history, limits);
      })
  );
  const plot = $('.chartFrame', box);
  const show = (i) => {
    $('.nowval strong', box).textContent = measurement(k, rows[i]?.value);
    $('.nowval small', box).textContent = unit(k);
    $('.nowval', box).hidden = rows[i]?.value == null && !values.length;
    $('.origin', box).textContent = displayDay(dates[i]) + ' · ' + (rows[i]?.source || 'No data');
  };
  show(period - 1);
  if (!values.length) {
    if (!Object.keys(history).length) {
      plot.innerHTML =
        '<div class="emptyState">' +
        ico(m.icon) +
        '<h3>No readings yet</h3><p>Log a day, or import a summary from your phone.</p>' +
        '<button class="secondary">Import a summary</button></div>';
      on('button', healthConnect, plot);
    } else
      plot.innerHTML =
        '<span class="helptext">No ' + m.label.toLowerCase() + ' recorded in these ' + period + ' days.</span>';
    return;
  }
  const target = limits?.[k] || 0,
    yTop = Math.max(...values, target, 1) * 1.12,
    lo = ['rhr', 'hrv', 'sleep'].includes(k) ? Math.min(...values) * 0.8 : 0;
  const x = (i) => 6 + (i * 588) / (period - 1),
    y = (v) => 132 - ((v - lo) * 127) / (yTop - lo);
  // Each label reads as a whole number, or whole half hours for sleep. A level too near the target gives way to it.
  const levels = Market.ticks(lo, yTop)
    .filter((v) => y(v) > 8 && y(v) < 129 && (k !== 'sleep' || Number.isInteger(v * 2)))
    .filter((v) => !['steps', 'minutes', 'energy', 'workouts'].includes(k) || Number.isInteger(v));
  let polygon = '',
    group = '',
    line = '',
    dots = '',
    began = false,
    prev = 0;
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
  plot.innerHTML =
    '<div class="trendBox"><svg class="trendSvg" viewBox="0 0 600 138" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><linearGradient id="shadegrad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="' +
    m.color +
    '" stop-opacity=".35"/><stop offset="1" stop-color="' +
    m.color +
    '" stop-opacity=".015"/></linearGradient></defs>' +
    levels.map((v) => '<path d="M 0 ' + y(v) + ' H 600" stroke="#ffffff26" stroke-dasharray="3 4"/>').join('') +
    '<path d="' +
    polygon +
    '" fill="url(#shadegrad)"/><path d="' +
    line +
    '" vector-effect="non-scaling-stroke" stroke-width="2.4" stroke-linejoin="round" stroke="' +
    m.color +
    '" fill="none"/>' +
    dots +
    (target ? '<path d="M 0 ' + y(target) + ' H 600" vector-effect="non-scaling-stroke" stroke="#fffc" stroke-width="1.3" stroke-dasharray="6 4"/>' : '') +
    '<path class="cursor" stroke="#fff7"/><circle class="point" r="5" fill="' +
    m.color +
    '" stroke="#181e24" stroke-width="2"/></svg><div class="plotLevels" aria-hidden="true">' +
    levels
      .map((v) => '<span style="top:' + ((100 * y(v)) / 138).toFixed(2) + '%"' + (target && y(v) - y(target) > -14 && y(v) - y(target) < 50 ? ' hidden' : '') + '>' + measurement(k, v, true) + '</span>')
      .join('') +
    (target ? '<span class="targetLevel" style="top:' + ((100 * y(target)) / 138).toFixed(2) + '%">' + measurement(k, target, true) + '<small>target</small></span>' : '') +
    '</div></div>' +
    '<div class="chartlabels">' +
    [0, 1, 2, 3, 4, 5, 6]
      .map(
        (n) =>
          '<span>' +
          displayDay(
            dates[Math.round((n * (period - 1)) / 6)],
            period === 7 ? { weekday: 'short' } : { month: 'numeric', day: 'numeric' }
          ) +
          '</span>'
      )
      .join('') +
    '</div>';
  plot.tabIndex = 0;
  plot.setAttribute('aria-label', m.label + ' chart.' + (target ? ' Target ' + measurement(k, target) + ' ' + unit(k) + '.' : '') + ' Move left and right to inspect days.');
  function cursor(i) {
    prev = i;
    const point = $('.point', plot);
    point.style.display = rows[i] ? '' : 'none';
    if (rows[i]) {
      point.setAttribute('cx', x(i));
      point.setAttribute('cy', y(rows[i].value));
    }
    $('.cursor', plot).setAttribute('d', 'M ' + x(i) + ' 4 V 134');
    show(i);
  }
  plot.onpointermove = (e) => {
    const r = $('.trendSvg', plot).getBoundingClientRect();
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
      toast(displayDay(dates[prev]) + ' · ' + measurement(k, rows[prev]?.value) + ' ' + unit(k), 1400);
    }
  };
  cursor(period - 1);
}
function recordTable(hist, example) {
  const k = metric,
    days = daysEnding(healthDate, period).reverse();
  sheet(
    (example ? 'Example · ' : '') + metrics[k].label + ' records',
    '<table><thead><tr><th>Day</th><th>Value</th><th>Source</th></tr></thead><tbody>' +
      days
        .map((d) => {
          const x = hist[d]?.[k];
          return (
            '<tr><td>' +
            displayDay(d) +
            '</td><td>' +
            measurement(k, x?.value) +
            (x ? ' ' + unit(k) : '') +
            '</td><td>' +
            (x?.source || '—') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>',
    [done]
  );
}

function afterHealthWrite(date = '') {
  showSampleHealth = false;
  healthDate = date || latestDate(S.health);
  save();
  renderHealth();
  refreshAssist();
}
// filled: { metric: value } typed or spoken to Jarvis. You still check and save it.
// add names totals that grow instead of being replaced, such as a second workout in a day.
function logDay(initial, filled = null, add = []) {
  let day = initial;
  const b = sheet(
    'Log a day',
    field('Date', 'recordDate', day, 'type="date" max="' + dayKey() + '"') +
      '<p class="subtext">Only changed fields are saved as Manual. Empty fields keep existing totals. Values stay in ' +
      (mac ? 'your local Jarv file' : 'this browser profile') +
      ' in plain text.</p>' +
      '<div class="grid2 measurements"></div>',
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
  // Corrections to a spoken total stay when the date changes.
  const spoken = { ...filled };
  $('.measurements', b).oninput = (e) => {
    const k = e.target.id.slice(4);
    if (Object.hasOwn(spoken, k)) spoken[k] = e.target.value;
    add = add.filter((v) => v !== k);
  };
  function reload() {
    const d = $('#recordDate', b).value;
    day = isDay(d) ? d : '';
    const row = S.health[day] || {};
    $('.measurements', b).innerHTML = Object.entries(metrics)
      .map(([k, m]) =>
        field(
          m.label + (k === 'sleep' ? ' (decimal hr)' : unit(k) ? ' (' + unit(k) + ')' : ''),
          'log-' + k,
          row[k]?.value ?? '',
          'type="number" min="' +
            (m.min || 0) +
            '" max="' +
            m.max +
            '" step="' +
            (m.int ? 1 : 'any') +
            '" placeholder="—"'
        )
      )
      .join('');
    // A new date keeps what was said, and shows any total it would replace.
    for (const [k, v] of Object.entries(spoken)) {
      const input = $('#log-' + k, b),
        old = row[k];
      if (old && add.includes(k)) {
        input.value = Math.min(metrics[k].max, Math.round((old.value + Number(v)) * 100) / 100);
        input.after(
          make('small', { class: 'subtext' }, measurement(k, old.value) + ' · ' + esc(old.source) + ' + ' + measurement(k, v) + '. If it’s already counted, lower the total.')
        );
        continue;
      }
      input.value = v;
      if (old && v !== '' && old.value !== Number(v))
        input.after(make('small', { class: 'subtext' }, 'Replaces ' + measurement(k, old.value) + ' · ' + esc(old.source)));
    }
  }
  $('#recordDate', b).onchange = reload;
  reload();
  const first = Object.keys(filled || {})[0];
  if (first) $('#log-' + first, b).focus();
}
function goalSettings() {
  const b = sheet(
    'Movement targets',
    '<p>Choose your own daily targets. Ring progress stops at 100%. Counts keep increasing.</p>' +
      dailyKeys
        .map((k) =>
          field(
            metrics[k].label + ' ' + unit(k),
            'limit-' + k,
            S.goals[k],
            'type="number" min="1" step="1" max="' + metrics[k].max + '"'
          )
        )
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
    '<p><b>' +
      num +
      ' measurements over ' +
      dates.length +
      ' days</b><br>' +
      esc(dates[0]) +
      ' – ' +
      esc(dates[dates.length - 1]) +
      '</p>' +
      '<p class="subtext">' +
      Array.from(types)
        .map((k) => esc(metrics[k].label))
        .join(' · ') +
      '</p>' +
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
  const body = sheet(
    'Connect Health',
    '<div class="island"><h3>' +
      ico('phone') +
      ' iPhone &amp; Apple Watch</h3>' +
      '<p class="helptext">The optional Jarv Health app reads the last 30 days from Apple Health on your iPhone. Select which data to share, then AirDrop a summary to your Mac.</p>' +
      '<div class="buttonrow"><button id="summaryIn" class="secondary">Import summary</button><button id="companionHelp" class="mutelink">iPhone setup</button></div></div>' +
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
