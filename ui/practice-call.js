'use strict';
// Take a dated snapshot. Practice never writes to the call sheet or invokes a model.
function callFacts(state, symbol, peer, horizon) {
  const p = Market.move(state.tape, symbol, horizon);
  if (!p?.start || Market.kind(symbol) !== 'equity') return null;
  const benchmarks = ['SPY', peer].filter(
    (s, i, list) =>
      s && s !== symbol && list.indexOf(s) === i && state.watch.includes(s) && Market.kind(s) === 'equity'
  );
  return {
    start: p.start,
    end: p.end,
    source: p.via,
    rows: [
      { label: symbol, value: p.delta, unit: '%' },
      ...benchmarks.map((s) => ({
        label: 'vs ' + s,
        value: Market.excess(state.tape, symbol, horizon, s),
        unit: 'pp',
      })),
    ],
  };
}
const callSteps = [
  [
    'Open with the move',
    'Name the dates and source. How did this stock or ETF move relative to the comparisons you can verify?',
  ],
  [
    'Test your explanation',
    'Separate the observed move from your hypothesis. What evidence would support or challenge it?',
  ],
  [
    'Ask the investor',
    'What event will you watch next? Finish with one question about what would change their view.',
  ],
  ['Time’s up', 'Did you cite the period, make a comparison you could defend and leave room for a response?'],
];

function practiceCall(state, simulated, horizon) {
  const stocks = state.watch.filter((s) => Market.kind(s) === 'equity');
  const usable = stocks.filter((s) => Market.move(state.tape, s, horizon)?.start);
  if (!usable.length) {
    sheet(
      'Practice a call',
      '<div class="pitchEmpty"><span class="emptyBadge">' +
        ico('timer') +
        '</span><p>Add at least ' +
        (horizon + 1) +
        ' readings for a stock or ETF to use this interval. You can also practice with fictional observations.</p></div>',
      [cancel, ['Use simulation', () => practiceCall(Market.example(), true, horizon), 'primary']]
    );
    return;
  }
  const b = sheet(
    '60-second call',
    '<div class="callChoices"><label class="field"><span>Stock or ETF</span><select class="select" id="pitchName"></select></label>' +
      '<label class="field"><span>Add comparison</span><select class="select" id="pitchPeer"></select></label></div>' +
      (simulated ? '<p class="simFlag">Simulation · Fictional prices</p>' : '') +
      '<p id="pitchDates" class="subtext"></p><div class="pitchMoves"></div><p id="pitchBasis" class="subtext"></p>' +
      '<ol class="pitchSteps" aria-hidden="true">' +
      callSteps
        .slice(0, 3)
        .map((step, i) => '<li><i></i><span>' + (i + 1) + ' · ' + step[0] + '</span></li>')
        .join('') +
      '</ol>' +
      '<div class="pitchCue"><div role="timer" aria-label="Time remaining"></div>' +
      '<div role="status"><h3></h3><p></p></div></div>' +
      '<div class="buttonrow"><button id="pitchStart" class="primary">Start practice</button><button id="pitchReset" class="secondary">Reset</button></div>' +
      '<p class="subtext">Three 20-second prompts. Speak out loud if you like. No recording or scoring.</p>',
    [done]
  );
  const name = $('#pitchName', b),
    peer = $('#pitchPeer', b);
  for (const s of usable) name.add(new Option(s, s));
  name.value = [marketSymbol, 'NVDA'].find((s) => usable.includes(s)) || usable[0];
  const clock = $('[role="timer"]', b),
    cue = $('[role="status"]', b);
  const start = $('#pitchStart', b);
  let timer = null,
    remaining = 60000,
    deadline,
    step;
  const stepBars = $$('.pitchSteps li', b);
  function paint() {
    const seconds = Math.ceil(remaining / 1000);
    clock.textContent = seconds === 60 ? '1:00' : '0:' + String(seconds).padStart(2, '0');
    clock.style.setProperty('--angle', seconds * 6 + 'deg');
    // The last ten seconds turn amber; zero reads as finished.
    clock.dataset.phase = !seconds ? 'done' : seconds <= 10 ? 'late' : timer !== null ? 'live' : '';
    const elapsed = 60 - remaining / 1000;
    stepBars.forEach((li, i) => {
      const fill = clamp((elapsed - i * 20) / 20, 0, 1);
      li.style.setProperty('--fill', (fill * 100).toFixed(1) + '%');
      li.classList.toggle('now', Math.min(2, Math.floor(elapsed / 20)) === i && remaining > 0);
    });
    const next = Math.floor((60 - seconds) / 20);
    if (next !== step) {
      step = next;
      const [title, question] = callSteps[step];
      $('h3', cue).textContent = title;
      $('p', cue).textContent = question;
    }
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    start.textContent = !remaining ? 'Try again' : remaining < 60000 ? 'Resume' : 'Start practice';
    paint();
  }
  function reset() {
    remaining = 60000;
    stop();
    paint();
  }
  function tick() {
    if (!b.isConnected || !$('#sheet').open) return stop();
    remaining = Math.max(0, deadline - performance.now());
    paint();
    if (!remaining) stop();
  }
  start.onclick = () => {
    if (timer !== null) {
      tick();
      stop();
      return;
    }
    if (!remaining) reset();
    deadline = performance.now() + remaining;
    start.textContent = 'Pause';
    timer = setInterval(tick, 250);
    paint();
  };
  $('#pitchReset', b).onclick = reset;
  function display() {
    reset();
    const facts = callFacts(state, name.value, peer.value, horizon);
    $('#pitchDates', b).textContent =
      marketDay(facts.start) + ' → ' + marketDay(facts.end) + ' · ' + facts.source;
    const box = $('.pitchMoves', b);
    box.replaceChildren();
    for (const { label, value, unit } of facts.rows) {
      const cell = make('div', { class: value === null ? 'noMatch' : '' });
      cell.append(
        make('b', {}, esc(label)),
        value === null
          ? make('span', { class: 'novalue' }, 'No match')
          : make('span', { class: moveClass(value) }, esc(signedMove(value, unit)))
      );
      box.append(cell);
    }
    $('#pitchBasis', b).textContent =
      (facts.rows.some((r) => r.value === null) ? 'No match means the dates or source differ. ' : '') +
      'Raw price changes exclude dividends and split adjustments. Differences are in percentage points (pp).';
  }
  function compare(preferred) {
    const others = stocks.filter((s) => s !== name.value && s !== 'SPY');
    peer.replaceChildren(new Option('None', ''));
    for (const s of others) peer.add(new Option(s, s));
    peer.value = others.includes(preferred) ? preferred : '';
    display();
  }
  name.onchange = () => compare(peer.value);
  peer.onchange = display;
  compare('SOXX');
}
