'use strict';
function appendNote(p, text) {
  const next = p.note + (p.note ? '\n\n' : '') + text;
  if (next.length > 240000) throw Error('The note is too long. Copy it or export a backup first.');
  p.note = next;
  save();
  fillPane(p, 'notes');
  toast('Added to ' + p.name + ' notes');
}
function notesView(p, el) {
  el.innerHTML =
    '<textarea class="notearea" aria-label="Workspace notes" maxlength="240000" placeholder="Keep a brief, decisions, or snippets here."></textarea>' +
    '<div class="toolfoot"><span class="state"></span><button class="mutelink noteTask">Make task</button><button class="mutelink useNote">Use as prompt</button>' +
    iconbtn('copy', 'Copy notes') +
    '</div>';
  const field = $('.notearea', el);
  field.value = p.note;
  const update = () => ($('.state', el).textContent = wordCount(p.note) + ' words');
  field.oninput = () => {
    p.note = field.value;
    save();
    update();
  };
  update();
  const picked = () => field.value.slice(field.selectionStart, field.selectionEnd);
  const label = () => {
    const some = !!picked().trim();
    $('.useNote', el).textContent = some ? 'Use selection' : 'Use as prompt';
    buttonLabel($('.iconbutton', el), 'copy', some ? 'Copy selection' : 'Copy notes', false);
  };
  field.onselect = field.onkeyup = field.onpointerup = () => setTimeout(label);
  on('.noteTask', () => {
    const v = field.value, at = field.selectionStart;
    const line = picked().trim() || v.slice(v.lastIndexOf('\n', at - 1) + 1, (v.indexOf('\n', at) + 1 || v.length + 1) - 1);
    const title = line.replace(/\s+/g, ' ').replace(/^ ?(?:[-*•]|\d+\.) (?:\[[ x]\] )?/i, '').trim();
    if (!title) throw Error('Put the cursor on a line with text first.');
    if (title.length > 500) throw Error('Select 500 characters or fewer.');
    p.tasks.unshift(quickTask(title));
    planChanged();
    field.focus();
    toast('Added to ' + p.name + ' tasks: ' + title.slice(0, 60));
  }, el);
  on(
    '.useNote',
    () => stageText(field.value.slice(field.selectionStart, field.selectionEnd) || field.value, p.target, p),
    el
  );
  on('.iconbutton', () => copy(picked() || p.note), el);
}
// Which workspaces show finished tasks. Kept in memory only.
const doneOpen = new Set();
function taskView(p, el) {
  const draft = $('.add-task input', el)?.value || '';
  el.innerHTML =
    '<div class="toolarea"><form class="add-task"><input class="edit" aria-label="New workspace task" placeholder="Add a task, such as Ship the build Friday at 3 pm" maxlength="500" required><button class="primary">Add</button></form><ul></ul></div>' +
    '<div class="toolfoot"><span class="state"></span><button class="mutelink">Open planner</button></div>';
  const form = $('form', el),
    input = $('input', form);
  input.value = draft;
  const draw = () => {
    const ul = $('ul', el);
    ul.replaceChildren();
    if (!p.tasks.length)
      ul.innerHTML =
        '<li class="helptext empty">No tasks yet. End one with a day or time to set when it’s due.</li>';
    const rows = orderedTasks(p.tasks), finished = rows.filter((t) => t.done);
    rows.filter((t) => !t.done).forEach((t) => taskRow(ul, t, p));
    if (p.tasks.length && finished.length === p.tasks.length) ul.innerHTML = '<li class="helptext empty">All done.</li>';
    $('.doneTasks', el)?.remove();
    if (finished.length) {
      const fold = make('details', { class: 'doneTasks' }, '<summary>Done · ' + finished.length + '</summary><ul></ul>');
      fold.open = doneOpen.has(p.id);
      fold.ontoggle = () => (fold.isConnected && (fold.open ? doneOpen.add(p.id) : doneOpen.delete(p.id)));
      finished.sort((a, b) => b.completed.localeCompare(a.completed)).forEach((t) => taskRow($('ul', fold), t, p));
      ul.after(fold);
    }
    $('.state', el).textContent = p.tasks.filter((t) => !t.done).length + ' open';
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const added = quickTask(title);
    p.tasks.unshift(added);
    input.value = '';
    planChanged();
    $('.add-task input', el).focus();
    // A date read from your words is said back, so a wrong one is easy to catch.
    if (added.due) toast('Added. Due ' + taskWhen(added).replace(/^(?:Today|Tomorrow)/, (v) => v.toLowerCase()) + '.');
  };
  on('.toolfoot button', () => showPlanner(), el);
  draw();
}
const templates = [
  'Read this repository and outline how the main components fit together. List entry points, risks, and exact commands to run the tests. Make no changes.',
  'Review the current diff. Find correctness bugs and missing tests. Cite file names and lines, and give a short reproduction for each finding. Make no changes.',
  'Prepare a handoff for the other agent. Summarize the goal, decisions, changed files, test results, and unresolved risks.',
];
function promptView(p, el) {
  const kept = $('.toolarea > input', el)?.value || '';
  el.innerHTML =
    '<div class="toolarea"><input class="edit" placeholder="Filter saved prompts and templates" aria-label="Filter prompts"><div class="entries"></div></div><div class="toolfoot"><span class="state">' +
    p.prompts.length +
    ' saved</span><button class="mutelink newP">' +
    ico('plus') +
    'New prompt</button></div>';
  on(
    '.newP',
    () => textDialog('Save a prompt', names[p.target], '', 24000, (t) => savePrompt(p, t), true),
    el
  );
  const entries = $('.entries', el);
  const draw = () => {
    const q = $('input', el).value.trim().toLowerCase();
    entries.replaceChildren();
    const options = [samples[p.seed].q, ...templates].map((t) => ({ text: t, target: 'both' }));
    for (const [label, list] of [
      ['Saved', p.prompts],
      ['Templates', options],
    ]) {
      const filtered = list.filter((x) => x.text.toLowerCase().includes(q));
      if (!filtered.length) continue;
      entries.append(make('p', { class: 'psect' }, label));
      for (const item of filtered) {
        const row = make(
          'div',
          { class: 'promptrow' },
          '<button class="chooseprompt"><span class="snippettext">' +
            esc(item.text) +
            '</span><span class="subtext">' +
            targetNames(item.target).map(ico).join('') +
            names[item.target] +
            '</span></button>' +
            iconbtn('more', 'Actions for ' + item.text.slice(0, 40))
        );
        entries.append(row);
        const use = () => stageText(item.text, item.target, p);
        on('.chooseprompt', use, row);
        on(
          '.iconbutton',
          (btn) =>
            menu(btn, [
              'Draft for',
              ...['claude', 'codex', 'both'].map((k) => [names[k], () => stageText(item.text, k, p), k]),
              null,
              ['Copy', () => copy(item.text), 'copy'],
              ...(label === 'Saved'
                ? [
                    [
                      'Edit',
                      () =>
                        textDialog(
                          'Edit prompt',
                          names[item.target],
                          item.text,
                          24000,
                          (txt) => {
                            item.text = txt;
                            save();
                            draw();
                          },
                          true
                        ),
                      'pencil',
                    ],
                    [
                      'Remove…',
                      () =>
                        ask(
                          'Delete this prompt?',
                          item.text.slice(0, 180),
                          'Delete',
                          () => {
                            p.prompts = p.prompts.filter((x) => x !== item);
                            save();
                            nav();
                            promptView(p, el);
                          },
                          true
                        ),
                      'trash',
                      '',
                      'danger',
                    ],
                  ]
                : []),
            ]),
          row
        );
      }
    }
    if (!entries.childElementCount) entries.innerHTML = '<p class="empty subtext">No matches.</p>';
  };
  const filter = $('input', el);
  filter.value = kept;
  filter.oninput = draw;
  filter.onkeydown = (e) => {
    if (composing(e)) return;
    const rows = $$('.chooseprompt', entries);
    if (e.key === 'Enter' && filter.value.trim()) { e.preventDefault(); if (!e.repeat) rows[0]?.click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[0]?.focus(); }
  };
  entries.onkeydown = (e) => {
    const rows = $$('.chooseprompt', entries), at = rows.indexOf(e.target);
    if (at < 0 || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    (rows[at + (e.key === 'ArrowDown' ? 1 : -1)] || (e.key === 'ArrowUp' ? filter : rows[at])).focus();
  };
  draw();
}
function savePrompt(p, text = p.draft, target = p.target) {
  text = text.trim();
  if (!text || text.length > 24000) throw Error('Enter 1 to 24,000 characters.');
  p.prompts = p.prompts.filter((m) => !(m.text === text && m.target === target));
  p.prompts.unshift({ text, target });
  fillPane(p, 'prompts');
  nav();
  save();
  toast('Saved to ' + p.name + ' prompts. ' + (mac ? '' : 'No agent ran.'));
}
function stageText(text, target = 'both', p = proj()) {
  if (!text.trim()) throw Error('Choose some text first.');
  if (text.length > 24000) throw Error('Select fewer than 24,000 characters.');
  const apply = () => {
    hideSheet();
    switchWorkspace(p.id);
    p.target = target;
    p.draft = text;
    $('#prompt').value = text;
    if (target === 'both') arrange('split');
    else reveal(target, false);
    $('#prompt').focus();
    drawComposer();
    save();
    toast('Draft ready for ' + names[target] + '. Nothing sent.' + (mac ? ' Paste it, then press Return in the terminal.' : ''));
  };
  if (p.draft.trim() && p.draft !== text)
    ask(
      'Keep your current draft?',
      'Your current draft will move to Prompts before the new one opens.',
      'Save and continue',
      () => {
        savePrompt(p);
        apply();
      }
    );
  else apply();
}
function consolePane(p, el) {
  // Deliberately no shell or JavaScript evaluator in the web preview.
  el.innerHTML =
    '<div class="toolarea"><pre class="log"></pre></div><form class="deskConsole"><span class="marker">›</span><input placeholder="Type help" maxlength="500" aria-label="Console command"><button class="secondary">Run</button></form>';
  const help = [
    'The preview console works on this workspace.',
    'Use the Mac app for a full shell.',
    '',
    'tasks        List workspace tasks',
    'add TEXT     Add a workspace task',
    'notes        Print notes',
    'note TEXT    Append to notes',
    'agents       List open sessions',
    'projects     List workspaces',
    'today        Open Jarvis',
    'clear        Clear console output',
  ].join('\n');
  const log = $('pre', el),
    field = $('input', el);
  log.textContent = help;
  const history = [];
  let at = 0;
  field.onkeydown = (e) => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      at = clamp(at + (e.key === 'ArrowDown' ? 1 : -1), 0, history.length);
      field.value = history[at] || '';
    }
  };
  $('form', el).onsubmit = (e) => {
    e.preventDefault();
    const input = field.value.trim();
    if (!input) return;
    const [word, ...params] = input.split(/\s+/);
    const cmd = word.toLowerCase();
    const rest = params.join(' ');
    let reply = 'Unknown command. Type help for the list.';
    try {
      switch (cmd) {
        case 'help':
          reply = help;
          break;
        case 'agents':
          reply = activeBrief();
          break;
        case 'projects':
          reply = S.projects.map((x) => x.name).join('\n');
          break;
        case 'tasks':
          reply = p.tasks.map((t) => (t.done ? '✓ ' : '○ ') + t.title).join('\n') || 'No tasks.';
          break;
        case 'add':
          if (!rest) {
            reply = 'Type add followed by a task.';
            break;
          }
          p.tasks.unshift(planTask(rest));
          planChanged();
          reply = 'Added.';
          break;
        case 'note':
          if (!rest) {
            reply = 'Type note followed by the text.';
            break;
          }
          appendNote(p, rest);
          reply = 'Added.';
          break;
        case 'notes':
          reply = p.note || 'No notes.';
          break;
        case 'today':
          goArea('jarvis');
          reply = 'Opened Jarvis.';
          break;
      }
    } catch (err) {
      reply = err.message;
    }
    history.push(input);
    at = history.length;
    field.value = '';
    log.textContent =
      cmd === 'clear' ? '' : (log.textContent + '\n\n› ' + input + '\n' + reply).slice(-32000);
    log.parentElement.scrollTop = log.scrollHeight;
  };
}
let remaining = 0,
  timerEnd = 0,
  clockDay = '',
  clockEvening = new Date().getHours() >= 17;
function formatLeft(seconds) {
  return two(Math.floor(seconds / 60)) + ':' + two(seconds % 60);
}
function initTimer(minutes = S.duration) {
  skipSleep();
  // A session that has just run out still counts.
  if (timerEnd && Date.now() >= timerEnd) tick();
  S.duration = minutes;
  remaining = minutes * 60;
  timerEnd = 0;
  $('#timer-icon').innerHTML = ico('timer');
  tick();
}
function toggleTimer() {
  // First, so time asleep is never added to a session that starts now.
  skipSleep();
  // A session that has just run out still counts.
  if (timerEnd && Date.now() >= timerEnd) return tick();
  if (timerEnd) {
    remaining = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
    timerEnd = 0;
  } else {
    timerEnd = Date.now() + (remaining || S.duration * 60) * 1000;
  }
  tick();
}
function timerMenu(button) {
  menu(button, [
    'Focus timer',
    [timerEnd ? 'Pause' : 'Start', toggleTimer, timerEnd ? 'pause' : 'play'],
    [
      'Reset',
      () => {
        initTimer();
      },
      'reset',
    ],
    null,
    ...[15, 25, 45, 60].map((n) => [
      n + ' minutes',
      () => {
        initTimer(n);
        save();
      },
      n === S.duration ? 'check' : 'timer',
    ]),
    [
      'Custom…',
      () =>
        textDialog('Focus timer', 'Duration in minutes (1–180)', String(S.duration), 3, (v) => {
          if (!Number.isInteger(+v) || v < 1 || v > 180) throw Error('Choose 1 to 180 minutes.');
          initTimer(+v);
          save();
        }),
      'pencil',
    ],
  ]);
}
// performance.now() stands still while the Mac sleeps and Date doesn't. The difference is time asleep,
// even when a hidden window gets few ticks. If a system counts both, nothing changes.
let wallAt = 0,
  awakeAt = 0;
function skipSleep() {
  const wall = Date.now(),
    awake = performance.now(),
    slept = wallAt ? wall - wallAt - (awake - awakeAt) : 0;
  wallAt = wall;
  awakeAt = awake;
  // Negative when the clock was set back.
  if (timerEnd && Math.abs(slept) > 60000) timerEnd += slept;
}
function tick() {
  skipSleep();
  const now = new Date(),
    today = dayKey(now);
  setText('#date', displayDay(today, { weekday: 'short', month: 'short', day: 'numeric' }));
  setText('#clock time', displayTime(now));
  if (timerEnd) {
    remaining = Math.max(0, Math.ceil((timerEnd - now.getTime()) / 1000));
    if (!remaining) {
      // Only finished sessions count, on the day they ended.
      const day = dayKey(new Date(timerEnd)),
        log = (S.plan.focus ||= {});
      log[day] = Math.min(1440, (log[day] || 0) + S.duration);
      timerEnd = 0;
      save();
      // Never redraw under someone writing in the journal.
      const cell = document.activeElement?.id === 'journal' && $('.snapshot [data-stat="timer"] b');
      if (cell) {
        const total = rollup(selectedPlan(), [], weekDays(plannerDate)).focus;
        cell.textContent = total ? spanText(total) : 'No sessions';
        cell.classList.toggle('nil', !total);
      } else refreshAssist();
      toast('Focus session complete. ' + spanText(log[day]) + (day === today ? ' today.' : ' on ' + displayDay(day) + '.'), 8500);
    }
  }
  const time = formatLeft(remaining);
  setText('#timeLeft', time);
  setText('#assistTimer', time);
  const b = $('#playTimer'),
    action = timerEnd ? 'Pause focus timer' : 'Start focus timer';
  if (b.title !== action) buttonLabel(b, timerEnd ? 'pause' : 'play', action, false);
  $('.timer-row').classList.toggle('ticking', !!timerEnd);
  updateActivity();
  if (clockDay && clockDay !== today) dateChanged(clockDay, today);
  clockDay = today;
  // Jarvis's evening rows ("Wrap up my day") switch on at 5 PM, not at the deck's next redraw.
  // The redraw waits while a tile or suggestion has focus, so the control under the keyboard
  // never changes what it does. It happens on the first tick after focus leaves them.
  if (clockEvening !== now.getHours() >= 17 && !document.activeElement?.closest('.hudpane, .askchips')) {
    clockEvening = !clockEvening;
    if (typeof updateDeck === 'function') updateDeck();
  }
  remindersTick(now);
}
