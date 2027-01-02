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
  if (!others.length)
    return rows.every((j) => botCheck(j) || botName(j.context)) ? 'review' : 'unconfirmed';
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
    (rows.length < page.total) !== !!page.next ||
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
      '<p>Jarv reads the 12 most recently updated open PRs here and in the Daily brief, about every five minutes while the brief is visible. It can’t post, rerun or merge.</p>' +
      '<p class="subtext">This uses the GitHub CLI account on this Mac. To set it up, install <code>gh</code> with Homebrew and run <code>gh auth login</code> in Terminal. Jarv saves the repository name and keeps check results in memory only.</p>',
    [
      cancel,
      ['Get CLI', () => api('link', { target: 'github' })],
      ...(link ? [['Disconnect', () => applyLink('')]] : []),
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
// Names only, for reading here. They never go into an agent's prompt.
function badNames(pr) {
  const bad = pr.checks.filter((c) => /^(?:failure|error|timed out|cancelled|action required|startup failure)$/.test(c.result));
  // GitHub can report a failure that isn't among the checks loaded here.
  if (!bad.length) return pr.total > pr.checks.length ? 'Failing check not loaded · open the PR' : 'GitHub did not name the failing check';
  return bad.slice(0, 2).map((c) => c.name + ' ' + (c.result === 'failure' ? 'failed' : c.result)).join(', ') + (bad.length > 2 ? ' and ' + (bad.length - 2) + ' more' : '');
}
function pullView(p, host) {
  const repo = watched[p.id],
    state = pullStates.get(p.id);
  host.innerHTML =
    '<div class="toolarea pullbody"><header><h2>' +
    esc(repo || 'Pull requests') +
    '</h2><span class="stretch"></span></header></div>';
  const root = $('.pullbody', host),
    bar = $('header', root);
  const button = (container, label, action, main = false) => {
    const b = make('button', { class: main ? 'primary' : 'secondary' }, esc(label));
    b.onclick = () => attempt(action);
    container.append(b);
    return b;
  };
  const note = (label, container = root) => {
    const p = make('p', { class: 'helptext' });
    p.textContent = label;
    container.append(p);
  };
  if (!repo) {
    const empty = make(
      'div',
      { class: 'emptyState' },
      ico('pulls') +
        '<h3>No repository linked</h3><p>' +
        (mac
          ? 'See failed builds, requested changes and CodeRabbit status here. Reading checks never starts an agent.'
          : 'GitHub access is available in the Mac app. The web preview has no account access.') +
        '</p>'
    );
    root.replaceChildren(empty);
    button(empty, mac ? 'Link repository' : 'Set up on Mac', () => linkGitHub(p), true);
    return;
  }
  button(bar, 'Manage', () => linkGitHub(p));
  const read = button(bar, state?.expanded ? 'Refresh 12' : 'Refresh', () => refreshPull(p, true));
  if (!state) return note('Select Refresh to read checks.');
  if (state.busy) {
    read.disabled = true;
    return note('Reading GitHub…');
  }
  if (state.error) return note('Unavailable. ' + state.error);
  if (state.total > 12) {
    const group = make('div', { class: 'buttonrow' });
    button(group, state.expanded ? 'Refresh newest 60' : 'Load up to 60', () => refreshPull(p, true, true));
    if (state.expanded && state.next && state.rows.length < maxLoadedPulls)
      button(group, 'Load next 60', () => loadOlderPulls(p, state));
    root.append(group);
    if (state.next && state.rows.length >= maxLoadedPulls)
      note('Showing up to ' + maxLoadedPulls + ' PRs. Open GitHub to see more.');
  }
  if (state.moreError) note(state.moreError);
  note(
    state.rows.length +
      ' of ' +
      state.total +
      ' open · read ' +
      displayDay(dayKey(new Date(state.at))) +
      ' at ' +
      displayTime(new Date(state.at)) +
      '.'
  );
  if (!state.rows.length) return;
  const unconfirmed = state.rows.filter((pr) => pr.review !== 'Finished');
  const failed = state.rows.filter((pr) => pr.ci === 'failed');
  const action = state.rows.filter((pr) => pr.ci === 'failed' || pr.changes);
  const filter = make('select', { class: 'select prFilter', 'aria-label': 'Filter loaded PRs' });
  filter.append(
    new Option('All loaded PRs · ' + state.rows.length, 'all'),
    new Option('Needs action · ' + action.length, 'action'),
    new Option('CodeRabbit unconfirmed · ' + unconfirmed.length, 'review'),
    new Option('Failed checks · ' + failed.length, 'failed')
  );
  filter.value = state.filter || 'all';
  filter.onchange = () => {
    state.filter = filter.value;
    pullView(p, host);
    $('.prFilter', host)?.focus({ preventScroll: true });
  };
  const tools = make('div', { class: 'prTools' });
  tools.append(filter, root.querySelector(':scope > .helptext:last-of-type'));
  const more = root.querySelector(':scope > .buttonrow');
  if (more) tools.append(more);
  root.append(tools);
  // Failed checks and requested changes first. Each group keeps GitHub's newest-first order.
  const needs = (pr) => (pr.ci === 'failed' ? 0 : pr.changes ? 1 : 2);
  const shown = (filter.value === 'action' ? action : filter.value === 'review' ? unconfirmed : filter.value === 'failed' ? failed : [...state.rows]).sort(
    (a, b) => needs(a) - needs(b)
  );
  if (!shown.length) note('No matches among the PRs loaded here.');
  for (const pr of shown) {
    const item = make(
      'article',
      { class: 'island pritem' + (needs(pr) < 2 ? ' needs' : '') },
      '<header><b class="prState ' +
        (needs(pr) === 1 ? 'failed' : pr.ci) +
        '">' +
        (needs(pr) === 1 ? 'Changes requested' : pullLabels[pr.ci]) +
        '</b><span class="mono">#' +
        pr.number +
        '</span></header>' +
        '<h3>' +
        esc(pr.title) +
        '</h3>'
    );
    root.append(item);
    const checks = [
      pr.draft ? 'Draft' : '',
      pr.ci === 'failed' ? badNames(pr) : '',
      pr.changes ? (pr.ci === 'failed' ? 'Changes requested' : pullLabels[pr.ci]) : '',
      'CodeRabbit · ' + pr.review,
    ].filter(Boolean);
    note(checks.join(' · '), item);
    if (pr.checks.length) {
      const details = make(
        'details',
        {},
        '<summary>' + pr.checks.length + ' of ' + pr.total + ' checks</summary>'
      );
      details.ontoggle = () => {
        if (!details.open) return;
        details.ontoggle = null;
        for (const c of pr.checks) note(c.name + ' · ' + c.result, details);
      };
      item.append(details);
    }
    const row = make('div', { class: 'buttonrow' });
    button(row, 'Open PR', () => api('openPull', { project: p.id, repo, number: pr.number }));
    button(row, 'Pair on this…', () => investigate(p, state, pr));
    item.append(row);
    for (const b of $$('button', item)) b.dataset.focus = pr.number + ' ' + b.textContent.trim();
  }
  note('A finished review doesn’t mean the build passed or the findings are fixed. Open a PR’s checks to see which jobs ran.');
}
