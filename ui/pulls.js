'use strict';
// Only the native GitHub bridge makes requests. This status view has no write path.
const validRepo = (s) =>
  typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(s) && !/\/\.{1,2}$/.test(s);

// A green rollup can include a skipped review or a workflow named CodeRabbit.
// Only a known completion from the actual GitHub App counts as finished.
const botName = (name) => /^coderabbit(?:ai)?$/i.test(name || '');
const botCheck = (j) => j.checkSuite?.app?.slug === 'coderabbitai' && botName(j.name);
function reviewCoverage(list) {
  const rows = list?.nodes?.filter(Boolean) || [];
  if (list && list.totalCount !== rows.length) return 'Incomplete check list';
  const jobs = rows.filter(botCheck);
  if (!jobs.length) return 'No verified bot check';
  if (jobs.length > 1) return 'Multiple checks · inspect on GitHub';
  const j = jobs[0];
  if (j.status !== 'COMPLETED') return 'Pending';
  if (/rate limit|review limit/i.test(j.title)) return 'Rate limited';
  if (j.conclusion === 'SUCCESS' && /^(?:finished|review completed)$/i.test(j.title?.trim()))
    return 'Finished';
  if (j.conclusion === 'SKIPPED' || /skipped/i.test(j.title)) return 'Skipped';
  return 'Review unconfirmed · inspect on GitHub';
}

function checkCoverage(rollup) {
  const rows = rollup?.contexts?.nodes?.filter(Boolean) || [];
  // Honor failures and pending work even if GitHub omitted some check details.
  if (['FAILURE', 'ERROR'].includes(rollup?.state)) return 'failed';
  if (['PENDING', 'EXPECTED'].includes(rollup?.state)) return 'pending';
  if (rollup?.state !== 'SUCCESS' || !rows.length) return 'unknown';
  if (rollup.contexts.totalCount !== rows.length) return 'partial';
  // A plain status or workflow named after the reviewer cannot establish
  // either a verified review or a passing build.
  const others = rows.filter((j) => !botName(j.name || j.context));
  if (!others.length) return rows.every((j) => botCheck(j) || botName(j.context)) ? 'review' : 'unconfirmed';
  const passed = others.filter((j) => j.conclusion === 'SUCCESS' || j.state === 'SUCCESS');
  if (!passed.length) return 'unconfirmed';
  return passed.length === others.length ? 'passed' : 'mixed';
}

const maxLoadedPulls = 240;
const pullCursor = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[^!-~]/.test(value);

function readPulls(payload, repo, expanded = false) {
  const source = payload?.data?.repository,
    list = source?.pullRequests;
  if (
    !validRepo(repo) ||
    payload?.errors?.length ||
    source?.nameWithOwner?.toLowerCase() !== repo.toLowerCase() ||
    !Array.isArray(list?.nodes) ||
    !Number.isInteger(list.totalCount) ||
    list.totalCount < list.nodes.length ||
    list.nodes.length > (expanded ? 60 : 12)
  )
    throw Error('GitHub returned an incomplete response. Check the repository name and access.');
  const rows = list.nodes.map((pr) => {
    if (
      !Number.isInteger(pr?.number) ||
      pr.number < 1 ||
      pr.number > 2147483647 ||
      typeof pr.title !== 'string' ||
      !/^[a-f0-9]{40}$/.test(pr.headRefOid)
    )
      throw Error('GitHub returned an invalid pull request.');
    const commit = pr.commits?.nodes?.[0]?.commit;
    const rollup = commit?.oid === pr.headRefOid ? commit.statusCheckRollup : null;
    const checks = (rollup?.contexts?.nodes || []).filter(Boolean).map((job) => ({
      name: String(job.name || job.context || 'Unnamed check').slice(0, 128),
      result: String(job.conclusion || job.status || job.state || 'unknown')
        .toLowerCase()
        .replaceAll('_', ' '),
    }));
    const total = rollup?.contexts?.totalCount || 0;
    return {
      number: pr.number,
      title: pr.title.slice(0, 220),
      head: pr.headRefOid,
      draft: pr.isDraft === true,
      changes: pr.reviewDecision === 'CHANGES_REQUESTED',
      review: reviewCoverage(rollup?.contexts),
      ci: checkCoverage(rollup),
      checks,
      total,
    };
  });
  if (new Set(rows.map((p) => p.number)).size !== rows.length)
    throw Error('GitHub returned a repeated PR. Refresh to try again.');
  const info = list.pageInfo;
  if (info && (typeof info.hasNextPage !== 'boolean' || (info.hasNextPage && !pullCursor(info.endCursor))))
    throw Error('Invalid GitHub page. Refresh to try again.');
  const next = info?.hasNextPage === true ? info.endCursor : null;
  return { total: list.totalCount, rows, next };
}

// Updates can move a PR between pages. Never silently replace a displayed
// commit with older checks or count the same PR as two completed reviews.
function joinPullPage(state, payload) {
  if (!state.expanded || !pullCursor(state.next) || state.rows.length >= maxLoadedPulls)
    throw Error('Refresh the newest PRs first.');
  const page = readPulls(payload, state.repo, true);
  const rows = state.rows.concat(page.rows);
  if (
    !payload.data.repository.pullRequests.pageInfo ||
    !page.rows.length ||
    page.total !== state.total ||
    page.next === state.next ||
    rows.length > page.total ||
    rows.length > maxLoadedPulls ||
    rows.length < page.total !== !!page.next ||
    new Set(rows.map((p) => p.number)).size !== rows.length
  )
    throw Error('The open PR list changed. Refresh the newest PRs first.');
  return { rows, next: page.next };
}

function pullGoal(repo, pr) {
  if (!validRepo(repo) || !/^[a-f0-9]{40}$/.test(pr.head) || !Number.isInteger(pr.number) || pr.number < 1)
    throw Error('Refresh the pull request first.');
  // PR titles, logs and reviewer text are untrusted. Never insert them into agent instructions.
  return (
    'Investigate ' +
    repo +
    ' PR #' +
    pr.number +
    ' at ' +
    pr.head +
    '. ' +
    'First verify the repository and commit. Stop and report if they differ. Identify any failing checks or requested changes. ' +
    'Distinguish runner failures from test failures. Propose the smallest fix and a way to verify it. Do not push, merge, post, or rerun jobs.'
  );
}
if (typeof module !== 'undefined' && module.exports)
  module.exports = { validRepo, readPulls, pullGoal, joinPullPage };

const pullStates = new Map();
const pullsTTL = 5 * 60 * 1000;
const pullLabels = {
  failed: 'Checks failed',
  pending: 'Checks pending',
  passed: 'Reported checks passed',
  review: 'CodeRabbit only',
  mixed: 'Mixed check results',
  partial: 'Incomplete checks',
  unconfirmed: 'No other passing check',
  unknown: 'No checks reported',
};
function updatePull(p) {
  if (getPane(p, 'pulls')) fillPane(p, 'pulls');
  if (briefOpen()) drawBrief();
}
async function refreshPull(p, force = false, expanded = false) {
  const repo = watched[p.id],
    previous = pullStates.get(p.id);
  if (!mac || !repo || previous?.busy || (!force && previous?.at && Date.now() - previous.at < pullsTTL))
    return;
  const s = { busy: true, repo, expanded, filter: previous?.filter || 'all' };
  pullStates.set(p.id, s);
  updatePull(p);
  try {
    const payload = JSON.parse(await api('pulls', { project: p.id, repo, expanded }));
    Object.assign(s, readPulls(payload, repo, expanded));
  } catch (e) {
    s.error = String(e.message || e);
  } finally {
    s.at = Date.now();
    s.busy = false;
    if (pullStates.get(p.id) === s) updatePull(p);
  }
}

async function loadOlderPulls(p, s) {
  const current = () => s === pullStates.get(p.id) && watched[p.id] === s.repo;
  if (!mac || !current() || s.busy || !s.expanded || !s.next || s.rows.length >= maxLoadedPulls) return;
  if (Date.now() - s.at > pullsTTL) return toast('Refresh the newest PRs before loading more.');
  s.busy = true;
  s.moreError = '';
  updatePull(p);
  try {
    const raw = await api('pulls', { project: p.id, repo: s.repo, expanded: true, after: s.next });
    if (current()) Object.assign(s, joinPullPage(s, JSON.parse(raw)));
  } catch (e) {
    s.moreError = 'Kept the previous list. ' + String(e.message || e);
  } finally {
    s.busy = false;
    // Appending a page cannot make the checks on earlier pages any fresher.
    if (current()) updatePull(p);
  }
}

function linkGitHub(p) {
  if (!mac) return macGuide();
  const link = watched[p.id];
  const body = sheet(
    'GitHub · ' + p.name,
    field(
      'Repository on github.com',
      'repoName',
      link || '',
      'placeholder="owner/repository" maxlength="140" autofocus spellcheck="false"'
    ) +
      '<p class="subtext">Opening Pull requests or the Daily brief reads the 12 most recently updated open PRs on this repository. You can choose to read up to 60 at a time, up to 240 total. Automatic refreshes read up to 12. The brief refreshes about every five minutes while visible, using the GitHub CLI account on this Mac.</p>' +
      '<div class="island"><p class="subtext">Install <code>gh</code> with Homebrew and run <code>gh auth login</code> in Terminal. Jarv stores the repository name locally. Check results stay in memory. Jarv can’t post, rerun, or merge from this connection.</p>' +
      '<div class="buttonrow"><button class="secondary" id="ghCli">' +
      ico('download') +
      'Get the GitHub CLI</button></div></div>',
    [
      ...(link ? [['Disconnect', () => applyLink(''), 'secondary danger lead']] : []),
      cancel,
      [
        'Link and read',
        () =>
          applyLink(
            $('#repoName', body)
              .value.trim()
              .replace(/^https:\/\/github\.com\//i, '')
              .replace(/\/$/, ''),
            true
          ),
        'primary',
      ],
    ]
  );
  on('#ghCli', () => api('link', { target: 'github' }), body);
  enterSubmit($('#repoName', body));
  async function applyLink(repo, linking = false) {
    if (linking && !validRepo(repo))
      throw Error('Enter the GitHub owner and repository separated by a slash.');
    if (!S.projects.includes(p)) throw Error('Reopen the workspace first.');
    await api('linkRepo', { project: p.id, repo });
    if (repo) watched[p.id] = repo;
    else delete watched[p.id];
    pullStates.delete(p.id);
    updatePull(p);
    if (!body.isConnected || !$('#sheet').open) return;
    hideSheet();
    if (repo) {
      switchWorkspace(p.id);
      reveal('pulls');
    }
  }
}

function investigate(p, s, pr) {
  if (s !== pullStates.get(p.id) || watched[p.id] !== s.repo)
    return toast('Refresh before drafting the handoff.');
  switchWorkspace(p.id);
  pairAgents(p, pullGoal(s.repo, pr));
  // Always start an investigation as a proposal, even if an editor is running.
  $('#pairEditor').value = '';
}
// Check results are GitHub's words, lowercased. Only their tone changes here.
const checkTone = (r) =>
  /success/.test(r)
    ? 'ok'
    : /fail|error|cancel|timed out|action required|startup/.test(r)
      ? 'err'
      : /progress|queued|pending|expected|waiting|requested/.test(r)
        ? 'warn'
        : '';
function pullView(p, host) {
  const repo = watched[p.id],
    state = pullStates.get(p.id);
  host.innerHTML =
    '<div class="toolarea pullbody"><header class="pullHead">' +
    ico('pulls') +
    '<h2 class="trunc">' +
    esc(repo || 'Pull requests') +
    '</h2><span class="stretch"></span></header></div>';
  const root = $('.pullbody', host),
    bar = $('header', root);
  const button = (container, label, action, main = false, symbol = '') => {
    const b = onRelease(
      make('button', { class: main ? 'primary' : 'secondary' }, (symbol ? ico(symbol) : '') + esc(label))
    );
    b.onclick = () => attempt(action);
    container.append(b);
    return b;
  };
  const note = (label, container = root, cls = 'helptext') => {
    const p = make('p', { class: cls });
    p.textContent = label;
    container.append(p);
    return p;
  };
  // Centered message with the next step, for every state without a list.
  const empty = (icon, title, text, tone = '') => {
    const box = make(
      'div',
      { class: 'toolEmpty' + (tone ? ' ' + tone : '') },
      '<span class="emptyMark">' + ico(icon) + '</span><b></b>'
    );
    $('b', box).textContent = title;
    if (text) note(text, box, 'subtext');
    root.append(box);
    root.classList.add('centered');
    return box;
  };
  const foot = (text) => {
    const f = make('div', { class: 'toolfoot' }, '<span class="state trunc"></span>');
    $('.state', f).textContent = text;
    host.append(f);
    return f;
  };
  if (!repo) {
    bar.hidden = true;
    const box = empty(
      'pulls',
      mac ? 'Link a GitHub repository' : 'Pull requests on your Mac',
      'See failed builds, requested changes and CodeRabbit status for this workspace. Prepare a separate investigation for Claude Code and Codex.'
    );
    note(
      mac
        ? 'Reading checks does not start an agent.'
        : 'GitHub access is available in the Mac app. The web preview has no account access.',
      box,
      'subtext'
    );
    button(
      box,
      mac ? 'Link repository' : 'Set up on Mac',
      () => linkGitHub(p),
      true,
      mac ? 'pulls' : 'laptop'
    );
    return;
  }
  button(bar, 'Manage', () => linkGitHub(p));
  const read = button(
    bar,
    state?.expanded ? 'Refresh 12' : 'Refresh',
    () => refreshPull(p, true),
    false,
    'reset'
  );
  read.title = 'Read the 12 most recently updated open PRs again';
  if (!state) {
    const box = empty(
      'pulls',
      'Not read yet',
      'Select Refresh to read checks. Reading checks does not start an agent.'
    );
    button(box, 'Refresh', () => refreshPull(p, true), true, 'reset');
    return;
  }
  if (state.busy) {
    read.disabled = true;
    empty('pulls', 'Reading GitHub…', '', 'busy');
    foot('Reading ' + repo + '…');
    return;
  }
  if (state.error) {
    const box = empty('info', 'GitHub is unavailable', state.error, 'bad');
    const row = make('div', { class: 'buttonrow' });
    button(row, 'Try again', () => refreshPull(p, true), true, 'reset');
    button(row, 'Repository settings', () => linkGitHub(p));
    box.append(row);
    return;
  }
  const when = new Date(state.at);
  const footer = foot(
    state.rows.length +
      ' of ' +
      state.total +
      ' open · first read ' +
      (dayKey(when) === dayKey() ? '' : displayDay(dayKey(when)) + ' at ') +
      displayTime(when)
  );
  if (state.total > 12) {
    const more = (label, action) => {
      const b = make('button', { class: 'mutelink' }, esc(label));
      b.onclick = () => attempt(action);
      footer.append(b);
    };
    more(state.expanded ? 'Refresh newest 60' : 'Load up to 60', () => refreshPull(p, true, true));
    if (state.expanded && state.next && state.rows.length < maxLoadedPulls)
      more('Load next 60', () => loadOlderPulls(p, state));
  }
  if (state.moreError) note(state.moreError, root, 'helptext pullAlert');
  if (!state.rows.length) {
    empty('check', 'No open pull requests', repo + ' has no open PRs right now.');
    return;
  }
  const unconfirmed = state.rows.filter((pr) => pr.review !== 'Finished');
  const failed = state.rows.filter((pr) => pr.ci === 'failed');
  // One segmented control; the same filter values as before.
  const filter = make('div', { class: 'prFilter', role: 'group', 'aria-label': 'Filter loaded PRs' });
  const current = ['all', 'review', 'failed'].includes(state.filter) ? state.filter : 'all';
  for (const [value, label, brief, n] of [
    ['all', 'All loaded', 'All', state.rows.length],
    ['review', 'CodeRabbit unconfirmed', 'Unconfirmed', unconfirmed.length],
    ['failed', 'Failed checks', 'Failed', failed.length],
  ]) {
    // A narrow window shows the short label; the full one stays the accessible name.
    const b = make(
      'button',
      {
        type: 'button',
        'data-filter': value,
        'aria-pressed': String(current === value),
        'aria-label': label + ', ' + n,
        title: label,
      },
      '<span class="long">' +
        label +
        '</span><span class="short" aria-hidden="true">' +
        brief +
        '</span><span class="n">' +
        n +
        '</span>'
    );
    b.onclick = () => {
      state.filter = value;
      pullView(p, host);
      $('.prFilter [data-filter="' + value + '"]', host)?.focus({ preventScroll: true });
    };
    filter.append(b);
  }
  root.append(filter);
  const shown = current === 'review' ? unconfirmed : current === 'failed' ? failed : state.rows;
  if (!shown.length) note('No matches among the PRs loaded here.', root, 'helptext pullNone');
  const list = make('div', { class: 'prList' });
  root.append(list);
  for (const pr of shown) {
    const item = make(
      'article',
      { class: 'pritem' },
      '<div class="prMain"><div class="prTop"><b class="prState ' +
        pr.ci +
        '">' +
        pullLabels[pr.ci] +
        '</b>' +
        (pr.draft ? '<span class="prTag">Draft</span>' : '') +
        (pr.changes ? '<span class="prTag warn">Changes requested</span>' : '') +
        '<span class="prNum mono">#' +
        pr.number +
        ' · ' +
        pr.head.slice(0, 7) +
        '</span></div>' +
        '<h3>' +
        esc(pr.title) +
        '</h3><p class="prMeta">' +
        ico('coderabbit') +
        '<span></span></p></div>'
    );
    $('.prMeta span', item).textContent = 'CodeRabbit · ' + pr.review;
    list.append(item);
    const main = $('.prMain', item);
    if (pr.checks.length) {
      const details = make(
        'details',
        { class: 'prChecks' },
        '<summary>' + pr.checks.length + ' of ' + pr.total + ' checks</summary><ul></ul>'
      );
      details.ontoggle = () => {
        if (!details.open) return;
        details.ontoggle = null;
        for (const c of pr.checks) {
          const li = make(
            'li',
            { class: 'tone-' + (checkTone(c.result) || 'none') },
            '<span></span><small></small>'
          );
          $('span', li).textContent = c.name;
          $('small', li).textContent = c.result;
          $('ul', details).append(li);
        }
      };
      main.append(details);
    }
    const row = make('div', { class: 'prActions' });
    button(row, 'Open PR', () => api('openPull', { project: p.id, repo, number: pr.number }));
    button(row, 'Draft handoff', () => investigate(p, state, pr), false, 'swap');
    item.append(row);
  }
  note(
    'Review completion does not verify a build or resolve findings. Expand the checks on each commit to see which jobs ran.' +
      (state.next && state.rows.length >= maxLoadedPulls
        ? ' Showing up to ' + maxLoadedPulls + ' PRs. Open GitHub to see more.'
        : ''),
    root,
    'subtext pullCaveat'
  );
}
