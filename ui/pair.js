'use strict';

function pairAgents(p = proj(), goal = p.draft, was = null) {
  if (p !== proj()) return;
  const body = sheet(
    'Pair agents',
    '<label class="field"><span>Shared goal in ' +
      esc(p.name) +
      '</span>' +
      '<textarea autofocus id="pairGoal" class="edit" rows="6" maxlength="23000" placeholder="What should they work on?"></textarea></label>' +
      '<label class="field"><span>Divide the work</span><select id="pairEditor" class="select">' +
      '<option value="">Claude plans · Codex designs tests</option>' +
      '<option value="claude">Claude implements · Codex reviews</option>' +
      '<option value="codex">Codex implements · Claude reviews</option></select></label>' +
      (p.note.trim()
        ? '<label class="choiceRow"><input type="checkbox" id="shareBrief"> Include this workspace’s notes in both prompts</label>'
        : '') +
      '<p class="subtext">You’ll see two editable prompts. When the editor finishes, use Handoff to give the reviewer the changed files and test results.</p>',
    [
      cancel,
      [
        'Review prompts',
        () => {
          const editor = $('#pairEditor', body).value;
          const drafts = pairPrompts(
            $('#pairGoal', body).value,
            editor,
            $('#shareBrief', body)?.checked ? p.note : ''
          );
          const now = { goal: $('#pairGoal', body).value, editor, notes: !!$('#shareBrief', body)?.checked };
          // Edited prompts survive a trip back unless the goal or roles changed.
          const same = was?.kept && ['goal', 'editor', 'notes'].every((x) => was[x] === now[x]);
          reviewPair(p, editor, same ? was.kept : drafts, now);
        },
        'primary',
        'swap',
      ],
    ]
  );
  $('#pairGoal', body).value = goal;
  const editor = agents.find((k) => running(p, k) && session(p, k).writer);
  if (was || editor) $('#pairEditor', body).value = was ? was.editor : editor;
  if (was?.notes && $('#shareBrief', body)) $('#shareBrief', body).checked = true;
}

function reviewPair(p, editor, drafts, was = null) {
  const folder = folders[p.id];
  const active = agents.filter((k) => running(p, k));
  const both = active.length === 2;
  const canStart = mac && !active.length && folder && agents.every((k) => binaries[k]);
  const explanation = !mac
    ? 'Save the individual prompts to this workspace. Use the Mac app to run both agents.'
    : both
      ? 'Pasting requires matching initial roles. Check the current permissions and press Return in each terminal yourself.'
      : canStart
        ? 'You can start both agents with these prompts after one more confirmation.'
        : active.length
          ? 'One agent is running. Save both prompts or start the missing agent and come back here.'
          : 'To launch from this screen, choose a workspace folder and set up both coding tools first.';
  const actions = [
    was ? ['Back', () => {
      const kept = Object.fromEntries(agents.map((k) => [k, $('#draft-' + k, body).value]));
      pairAgents(p, was.goal, { ...was, kept });
    }] : cancel,
    [
      mac ? 'Save prompts' : 'Save both prompts',
      () => {
        const pair = read();
        for (const k of agents) savePrompt(p, pair[k], k);
        hideSheet();
        switchWorkspace(p.id);
        reveal('prompts');
        toast('Two prompts saved. No agent was started.');
      },
      mac ? 'secondary' : 'primary',
    ],
  ];
  if (both)
    actions.push([
      'Paste both',
      () => {
        const pair = read();
        for (const k of agents) {
          const s = session(p, k);
          if (!s?.live || !s.term.modes.bracketedPasteMode || s.writer !== (editor === k))
            throw Error(
              'Both agents must be ready for paste and started in the selected roles. Save the prompts to use them individually.'
            );
        }
        hideSheet();
        switchWorkspace(p.id);
        arrange('split');
        for (const k of agents) pasteInto(session(p, k), pair[k]);
        // The dialog gave focus back to a terminal. Return there would run a prompt no one has checked.
        restOn(p, 'claude');
        toast('Check the prompts and current modes, then click in each terminal and press Return.', 5000);
      },
      // Pasting into two agents needs its own press, never ⌘⏎.
      'primary deliberate',
    ]);
  if (canStart)
    actions.push(['Review launch', () => launchDialog(p, agents, '', { editor, drafts: read() }), 'primary']);
  const role = (k) =>
    k === editor ? 'Implement' : editor ? 'Review' : k === 'claude' ? 'Plan' : 'Design tests';
  const body = sheet(
    'Review both prompts',
    '<p class="subtext">' +
      explanation +
      '</p>' +
      agents
        .map(
          (k) =>
            '<label class="field"><span>' +
            ico(k) +
            ' ' +
            names[k] +
            ' · ' +
            role(k) +
            '</span>' +
            '<textarea id="draft-' +
            k +
            '" class="edit" rows="5" maxlength="24000"></textarea></label>'
        )
        .join(''),
    actions
  );
  for (const k of agents) $('#draft-' + k, body).value = drafts[k];
  function read() {
    if (p !== proj() || folders[p.id] !== folder)
      throw Error('The workspace changed. Open Pair agents again.');
    const pair = {};
    for (const k of agents) {
      pair[k] = $('#draft-' + k, body).value.trim();
      if (!pair[k] || !safePrompt(pair[k]))
        throw Error('Check the prompt for ' + names[k] + '. Remove any tabs or control characters.');
    }
    return pair;
  }
}
