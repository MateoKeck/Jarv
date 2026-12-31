'use strict';

// Opening the window or asking for it by voice never runs the reviewer.
function renderReviewer(p, el) {
  const found = mac && binaries.coderabbit;
  const caption = !mac ? 'Get the Mac app' : found ? 'Review changes…' : 'Set up CodeRabbit';
  el.innerHTML =
    '<div class="agentScroll waiting"><div class="signature"><div class="reviewmark">' +
    ico('coderabbit') +
    '</div><div><strong>CodeRabbit</strong><div class="agentMeta">CLI <span>·</span> Working tree</div></div></div>' +
    '<div class="sampleq"><span class="marker">›</span><span>coderabbit review --uncommitted</span></div>' +
    '<div class="tip">Review staged changes and edits to tracked files. Hand selected findings to a coding agent. ' +
    (mac
      ? 'Sign in with the CodeRabbit CLI first.'
      : 'This review runs from your Mac. The browser has no access to your project files.') +
    '</div><button class="secondary start">' +
    ico('shield') +
    caption +
    '</button></div>' +
    '<div class="winfoot"><span class="state trunc">' +
    ico('folder') +
    '<span class="trunc">' +
    esc(mac ? (folders[p.id] ? titleSlug(p) : 'No folder selected') : 'Mac feature') +
    '</span></span>' +
    (mac
      ? '<button class="mutelink docs">Official guide</button>'
      : '<a class="mutelink" href="https://github.com/MateoKeck/Jarv/pull/1" target="_blank" rel="noreferrer noopener">Jarv pull request</a>') +
    '</div>';
  on('.start', () => reviewLaunch(p), el);
  on('.docs', () => api('link', { target: 'coderabbit' }), el);
}

async function reviewLaunch(p) {
  if (!mac) return macGuide();
  if (!binaries.coderabbit) return agentSettings();
  if (!folders[p.id] && !(await chooseFolder(p))) return;
  const folder = folders[p.id],
    file = binaries.coderabbit;
  sheet(
    'Send these changes to CodeRabbit?',
    '<div class="island">' +
      ico('folder') +
      ' <code>' +
      esc(folder) +
      '</code>' +
      '<p class="subtext"><code>' +
      esc(file) +
      ' review --uncommitted</code></p></div>' +
      '<p>CodeRabbit receives the changes and project context needed to review them. Check for secrets and finish edits before running. Provider limits and charges may apply.</p>' +
      '<p class="subtext">This is a separate review of staged and tracked local edits. It does not commit, push, or replace the GitHub pull request review.</p>',
    [
      cancel,
      [
        'Run review',
        async () => {
          if (
            p !== proj() ||
            folders[p.id] !== folder ||
            binaries.coderabbit !== file ||
            running(p, 'coderabbit')
          )
            throw Error('The workspace or reviewer changed. Try again.');
          hideSheet();
          reveal('coderabbit', false);
          await spawnTerminal(p, 'coderabbit', false, '');
          chrome();
        },
        'primary',
        'shield',
      ],
    ]
  );
}
