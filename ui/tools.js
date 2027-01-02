'use strict';
function appendNote(p, text) {
  const next = p.note + (p.note ? '\n\n' : '') + text;
  if (next.length > 240000) throw Error('The note is too long. Copy it or export a backup first.');
  p.note = next;
  save();
  fillPane(p, 'notes');
  toast('Added to ' + p.name + ' notes');
}
// Shared empty state for tool windows: a badge, a line of text and an optional next step.
function toolEmpty(icon, title, text, tag = 'div') {
  return (
    '<' +
    tag +
    ' class="toolEmpty"><span class="emptyMark">' +
    ico(icon) +
    '</span><b>' +
    esc(title) +
    '</b><span>' +
    esc(text) +
    '</span></' +
    tag +
    '>'
  );
}
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
function notesView(p, el) {
  el.innerHTML =
    '<textarea class="notearea" aria-label="Workspace notes" maxlength="240000" placeholder="Keep a brief, decisions, commands or snippets for ' +
    esc(p.name) +
    '. Select part of a note to use only that part as a prompt."></textarea>' +
    '<div class="toolfoot"><span class="state"></span><button class="mutelink useNote" title="Put this text in the shared bar. Nothing is sent.">' +
    ico('prompts') +
    '<span>Use as prompt</span></button>' +
    iconbtn('copy', 'Copy notes') +
    '</div>';
  const field = $('.notearea', el),
    use = $('.useNote', el),
    copyButton = $('.iconbutton', el);
  field.value = p.note;
  // The footer says whether the button takes the selection or the whole note.
  const sync = () => {
    const picked = field.selectionEnd > field.selectionStart;
    $('span', use).textContent = picked ? 'Use selection as prompt' : 'Use as prompt';
    use.disabled = !field.value.trim();
    copyButton.disabled = !field.value;
  };
  const update = () => {
    $('.state', el).textContent = p.note.trim() ? plural(wordCount(p.note), 'word') : 'Empty';
    sync();
  };
  field.oninput = () => {
    p.note = field.value;
    save();
    update();
  };
  field.onselect = field.onkeyup = field.onmouseup = sync;
  update();
  onRelease(
    on(
      '.useNote',
      () =>
        stageText(field.value.slice(field.selectionStart, field.selectionEnd) || field.value, p.target, p),
      el
    )
  );
  on('.iconbutton', () => copy(p.note), el);
}
function taskView(p, el) {
  const draft = $('.add-task input', el)?.value || '';
  el.innerHTML =
    '<div class="toolarea"><form class="add-task">' +
    ico('plus') +
    '<input class="edit" aria-label="New workspace task" placeholder="Add a task to ' +
    esc(p.name) +
    '" maxlength="500" required><button class="secondary">Add</button></form><ul class="taskList"></ul></div>' +
    '<div class="toolfoot"><span class="state"></span><button class="mutelink">' +
    ico('calendar') +
    'Open planner</button></div>';
  const form = $('form', el),
    input = $('input', form),
    add = $('button', form);
  input.value = draft;
  const ready = () => (add.disabled = !input.value.trim());
  input.oninput = ready;
  ready();
  const draw = () => {
    const ul = $('ul', el);
    ul.replaceChildren();
    if (!p.tasks.length)
      ul.innerHTML = toolEmpty(
        'tasks',
        'No tasks in ' + p.name + ' yet',
        'Type one above and press Return. Each task’s menu can draft a prompt, find time or set a due date.',
        'li'
      );
    let doneHeader = false;
    orderedTasks(p.tasks).forEach((t) => {
      if (t.done && !doneHeader) {
        doneHeader = true;
        ul.append(make('li', { class: 'psect', 'aria-hidden': 'true' }, 'Done'));
      }
      taskRow(ul, t, p);
    });
    const open = p.tasks.filter((t) => !t.done).length;
    $('.state', el).textContent =
      open + ' open' + (p.tasks.length > open ? ' · ' + (p.tasks.length - open) + ' done' : '');
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const newTask = planTask(title);
    p.tasks.unshift(newTask);
    input.value = '';
    ready();
    draw();
    nav();
    save();
    input.focus();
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
  el.innerHTML =
    '<div class="toolarea"><label class="findField">' +
    ico('search') +
    '<input class="edit" type="search" placeholder="Filter saved prompts and templates" aria-label="Filter prompts" spellcheck="false"></label><div class="entries"></div></div><div class="toolfoot"><span class="state">' +
    plural(p.prompts.length, 'saved prompt') +
    '</span><button class="mutelink newP">' +
    ico('plus') +
    'New prompt</button></div>';
  on(
    '.newP',
    () =>
      textDialog('Save a prompt', 'Prompt · ' + names[p.target], '', 24000, (t) => savePrompt(p, t), true),
    el
  );
  const entries = $('.entries', el);
  const draw = () => {
    const q = $('input', el).value.trim().toLowerCase();
    entries.replaceChildren();
    const options = [samples[p.seed].q, ...templates].map((t) => ({ text: t, target: 'both' }));
    if (!p.prompts.length && !q)
      entries.innerHTML =
        '<p class="psect">Saved</p><p class="promptHint">' +
        'No saved prompts yet. Choose New prompt, or the bookmark in the shared bar, to keep one here.</p>';
    for (const [label, list] of [
      ['Saved', p.prompts],
      ['Templates', options],
    ]) {
      const filtered = list.filter((x) => x.text.toLowerCase().includes(q));
      if (!filtered.length) continue;
      entries.append(make('p', { class: 'psect' }, label + ' <span>' + filtered.length + '</span>'));
      for (const item of filtered) {
        const row = make(
          'div',
          { class: 'promptrow' },
          '<button class="chooseprompt" title="Put this prompt in the shared bar. Nothing is sent."><span class="snippettext">' +
            esc(item.text) +
            '</span><span class="subtext target-' +
            item.target +
            '">' +
            names[item.target] +
            '</span></button>' +
            iconbtn('more', 'Prompt actions')
        );
        entries.append(row);
        const use = () => stageText(item.text, item.target, p);
        onRelease(on('.chooseprompt', use, row));
        on(
          '.iconbutton',
          (btn) =>
            menu(btn, [
              ['Use prompt', use, 'prompts'],
              ['Copy', () => copy(item.text), 'copy'],
              ...(label === 'Saved'
                ? [
                    [
                      'Edit',
                      () =>
                        textDialog(
                          'Edit prompt',
                          'Prompt · ' + names[item.target],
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
    if (!entries.childElementCount) {
      entries.innerHTML = toolEmpty('search', 'No prompts match', 'Try fewer words, or clear the filter.');
      const clear = make('button', { class: 'secondary' }, 'Clear filter');
      clear.onclick = () => {
        $('input', el).value = '';
        draw();
        $('input', el).focus();
      };
      $('.toolEmpty', entries).append(clear);
    }
  };
  $('input', el).oninput = draw;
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
    toast('Draft ready for ' + names[target] + '. Nothing sent.');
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
  S.duration = minutes;
  remaining = minutes * 60;
  timerEnd = 0;
  $('#timer-icon').innerHTML = ico('timer');
  tick();
}
function toggleTimer() {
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
      // The current length gets the check after its label, as in every other menu.
      'timer',
      n === S.duration ? '✓' : '',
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
function tick() {
  const now = new Date(),
    today = dayKey(now);
  setText('#date', displayDay(today, { weekday: 'short', month: 'short', day: 'numeric' }));
  setText('#clock time', displayTime(now));
  if (timerEnd) {
    remaining = Math.max(0, Math.ceil((timerEnd - now.getTime()) / 1000));
    if (!remaining) {
      timerEnd = 0;
      toast('Focus session complete.' + agentsWaiting(), 8500);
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
  // The redraw replaces the tiles' and starters' buttons, so it waits while one of them has focus.
  if (clockEvening !== now.getHours() >= 17 && !document.activeElement?.closest('.hudpane, .starters')) {
    clockEvening = !clockEvening;
    if (typeof updateDeck === 'function') updateDeck();
  }
  remindersTick(now);
}
