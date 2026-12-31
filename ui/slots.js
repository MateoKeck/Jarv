'use strict';
// Search local clock time in 5-minute increments. Intervals are half-open.
// Timed reminders without a duration reserve 15 minutes in this search.
function findTimes(today, now, tasks, events, minutes) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) return [];
  const msec = 60000,
    result = [];
  const taken = tasks
    .flatMap((t) => {
      if (t.done || !t.time || !t.due) return [];
      const start = Date.parse(t.due + 'T' + t.time);
      return [{ start, end: start + (t.minutes || 15) * msec }];
    })
    .concat(events);
  const d = new Date(today + 'T12:00:00');
  for (let i = 0; i < 3 && result.length < 3; i++, d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear(),
      m = d.getMonth(),
      day = d.getDate();
    const last = new Date(y, m, day, 20).getTime();
    for (let start = new Date(y, m, day, 8).getTime(); start + minutes * msec <= last; start += 5 * msec) {
      if (start <= now) continue;
      const end = start + minutes * msec;
      if (!taken.some((b) => start < b.end && end > b.start)) {
        result.push({ start, end });
        if (result.length === 3) break;
        // Offer an alternative later in the day, leaving room for shorter gaps.
        start += (Math.max(60, Math.ceil(minutes / 5) * 5) - 5) * msec;
      }
    }
  }
  return result;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { findTimes };

const slotNames = {
  focus: 'Focus block',
  'focus block': 'Focus block',
  workout: 'Workout',
  'work out': 'Workout',
  walk: 'Walk',
  exercise: 'Exercise',
  run: 'Run',
  study: 'Study',
  film: 'Film a clip',
};
function localBlock(d) {
  return { due: dayKey(d), time: two(d.getHours()) + ':' + two(d.getMinutes()) };
}
function suggestTime(title = 'Focus block', duration = 25, task = null, project = null) {
  const body = sheet(
    'Find time',
    field('What’s the plan?', 'blockName', title, 'maxlength="500" autofocus') +
      field(
        'Length in minutes',
        'blockLength',
        duration,
        'type="number" min="1" max="480" step="1" required'
      ) +
      '<div class="slotTimes" aria-live="polite"></div><p class="subtext">Local time, 8 AM to 8 PM over three days. Untimed tasks leave time open. Timed reminders reserve 15 minutes unless you specify a length. Review before saving in Jarv.</p>',
    [cancel, ['Pick a time myself', () => choose(null)]]
  );
  const fieldLength = $('#blockLength', body),
    box = $('.slotTimes', body);
  let checking = false;
  let usedCalendar = false;
  const incomplete = () => calendarOn && agenda.length >= 300;
  const available = () =>
    findTimes(
      dayKey(),
      Date.now(),
      allTasks()
        .map(([t]) => t)
        .filter((t) => t !== task),
      calendarOn ? agenda : [],
      Number(fieldLength.value)
    );
  function choose(slot) {
    if (!fieldLength.validity.valid) throw Error('Choose a length from 1 to 480 minutes.');
    if (
      slot &&
      (checking ||
        incomplete() ||
        usedCalendar !== calendarOn ||
        !available().some((t) => t.start === slot.start && t.end === slot.end))
    ) {
      draw();
      throw Error('That suggestion changed. Choose a new time.');
    }
    taskDialog(task, project, {
      title: $('#blockName', body).value.trim(),
      minutes: Number(fieldLength.value),
      ...(slot ? localBlock(new Date(slot.start)) : {}),
    });
  }
  function draw() {
    usedCalendar = calendarOn;
    box.replaceChildren();
    const p = make('p', { class: 'helptext' });
    box.append(p);
    if (checking) {
      p.textContent = 'Checking your calendar…';
      return;
    }
    p.textContent = calendarOn
      ? 'Checked timed Jarv tasks and all events from Apple Calendar, including all-day events.'
      : 'Calendar unavailable. These suggestions check timed Jarv tasks only.';
    if (!fieldLength.validity.valid) return;
    if (incomplete()) {
      p.textContent = 'Your calendar may be incomplete. Check it directly and pick a time.';
      return;
    }
    const slots = available();
    if (!slots.length) {
      box.append(make('p', {}, 'No time fits. Try a shorter block or choose a time yourself.'));
      return;
    }
    for (const slot of slots) {
      const start = new Date(slot.start),
        d = dayKey(start);
      const b = make('button', { class: 'secondary slotTime' }, ico('calendar'));
      const label =
        (d === dayKey() ? 'Today' : displayDay(d, { weekday: 'short', month: 'short', day: 'numeric' })) +
        ' · ' +
        displayTime(start) +
        ' – ' +
        displayTime(new Date(slot.end));
      b.append(document.createTextNode(label));
      b.onclick = () => attempt(() => choose(slot));
      box.append(b);
    }
  }
  fieldLength.oninput = draw;
  if (calendarOn) {
    checking = true;
    loadCalendar(false)
      .catch(() => {})
      .finally(() => {
        checking = false;
        if (body.isConnected) draw();
      });
  }
  draw();
}
