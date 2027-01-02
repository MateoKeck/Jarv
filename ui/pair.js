'use strict';

function pairAgents(p = proj(), goal = p.draft) {
  if (p !== proj()) return;
  const body = sheet(
    'Pair agents',
    '<label class="field"><span>Shared goal in ' +
      esc(p.name) +
      '</span>' +
      '<textarea autofocus id="pairGoal" class="edit" rows="3" maxlength="23000" placeholder="What should they work on?"></textarea></label>' +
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
          reviewPair(p, editor, drafts);
        },
        'primary',
        'swap',
      ],
    ]
  );
  $('#pairGoal', body).value = goal;
  const editor = agents.find((k) => running(p, k) && session(p, k).writer);
  if (editor) $('#pairEditor', body).value = editor;
}

function reviewPair(p, editor, drafts) {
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
    cancel,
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
        if (!agents.every((k) => safePrompt(pair[k])))
          throw Error('Remove tabs or control characters from both prompts first.');
        hideSheet();
        switchWorkspace(p.id);
        arrange('split');
        for (const k of agents) pasteNow(p, k, pair[k]);
        toast('Check the prompts and current modes, then press Return in each terminal.', 5000);
      },
      'primary',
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
            '<label class="field agentField ' +
            k +
            '"><span>' +
            ico(k) +
            names[k] +
            '<em class="roleTag">' +
            role(k) +
            '</em></span>' +
            '<textarea id="draft-' +
            k +
            '" class="edit" rows="6" maxlength="24000"></textarea></label>'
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
