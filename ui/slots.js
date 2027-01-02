'use strict';
// Search local clock time in 5-minute increments. Intervals are half-open.
// Timed reminders without a duration reserve 15 minutes in this search.
function findTimes(today, now, tasks, events, minutes, onlyDay = '', posts = []) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) return [];
  const msec = 60000,
    result = [];
  const taken = tasks
    .flatMap((t) => {
      if (t.done || !t.time || !t.due) return [];
      const start = Date.parse(t.due + 'T' + t.time);
      return [{ start, end: start + (t.minutes || 15) * msec }];
    })
    .concat(events, posts.map(({ at }) => ({ start: at, end: at + 15 * msec })));
  const d = new Date((onlyDay || today) + 'T12:00:00');
  for (let i = 0; i < (onlyDay ? 1 : 3) && result.length < 3; i++, d.setDate(d.getDate() + 1)) {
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
// What overlaps a stretch of time, and what comes next that day. Never answers "free" itself.
function timeUse(start, end, items, dayEnd) {
  const timed = items.filter((v) => !v.allDay).sort((a, b) => a.start - b.start);
  return {
    clash: timed.filter((v) => start < v.end && end > v.start),
    next: timed.find((v) => v.start >= end && v.start < dayEnd) || null,
    allDay: items.filter((v) => v.allDay && v.start < end && v.end > start),
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { findTimes, timeUse };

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
function suggestTime(title = 'Focus block', duration = 25, task = null, project = null, day = '') {
  const today = dayKey();
  if (day && (!isDay(day) || day < today || day > shiftDay(today, 6)))
    throw Error('Choose a day in the coming week.');
  const body = sheet(
    'Find time',
    field('What’s the plan?', 'blockName', title, 'maxlength="500" autofocus') +
      '<div class="grid2"><label class="field"><span>Search days</span>' +
      '<select id="blockDay" class="select"><option value="">Next 3 days</option></select></label>' +
      field(
        'Length in minutes',
        'blockLength',
        duration,
        'type="number" min="1" max="480" step="1" required'
      ) +
      '</div><div class="slotTimes" aria-live="polite"></div><p class="subtext">8 AM to 8 PM local time. Planned posts and timed reminders without a length reserve 15 minutes. Review the task before saving.</p>',
    [cancel, ['Pick a time myself', () => choose(null)]]
  );
  const fieldLength = $('#blockLength', body),
    days = $('#blockDay', body),
    box = $('.slotTimes', body);
  for (let i = 0; i < 7; ++i) {
    const key = shiftDay(today, i);
    days.add(new Option(displayDay(key, { weekday: 'short', month: 'short', day: 'numeric' }), key));
  }
  days.value = day || (task?.due >= today && task.due <= shiftDay(today, 6) ? task.due : '');
  let checking = false;
  let usedCalendar = false;
  const incomplete = () => calendarOn && agenda.length >= 300;
  const outdated = () => tabStale.some((name) => ['Jarvis', 'Coding Station', 'Creator Studio'].includes(name));
  const available = () =>
    findTimes(
      dayKey(),
      Date.now(),
      allTasks()
        .map(([t]) => t)
        .filter((t) => t !== task),
      calendarOn ? agenda : [],
      Number(fieldLength.value),
      days.value,
      Creator.queue(S.posts)
    );
  function choose(slot) {
    if (!fieldLength.validity.valid) throw Error('Choose a length from 1 to 480 minutes.');
    if (
      slot &&
      (checking ||
        incomplete() ||
        outdated() ||
        usedCalendar !== calendarOn ||
        !available().some((t) => t.start === slot.start && t.end === slot.end))
    ) {
      draw();
      throw Error('That suggestion changed. Choose a new time.');
    }
    taskDialog(task, project, {
      title: $('#blockName', body).value.trim(),
      minutes: Number(fieldLength.value),
      ...(slot ? localBlock(new Date(slot.start)) : days.value ? { due: days.value } : {}),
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
    if (!fieldLength.validity.valid) {
      p.textContent = 'Choose a length from 1 to 480 minutes.';
      return;
    }
    p.textContent = calendarOn
      ? 'Checked timed tasks, planned posts and Apple Calendar, including all-day events.'
      : 'Checked timed tasks and planned posts. Apple Calendar is disconnected.';
    if (incomplete()) {
      p.textContent = 'Your calendar may be incomplete. Check it directly and pick a time.';
      return;
    }
    if (outdated()) {
      p.textContent = 'Tasks or planned posts changed in another tab. Reload those updates to see suggestions.';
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
  days.onchange = draw;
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
