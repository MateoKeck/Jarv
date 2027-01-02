'use strict';
const samples = {
  daybook: {
    q: 'Plan a voice shortcut for reminders.',
    lead: 'Start with “Remind me to call Sam tomorrow.”',
    list: ['Extract the task and local date.', 'Show an editable reminder.', 'Save only after confirmation.'],
    review: 'Guard the write. A canceled draft should leave no reminder.',
    code: 'const draft = parse(phrase, zone)\nif (await confirm(draft)) {\n  await reminders.add(draft)\n}',
  },
  aina: {
    q: 'Reuse one story across daily editions.',
    lead: 'Write the story once. Personalize where it appears.',
    list: ['Group sources by event.', 'Track the source revision.', 'Share text, audio, and video.'],
    review: 'Cache by story and revision. Keep ranking separate for each reader.',
    code: 'const key = [story.id, version]\nconst item = await cache.get(key)\nreturn item ?? render(story)',
  },
  sales: {
    q: 'Plan a follow-up from a sales call.',
    lead: 'Separate what the buyer said from what still needs checking.',
    list: ['Link notes to the dated call.', 'Quote the agreed next step.', 'Keep the email as a draft.'],
    review: 'Only propose CRM updates that have supporting evidence.',
    code: 'const facts = claims.filter(\n  claim => claim.sourceLine\n)\nreturn proposeUpdates(facts)',
  },
  jarv: {
    q: 'Review the agent handoff.',
    lead: 'The sender chooses exactly which lines to share.',
    list: ['Start with selected output.', 'Confirm the receiving agent.', 'Keep the draft editable.'],
    review: 'Never send a return key to a terminal that might be asking for approval.',
    code: 'const draft = getSelection()\nif (ready && userConfirmed) {\n  terminal.paste(draft)\n}',
  },
  other: {
    q: 'Plan a first test for this project.',
    lead: 'Choose one path with an observable outcome.',
    list: ['Write a minimal example.', 'Check the expected result.', 'Add a case that should fail.'],
    review: 'Keep the test independent of live accounts and network calls.',
    code: 'const input = makeFixture()\nconst result = process(input)\nexpect(result).toEqual(expected)',
  },
};
function highlight(text) {
  return esc(text).replace(
    /\b(const|if|await|return)\b|\b(\w+)(?=\()|\b(draft|item|facts|input|result)\b/g,
    (_all, a, b, c) => '<span class="' + (a ? 'kw' : b ? 'fun' : 'prop') + '">' + (a || b || c) + '</span>'
  );
}
const sampleText = (s, k) => (k === 'claude' ? [s.lead, ...s.list].join('\n') : s.review + '\n' + s.code);
let playback = null;
function sampleReply(s, k) {
  const prose = k === 'claude' ? s.lead : s.review;
  const lines =
    k === 'claude'
      ? '<ul class="cliList">' +
        s.list.map((v) => '<li><span class="check">+</span><span>' + esc(v) + '</span></li>').join('') +
        '</ul>'
      : '<pre class="snippet">' + highlight(s.code) + '</pre>';
  return (
    '<div class="lead"><span class="bullet">●</span><span class="prose">' +
    esc(prose) +
    '</span></div>' +
    lines
  );
}
function stopSample() {
  if (!playback) return;
  const { p, keys, id } = playback;
  clearInterval(id);
  playback = null;
  keys.forEach((k) => fillPane(p, k));
  drawComposer();
}
function playSample(p, keys) {
  if (playback) {
    stopSample();
    return;
  }
  if (keys.length === 2) arrange('split');
  else reveal(keys[0], false);
  const s = samples[p.seed],
    start = performance.now();
  if (lessMotion()) {
    keys.forEach((k) => fillPane(p, k));
    toast('Sample replies shown');
    return;
  }
  const targets = keys.map((k) => {
    const el = getPane(p, k);
    $('.agentScroll', el).scrollTop = 0;
    const typed = $('.qcopy', el);
    typed.textContent = '';
    const answer = $('.response', el);
    answer.innerHTML = '<span class="typing"></span>';
    return { k, typed, answer };
  });
  const play = () => {
    const t = (performance.now() - start) / 1000;
    for (const { k, typed, answer } of targets) {
      typed.textContent = s.q.slice(0, Math.floor((s.q.length * t) / 0.83));
      if (t < 1) continue;
      answer.innerHTML = sampleReply(s, k);
      const para = $('.prose', answer);
      if (t < 2.4) {
        para.textContent = para.textContent.slice(0, Math.floor((para.textContent.length * (t - 1)) / 1.4));
        para.classList.add('typing');
        answer.lastElementChild.hidden = true;
      } else if (k === 'claude') {
        $$('li', answer).forEach((li, i) => (li.hidden = t < 2.4 + 0.52 * i));
      } else {
        const block = $('pre', answer);
        block.innerHTML = highlight(s.code.slice(0, Math.floor((s.code.length * (t - 2.4)) / 1.66)));
      }
    }
    if (t > 4.2) stopSample();
  };
  playback = { p, keys, id: setInterval(play, 40) };
  drawComposer();
}
function signature(k) {
  const maker = k === 'claude' ? 'Anthropic' : k === 'codex' ? 'OpenAI' : 'Local';
  const info = k === 'claude' ? 'Plan mode' : k === 'codex' ? 'Read-only' : 'Interactive shell';
  return (
    '<div class="signature">' +
    heroIcon(k) +
    '<div><strong>' +
    names[k] +
    '</strong><div class="agentMeta">' +
    maker +
    ' <span>·</span> <i>' +
    info +
    '</i></div></div></div>'
  );
}
function renderAgent(p, k, el) {
  if (session(p, k)) {
    liveFoot(p, k);
    return;
  }
  const pane = getPane(p, k);
  pane.classList.remove('running');
  if (k === 'coderabbit') return renderReviewer(p, el);
  if (!mac) {
    if (!agents.includes(k)) {
      consolePane(p, el);
      return;
    }
    const s = samples[p.seed];
    el.innerHTML =
      '<div class="agentScroll">' +
      signature(k) +
      '<div class="sampleq"><span class="marker">›</span><span class="qcopy">' +
      esc(s.q) +
      '</span></div>' +
      '<div class="response">' +
      sampleReply(s, k) +
      '</div></div>' +
      '<div class="winfoot"><span class="state">' +
      ico('sample') +
      'Sample reply</span>' +
      '<button class="mutelink pass">' +
      ico('swap') +
      'Handoff</button>' +
      iconbtn('noteadd', 'Add reply to notes', 'save-reply') +
      iconbtn('copy', 'Copy reply', 'copy-reply') +
      '</div>';
    on('.pass', () => handoffDialog(p, k), el);
    on('.save-reply', () => appendNote(p, 'Sample · ' + names[k] + '\n' + sampleText(s, k)), el);
    on('.copy-reply', () => copy(sampleText(s, k)), el);
    return;
  }
  const command =
    k === 'claude'
      ? 'claude --permission-mode plan'
      : k === 'codex'
        ? 'codex --sandbox read-only -a on-request'
        : '/bin/zsh -l';
  const isAgent = agents.includes(k);
  // A new workspace has no folder yet, and Start asks for one first: say so before the picker opens.
  const instructions = isAgent
    ? folders[p.id]
      ? 'Start in review mode or choose one agent to edit the project. Use the bar below for a shared prompt.'
      : 'Start asks for this workspace’s project folder first. Review mode reads and plans without editing files.'
    : 'Run another CLI or a test command in the project folder. The shell uses your Mac account and its permissions.';
  const missing = isAgent && !binaries[k];
  el.innerHTML =
    '<div class="agentScroll waiting">' +
    signature(k) +
    '<div class="sampleq"><span class="marker">›</span><span>' +
    esc(command) +
    '</span></div>' +
    '<div class="tip">' +
    esc(
      missing
        ? 'Locate your installed ' + names[k] + ' command or open the installation guide.'
        : instructions
    ) +
    '</div>' +
    '<button class="secondary start">' +
    ico(missing ? 'connection' : 'play') +
    (missing ? 'Set up ' : 'Start ') +
    names[k] +
    '</button></div>' +
    '<div class="winfoot"><span class="state trunc">' +
    ico('folder') +
    '<span class="trunc">' +
    esc(folders[p.id] ? titleSlug(p) : 'No folder selected') +
    '</span></span>' +
    '<button class="mutelink choose">' +
    (folders[p.id] ? 'Show in Finder' : 'Choose folder') +
    '</button></div>';
  on('.start', () => (missing ? agentSettings() : launchDialog(p, [k])), el);
  on('.choose', () => (folders[p.id] ? api('finder', { project: p.id }) : chooseFolder(p)), el);
}
function composerHeight() {
  const q = $('#prompt');
  q.style.height = 'auto';
  q.style.height = q.scrollHeight + 'px';
}
function drawComposer() {
  const p = proj(),
    target = p.target,
    choices = targetNames(target);
  const b = $('#targets'),
    hasText = !!p.draft.trim();
  b.title = 'Choose recipients';
  b.setAttribute('aria-label', 'Recipients, ' + names[target]);
  b.innerHTML =
    '<span class="logopair">' +
    choices.map(ico).join('') +
    '</span><span>' +
    names[target] +
    '</span>' +
    ico('down');
  // With the floor open, its inspector can show another workspace. Name the bar's target.
  const where = p.visible.includes('floor') ? ' in ' + p.name : '';
  $('#prompt').placeholder = mac
    ? 'Ask ' + (target === 'both' ? 'both agents' : names[target]) + where + '…'
    : small()
      ? 'Draft a prompt…'
      : 'Draft a prompt for ' + (target === 'both' ? 'both agents' : names[target]) + '…';
  $('#pinDraft').hidden = !mac || !hasText;
  const active = choices.every((k) => running(p, k));
  let action, symbol;
  if (!mac) {
    [action, symbol] = hasText
      ? ['Save draft', 'bookmark']
      : playback
        ? ['Finish', 'stop']
        : ['Play demo', 'play'];
  } else if (!active) {
    [action, symbol] = [choices.length > 1 ? 'Start pair' : 'Start', 'play'];
  } else {
    [action, symbol] = hasText ? ['Paste', 'both'] : ['Focus', 'maximize'];
  }
  buttonLabel($('#go'), symbol, action);
  // Nothing typed and both running: the button only arranges the windows, so it stays quiet.
  $('#go').classList.toggle('idle', mac && active && !hasText);
  captureUI();
  composerHeight();
}
function setTarget(choice) {
  stopSample();
  proj().target = choice;
  save();
  drawComposer();
}
function composerSubmit() {
  const p = proj(),
    keys = targetNames(p.target);
  stopCapture();
  if (!mac) {
    if (!p.draft.trim()) return playSample(p, keys);
    savePrompt(p);
    p.draft = '';
    $('#prompt').value = '';
    save();
    drawComposer();
    return;
  }
  if (keys.some((k) => !running(p, k))) return launchDialog(p, keys, p.draft.trim());
  if (!p.draft.trim()) {
    if (keys.length === 2) arrange('split');
    reveal(keys[0]);
    return;
  }
  const text = p.draft.trim();
  if (!safePrompt(text)) throw Error('Remove terminal control characters and tabs before pasting.');
  if (!keys.every((k) => session(p, k)?.term.modes.bracketedPasteMode))
    return sheet(
      'Check the terminals',
      '<p>Finish sign-in and any trust dialogs first. Shared paste requires each CLI to enable bracketed paste. You can also copy the draft and paste manually.</p>',
      [
        cancel,
        [
          'Copy draft',
          () => {
            hideSheet();
            return copy(text);
          },
          'primary',
        ],
      ]
    );
  if (keys.length === 2) arrange('split');
  else reveal(keys[0]);
  // No return key is sent to a running agent, even when the pasted text spans lines.
  keys.forEach((k) => pasteNow(p, k, text));
  // Sent: the text now waits in each terminal (and in the floor's Recent list), so the bar
  // clears for the next prompt, as it already does after a launch with a prompt.
  p.draft = '';
  $('#prompt').value = '';
  save();
  drawComposer();
  session(p, keys[0]).term.focus();
  toast('Pasted. Check the prompt and press Return in each ready terminal.', 5500);
}
// Every paste into an agent terminal goes through here, so the checks can't be skipped.
// It never sends Return: the person reads the prompt and presses Return themselves.
function pasteNow(p, k, text) {
  const s = session(p, k);
  if (!s?.live) throw Error(names[k] + ' is not running in ' + p.name + '.');
  if (!safePrompt(text)) throw Error('Remove terminal control characters and tabs before pasting.');
  if (!s.term.modes.bracketedPasteMode) throw Error(names[k] + ' is not ready for a paste yet.');
  s.term.paste(text);
  s.pasted = Date.now();
  S.recent = remember(S.recent, text);
  save();
}
function agentMenu(p, k) {
  const isAgent = agents.includes(k);
  const actions = [];
  if (!mac && isAgent) {
    actions.push(
      ['Play this sample', () => playSample(p, [k]), 'play'],
      ['Draft a handoff', () => handoffDialog(p, k), 'swap']
    );
  }
  if (mac) {
    if (running(p, k)) {
      actions.push(['End session…', () => stopDialog(p, k), 'stop', '', 'danger']);
    } else actions.push(['Start session', () => launchDialog(p, [k]), 'play']);
    if (session(p, k))
      actions.push(
        ['Copy selected lines', () => copySelection(p, k), 'copy'],
        ['Draft a handoff', () => handoffDialog(p, k), 'swap']
      );
  }
  if (isAgent)
    actions.push([
      'Target this agent',
      () => {
        setTarget(k);
        $('#prompt').focus();
      },
      'target',
    ]);
  actions.push([mac ? 'CLI settings' : 'Get the Mac app', mac ? agentSettings : macGuide, 'laptop'], null);
  return actions;
}
function screenText(s, max = 26) {
  const buffer = s.term.buffer.active;
  // The floor asks for every desk's last lines each second. Only a finished write (s.rev,
  // counted in terminalEvent) or a resize can change them, so reuse the last answer until then.
  const key = s.rev + '|' + s.term.cols + 'x' + s.term.rows + '|' + buffer.type + '|' + buffer.length;
  if (s.screenKey !== key) {
    s.screenKey = key;
    s.screens = {};
  }
  return (s.screens[max] ??= readScreen(buffer, max));
}
function readScreen(buffer, max) {
  const lines = [];
  for (let i = Math.max(0, buffer.length - 125); i < buffer.length; i++) {
    const cell = buffer.getLine(i);
    if (!cell) continue;
    const line = cell.translateToString(true);
    if (cell.isWrapped && lines.length) lines[lines.length - 1] += line;
    else if (line.trim()) lines.push(line);
  }
  return lines.slice(-max).join('\n');
}
function copySelection(p, k) {
  const text = session(p, k)?.term.getSelection();
  if (!text) throw Error('Select text in the terminal first.');
  return copy(text);
}
function handoffDialog(p, k) {
  const editor = agents.find((key) => running(p, key) && session(p, key).writer);
  const dest = handoffTarget(k, editor);
  let source;
  if (mac) {
    const s = session(p, k);
    source = s?.term.getSelection() || (s ? screenText(s) : '');
  } else {
    source = sampleText(samples[p.seed], k);
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && getPane(p, k).contains(sel.anchorNode)) source = String(sel);
  }
  const draft = handoffDraft(source, names[k], !mac);
  const b = sheet(
    'Handoff to ' + names[dest],
    '<p>Review the excerpt and remove any secrets. This puts a draft in the shared bar for ' +
      esc(p.name) +
      '.</p>' +
      '<label class="field"><span>Draft to ' +
      names[dest] +
      '</span><textarea maxlength="24000" class="edit mono" rows="8"></textarea></label>',
    [cancel, ['Stage handoff', () => stageText($('textarea', b).value, dest, p), 'primary', 'swap']]
  );
  $('textarea', b).value = draft;
}

async function agentSettings() {
  if (!mac) return macGuide();
  binaries = await api('catalog');
  const body = sheet(
    'Coding tools',
    '<p>Jarv runs the command installed on your Mac. Sign in through each tool. Your provider’s usage limits and charges still apply.</p>' +
      namedCLIs
        .map(
          (k) =>
            '<div class="island"><h3>' +
            ico(k) +
            ' ' +
            names[k] +
            '</h3><code>' +
            esc(binaries[k] || 'No executable found') +
            '</code><div class="buttonrow"><button class="secondary" id="locate-' +
            k +
            '">Locate CLI</button><button class="secondary" id="docs-' +
            k +
            '">Official guide</button></div></div>'
        )
        .join('') +
      '<p class="subtext">Select only a trusted command. Use Shell and Second shell for other CLI agents.</p>',
    [['Refresh', agentSettings], done]
  );
  for (const k of namedCLIs) {
    on(
      '#locate-' + k,
      async () => {
        await api('binary', { kind: k });
        await agentSettings();
      },
      body
    );
    on('#docs-' + k, () => api('link', { target: k }), body);
    for (const p of S.projects) if (!session(p, k)) fillPane(p, k);
  }
}
async function launchDialog(p, keys, draft = '', assignment = null) {
  if (!mac) return macGuide();
  const start = keys.filter((k) => !running(p, k));
  if (!start.length) return;
  if (start.includes('coderabbit')) return reviewLaunch(p);
  if (assignment && (start.length !== 2 || p !== proj()))
    throw Error('The sessions changed. Save these prompts or try again.');
  const shell = start.some((k) => !agents.includes(k));
  if (!shell && start.some((k) => !binaries[k])) {
    await agentSettings();
    return;
  }
  if (!folders[p.id] && !(await chooseFolder(p))) return;
  if (!safePrompt(draft)) throw Error('Remove control characters and tabs from the prompt.');
  const projectFolder = folders[p.id];
  const commands = { ...binaries };
  const canAttach = !!draft && !shell && start.length === keys.length;
  const role =
    '<label class="field"><span>Who should start with editing enabled?</span><select id="initialWriter" class="select"><option value="">Neither · review only</option>' +
    start.map((k) => '<option value="' + k + '">' + names[k] + '</option>').join('') +
    '</select></label>' +
    '<p class="subtext">Review only is the safe start: agents read the project and plan instead of editing it. Review starts Claude in plan mode and Codex in a read-only sandbox. An editor starts Claude in default mode or Codex in workspace-write mode. CLI permissions, hooks, and mode changes still apply.</p>';
  const caption = start.map((k) => names[k]).join(' and ');
  const b = sheet(
    'Start ' + caption + '?',
    '<div class="island">' +
      ico('folder') +
      ' <code>' +
      esc(projectFolder) +
      '</code>' +
      start
        .map(
          (k) =>
            '<p class="subtext"><code>' + esc(agents.includes(k) ? commands[k] : '/bin/zsh') + '</code></p>'
        )
        .join('') +
      '</div>' +
      (shell
        ? '<p>The shell can run commands as your Mac user. Only run commands and open folders you trust.</p>'
        : role) +
      (assignment
        ? '<p>Each service receives its own prompt and may bill for use.</p>' +
          agents
            .map(
              (k) =>
                '<b>' + names[k] + '</b><pre class="promptDetail">' + esc(assignment.drafts[k]) + '</pre>'
            )
            .join('')
        : '') +
      (canAttach
        ? '<label class="choiceRow"><input type="checkbox" id="attachPrompt"> Run this prompt at launch</label><pre class="promptDetail"></pre>' +
          '<p class="subtext">Leave this unchecked to paste later. Your services may bill for use.</p>'
        : draft
          ? '<p>Once both terminals are ready, choose Paste to share your draft.</p>'
          : '') +
      (assignment || canAttach
        ? '<p class="subtext">Before running a prompt at launch, Jarv keeps a local copy in this workspace’s Prompts. You can remove it there. Launch prompts may also appear in the local process list. Remove secrets before continuing.</p>'
        : ''),
    [
      assignment ? ['Back', () => reviewPair(p, assignment.editor, assignment.drafts)] : cancel,
      [
        assignment ? 'Start and run both' : 'Start',
        async () => {
          const editor = $('#initialWriter', b)?.value;
          const prompt = $('#attachPrompt', b)?.checked ? draft : '';
          const checkLaunch = () => {
            if (
              p !== proj() ||
              projectFolder !== folders[p.id] ||
              start.some((k) => running(p, k) || commands[k] !== binaries[k]) ||
              editor !== $('#initialWriter', b)?.value ||
              prompt !== ($('#attachPrompt', b)?.checked ? draft : '')
            )
              throw Error('Launch details changed. Review the commands, folder and roles again.');
            if (
              editor &&
              [...sessionMap.values()].some((s) => s.live && s.writer && folders[s.p.id] === projectFolder)
            )
              throw Error('An editor is already open in this folder. Stop it or start in review mode.');
          };
          checkLaunch();
          if (assignment || prompt) {
            // A PTY can start successfully even if exec fails in the child.
            if (assignment) {
              for (const k of start) savePrompt(p, assignment.drafts[k], k);
            } else savePrompt(p, prompt, start.length === 2 ? 'both' : start[0]);
            const saved = await flushState();
            if (!b.isConnected || !$('#sheet').open || $('#sheet').inert) return;
            if (!saved) throw Error('No agents started. Save a backup and check local storage first.');
            checkLaunch();
          }
          hideSheet();
          if (S.area !== 'station') goArea('station');
          if (keys.length > 1) arrange('split');
          else reveal(start[0], false);
          const results = await Promise.allSettled(
            start.map((k) => spawnTerminal(p, k, editor === k, assignment ? assignment.drafts[k] : prompt))
          );
          const errors = [];
          results.forEach((result, i) => {
            if (result.status !== 'rejected') return;
            const k = start[i];
            errors.push(names[k] + ' · ' + (result.reason?.message || String(result.reason)));
          });
          if (errors.length) {
            problem(
              errors.join(' ') + (assignment || prompt ? ' Open Prompts to recover the failed launch.' : '')
            );
          } else if (draft && !prompt)
            toast('Finish setup, then choose Paste. Your draft is still in the bar.', 4200);
          if (!errors.length && prompt === p.draft.trim() && prompt) {
            p.draft = '';
            if (proj() === p) $('#prompt').value = '';
            save();
          }
          chrome();
        },
        'primary',
        'play',
      ],
    ]
  );
  if (canAttach) $('.promptDetail', b).textContent = draft;
  if (assignment) {
    const pick = $('#initialWriter', b);
    pick.value = assignment.editor;
    pick.disabled = true;
  }
}
function liveFoot(p, k) {
  const el = getPane(p, k),
    s = session(p, k);
  if (!s || !el) return;
  const foot = $('.winfoot', el);
  const status = s.live
    ? namedCLIs.includes(k)
      ? s.writer
        ? 'Editor'
        : 'Review'
      : 'Shell'
    : 'Ended' + (s.exit === undefined ? '' : ' · ' + s.exit);
  foot.innerHTML =
    '<span class="state" title="Initial mode. The CLI can change its permissions during a session.">' +
    (s.live ? '<span class="dot"></span>' : '') +
    esc(status) +
    (s.live ? '<span class="footLive" data-foot="' + s.id + '"></span>' : '') +
    '</span>' +
    '<button class="mutelink pass">' +
    ico('swap') +
    'Handoff</button>' +
    iconbtn('copy', 'Copy selection', 'sel') +
    iconbtn(s.live ? 'stop' : 'reset', s.live ? 'End session' : 'Start again', 'end');
  on('.pass', () => handoffDialog(p, k), foot);
  on('.sel', () => copySelection(p, k), foot);
  on('.end', () => (s.live ? stopDialog(p, k) : launchDialog(p, [k])), foot);
  // updateActivity writes the live status here every second without searching the page.
  s.foot = $('.footLive', foot);
}
function disposeSession(p, k) {
  const s = session(p, k);
  if (!s || s.live) return;
  clearTimeout(s.fitTimer);
  s.observer?.disconnect();
  s.term.dispose();
  sessionMap.delete(paneKey(p, k));
}
function resizeTermFonts() {
  for (const s of sessionMap.values()) {
    s.term.options.fontSize = S.font;
    if (s.mount.clientWidth > 0) s.fit.fit();
  }
}
function toBytes(str) {
  const raw = atob(str),
    data = new Uint8Array(raw.length);
  for (let i = 0; i < data.length; i++) data[i] = raw.charCodeAt(i);
  return data;
}
async function spawnTerminal(p, k, writer, prompt) {
  if (!mac || running(p, k)) return;
  const key = paneKey(p, k);
  const el = ensurePane(p, k),
    body = $('.winbody', el);
  disposeSession(p, k);
  const id = uid();
  const term = new Terminal({
    // With Reduce Motion on, the cursor holds still like every other animation in Jarv.
    cursorBlink: !lessMotion(),
    scrollback: 6000,
    allowTransparency: true,
    allowProposedApi: false,
    fontFamily: 'Menlo, Monaco, monospace',
    fontSize: S.font,
    macOptionIsMeta: true,
    lineHeight: 1.1,
    minimumContrastRatio: 4.5,
    theme: {
      background: '#15171c00',
      foreground: '#fffaf7',
      cursor: '#ffffff',
      selectionBackground: '#7299e885',
      black: '#383841',
      blue: '#91baff',
      cyan: '#70d5e9',
      red: '#ff867f',
      green: '#8bdbab',
      yellow: '#ffdb98',
      magenta: '#edabff',
      brightBlack: '#acacb5',
    },
    linkHandler: { activate: () => toast('Copy the URL into your browser to open it.') },
    windowOptions: {},
    disableStdin: false,
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  el.classList.add('running');
  body.innerHTML = '<div class="termHost"><div class="termMount"></div></div><div class="winfoot"></div>';
  const mount = $('.termMount', body),
    s = { id, term, fit, mount, live: true, p, k, writer, prompt, started: Date.now(), last: 0 };
  sessionMap.set(key, s);
  liveFoot(p, k);
  try {
    layout();
    term.open(mount);
    // Hyperlinks and clipboard requests from terminal output are not actions.
    term.parser.registerOscHandler(52, () => true);
    term.parser.registerOscHandler(8, () => true);
    if (mount.clientWidth > 0) fit.fit();
    const write = (text, binary = false) => {
      if (!s.live) return;
      if (text.length > 128000) return problem('That paste is too large. Break it into smaller pieces.');
      return attempt(() => api('input', { id, text, binary }));
    };
    term.onData((text) => {
      // Typing in the terminal means Mateo is looking, and acknowledges any paste there.
      // Terminal replies to the CLI and the paste itself don't count.
      if (Floor.userInput(text)) {
        s.seen = Date.now();
        s.pasted = 0;
      }
      return write(text);
    });
    term.onBinary((text) => write(text, true));
    term.attachCustomKeyEventHandler(
      (e) =>
        !(e.metaKey && ['k', 'b', 'j', 'l'].includes(e.key.toLowerCase())) &&
        // Auto-repeats of a Return pressed outside this terminal never reach the agent, and
        // Command-Return (which confirms dialogs) never reaches it at all: Mac terminals don't
        // pass Command keys to the program.
        !(e.key === 'Enter' && ((e.repeat && enterFrom !== term.textarea) || e.metaKey))
    );
    await api('start', { project: p.id, kind: k, id, rows: term.rows, cols: term.cols, writer, prompt });
    term.onResize(({ cols, rows }) => {
      if (s.live) api('resize', { id, cols, rows }).catch(() => {});
    });
    s.observer = new ResizeObserver(() => {
      clearTimeout(s.fitTimer);
      s.fitTimer = setTimeout(() => {
        if (mount.clientWidth > 0 && mount.clientHeight > 0) fit.fit();
      }, 68);
    });
    s.observer.observe(mount);
    if (front(p) === k) term.focus();
  } catch (e) {
    try {
      await api('stop', { id });
    } catch {}
    s.live = false;
    disposeSession(p, k);
    fillPane(p, k);
    throw e;
  }
}
function stopDialog(p, k, close = false) {
  const s = session(p, k);
  if (!s?.live) return;
  ask(
    'Stop ' + names[k] + '?',
    'This ends the running session in ' + p.name + '. Minimize the window to leave the process running.',
    'Stop session',
    async () => {
      if (session(p, k) !== s) return;
      s.closeAtExit = close;
      if (s.live) await api('stop', { id: s.id });
      else if (close) closePane(p, k);
    },
    true
  );
}
function terminalEvent(e) {
  const s = [...sessionMap.values()].find((x) => x.id === e.id);
  if (!s) return;
  if (e.kind === 'bytes') {
    const t = Date.now();
    // A new burst starts when output resumes after a quiet spell.
    if (!s.last || t - s.last >= Floor.quietAfter) s.burst = t;
    s.last = t;
    return new Promise((resolve) =>
      s.term.write(toBytes(e.data), () => {
        s.rev = (s.rev || 0) + 1;
        resolve(true);
      })
    );
  }
  if (e.kind === 'exit') {
    s.live = false;
    s.exit = e.code;
    s.stopped = Date.now();
    s.term.options.disableStdin = true;
    if (s.closeAtExit) closePane(s.p, s.k);
    else liveFoot(s.p, s.k);
    chrome();
    refreshAssist();
    if (e.code === 126 || e.code === 127)
      toast(
        names[s.k] +
          ' exited with code ' +
          e.code +
          '. Check the CLI path. Look in Prompts for any launch draft.',
        7600
      );
    else
      toast(
        names[s.k] +
          (e.code ? ' exited with code ' + e.code + ' in ' : ' ended in ') +
          s.p.name +
          (watching(s) ? '.' : '. Press ⌥5 to jump there.'),
        e.code ? 6000 : 3100
      );
  }
}
function activityText(s) {
  if (!s.live) return 'Ended' + (s.exit == null ? '' : ' · ' + s.exit);
  // Minutes and seconds for the first hour, then "7h 2m" so an overnight run stays readable.
  const up = Math.max(0, Math.floor((Date.now() - s.started) / 1000));
  return !s.last
    ? 'Starting'
    : (Date.now() - s.last < 2700 ? 'Output now' : 'Running') +
        ' · ' +
        (up < 3600 ? formatLeft(up) : Floor.since(up * 1000));
}
function updateActivity() {
  // Every second: look up the All sessions tiles once, not with two page-wide searches per
  // session (the page holds every terminal's rows), and check once whether the board in
  // front is on screen before any text changes, instead of one forced layout per tile.
  const tiles = new Map(),
    peeks = new Map(),
    board = S.area === 'station' ? getPane(proj(), 'activity') : null;
  for (const w of windows.values()) {
    if (w.dataset.kind !== 'activity') continue;
    for (const el of $$('[data-status]', w)) {
      const list = tiles.get(el.dataset.status);
      list ? list.push(el) : tiles.set(el.dataset.status, [el]);
    }
  }
  if (board?.getBoundingClientRect().width)
    for (const el of $$('[data-peek]', board)) peeks.set(el.dataset.peek, el);
  for (const s of sessionMap.values()) {
    // Window footers and All sessions say whether the agent is working, quiet, or needs you.
    const need = floorNeeds.get(s.p.id + ':' + s.k),
      live = need ? need.label : activityText(s),
      shown = tiles.get(s.id) || [];
    if (s.foot?.isConnected) shown.push(s.foot);
    for (const el of shown) {
      if (el.textContent !== live) el.textContent = live;
      el.classList.toggle('need', !!need);
    }
    const e = peeks.get(s.id);
    if (e) {
      const text = screenText(s, 2).slice(-350);
      if (e.textContent !== text) e.textContent = text;
    }
  }
  attentionTick();
  paintNeeds();
  if (proj()?.visible.includes('floor')) syncFloor();
}
// "Agent status" and "What did I miss?": needs first, then the rest, with clock times for
// long waits. Timing and exit codes only.
function activeBrief() {
  const rows = mac ? agentRoster() : [];
  if (!rows.length)
    return mac
      ? 'No terminals are running.'
      : 'The web preview has no live terminals. Use Coding Station on your Mac to run the agents.';
  return Floor.digest(rows, deskName, (t) => displayTime(new Date(t)), Date.now()).join('\n');
}
function sessionView(el) {
  // The same order as the Jarvis tile: desks that need you first.
  const order = agentRoster().map((r) => r.key);
  const all = [...sessionMap.values()].sort(
    (a, b) => order.indexOf(paneKey(a.p, a.k)) - order.indexOf(paneKey(b.p, b.k))
  );
  el.innerHTML =
    '<div class="toolarea"><h2>All sessions</h2><p class="helptext">' +
    (all.length
      ? 'Activity reflects terminal output. Open a session to check its progress or pending approvals.'
      : activeBrief()) +
    '</p><div class="activity-grid"></div></div><div class="toolfoot"><span class="state">' +
    all.filter((s) => s.live).length +
    ' running</span><button class="mutelink">' +
    (mac ? 'Start agents' : 'Get the Mac app') +
    '</button></div>';
  for (const s of all) {
    const item = make(
      'button',
      { class: 'activity-tile island' },
      '<span class="formrow">' +
        ico(s.k) +
        '<b>' +
        names[s.k] +
        '</b><span class="subtext trunc">' +
        esc(s.p.name) +
        '</span></span>' +
        '<pre data-peek="' +
        s.id +
        '"></pre><small data-status="' +
        s.id +
        '"></small>'
    );
    item.onclick = () => {
      switchWorkspace(s.p.id);
      reveal(s.k);
    };
    $('.activity-grid', el).append(item);
  }
  on(
    '.toolfoot button',
    () =>
      mac
        ? agents.every((k) => running(proj(), k))
          ? arrange('split')
          : launchDialog(proj(), agents)
        : macGuide(),
    el
  );
  updateActivity();
}
