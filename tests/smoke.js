// Evaluated by WebKit against a fresh, throwaway desktop in --smoke only.
function checkFocusedApps() {
  const views = {
    station: '#stage',
    jarvis: '#assistantSpace',
    health: '#healthSpace',
    markets: '#marketSpace',
    creator: '#creatorSpace',
  };
  for (const view of Object.keys(views)) {
    if (!openView(view) || entryView() !== view || getComputedStyle($('#switcher')).display !== 'none')
      throw Error('App launcher failed for ' + view);
    for (const [other, selector] of Object.entries(views)) {
      if ($(selector).hidden !== (other !== view)) throw Error('Incorrect visibility for ' + other);
    }
  }
  if (!openView('brief') || !$('#briefPage h1')) throw Error('No daily brief');

  // Exercise the XML parser with invented observations. No account or feed request.
  const xml =
    '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices">' +
    '<entry><d:NEW_DATE>2025-01-02</d:NEW_DATE><d:BC_2YEAR>3</d:BC_2YEAR><d:BC_10YEAR>4</d:BC_10YEAR></entry>' +
    '<entry><d:NEW_DATE>2025-01-03</d:NEW_DATE><d:BC_2YEAR>3</d:BC_2YEAR><d:BC_10YEAR>4.05</d:BC_10YEAR></entry>' +
    '</feed>';
  S.markets = Market.apply(S.markets, parYields(xml, '202501'), 'US Treasury');
  marketDemo = false;
  openView('markets');
  $('#marketSpace [data-view="call"]').click();
  $('#newRecap').click();
  if (!$('#deskNotes').value.includes('steepened by 5.0 bp') || !S.markets.sheet.includes('Jan 3, 2025'))
    throw Error('Missing dated curve movement');

  openView('creator');
  createDraft('reel');
  const p = S.posts[0];
  $('#postCaption').value = 'Synthetic caption';
  $('#postCaption').oninput();
  applyCuts(p, {
    ...p.reel,
    clips: [{ id: uid(), name: 'sample.mp4', size: 1024, ms: 5000, start: 0, end: 3000, pos: 50 }],
  });
  $('#cutText').value = 'Use the middle';
  $('#reelFrame').value = 'fit';
  $('#reelFrame').onchange();
  if ($('#cutText').value !== 'Use the middle' || document.activeElement !== $('#reelFrame'))
    throw Error('Editing the frame lost a draft or keyboard focus');
  if (!$('#relinkClips') || !$('#saveReel').disabled) throw Error('Export allowed with no original');
  openView('markets');
  if ($('#deskNotes').value !== S.markets.sheet) throw Error('Switching apps lost the call sheet');
  openView('creator');
  if ($('#postCaption').value !== 'Synthetic caption') throw Error('Switching apps lost the caption');
}

function checkMaskedEdit() {
  const block = (color, width) => {
    const c = make('canvas', { width: 2, height: 1 });
    const brush = c.getContext('2d');
    brush.fillStyle = color;
    brush.fillRect(0, 0, width, 1);
    return c;
  };
  // The provider changed both pixels. Only the selected one may reach the result.
  const result = selectedResult(block('#ff0000', 2), block('#0000ff', 2), block('#ffffff', 1));
  const row = result.getContext('2d').getImageData(0, 0, 2, 1).data;
  if (Array.from(row).join() !== '0,0,255,255,255,0,0,255') throw Error('Selection boundary failed');
}

// Distinguish a timeout, unsuccessful exit and missing echo. Only synthetic
// status values go to the workflow summary, never actual terminal contents.
async function checkTerminals(project, expected) {
  const kinds = Object.keys(expected);
  for (let i = 0; i < 100 && kinds.some((k) => running(project, k)); i++) {
    await new Promise((r) => setTimeout(r, 80));
  }
  for (const k of kinds) {
    const s = session(project, k);
    const label = 'PTY ' + k + ' ';
    if (!s) throw Error(label + 'missing session');
    const output = screenText(s);
    const received = ' · received ' + (s.last ? 'yes' : 'no') + ' · characters ' + output.length;
    if (s.live) throw Error(label + 'timed out' + received);
    if (s.exit !== 0) throw Error(label + 'exit ' + s.exit + received);
    const missing = expected[k].find((marker) => !output.includes(marker));
    if (missing) throw Error(label + 'missing ' + missing + received);
  }
}

// Exercise the two read-only roles, then restart with each CLI as editor.
// checkDesktop verifies /bin/echo overrides before any session can launch.
async function checkPairRestarts(project) {
  const seen = new Set();
  for (const [turn, editor] of [null, 'claude', 'codex'].entries()) {
    const tag = (k) => 'PULSE_' + turn + '_' + k;
    await Promise.all(agents.map((k) => spawnTerminal(project, k, k === editor, tag(k))));
    await checkTerminals(project, {
      claude: ['--permission-mode ' + (editor === 'claude' ? 'default' : 'plan'), tag('claude')],
      codex: [
        '--sandbox ' + (editor === 'codex' ? 'workspace-write' : 'read-only'),
        '--ask-for-approval on-request',
        tag('codex'),
      ],
    });
    for (const k of agents) {
      const s = session(project, k);
      if (!s.id || seen.has(s.id) || s.writer !== (k === editor))
        throw Error('PTY ' + k + ' wrong identity or role on launch ' + turn);
      seen.add(s.id);
      const markers = screenText(s).match(/PULSE_\d+_(?:claude|codex)/g) || [];
      if (markers.length !== 1 || markers[0] !== tag(k))
        throw Error('PTY ' + k + ' mixed output on launch ' + turn);
    }
  }
}

// The floor is a secondary window. It reflects real sessions and closes back
// to the agents as they were. Jarvis drafts an instruction without sending it.
async function checkFloor(project) {
  zoom('codex');
  const before = project.visible.filter((k) => k !== 'floor').join();
  reveal('floor');
  const pane = getPane(project, 'floor');
  if (!pane || pane.hidden || front(project) !== 'floor') throw Error('Floor did not open');
  syncFloor(pane, true);
  for (const k of agents) {
    const desk = $('.desk[data-key="' + project.id + ':' + k + '"]', pane);
    if (!desk?.classList.contains('ended') || !desk.getAttribute('aria-label').includes('exit 0'))
      throw Error('Floor desk for ' + k + ' missing its ended state');
  }
  floorSelect(project.id + ':codex');
  if (!$('.inspector .inspTail', pane)?.textContent.includes('PULSE_2_codex'))
    throw Error('Floor inspector missing output');
  await askJarvis('Tell Codex in ' + project.name + ' to run the tests');
  if (front(project) !== 'floor' || $('.inspector textarea', pane)?.value !== 'run the tests')
    throw Error('Floor draft from Jarvis missing');
  floorSelect('');
  closePane(project, 'floor');
  if (project.visible.join() !== before || project.zoom !== 'codex')
    throw Error('Closing the floor changed the agent windows');
  // A window opened in between is a newer layout choice. It stays in front.
  reveal('floor');
  reveal('notes');
  closePane(project, 'floor');
  if (project.zoom || front(project) !== 'notes') throw Error('Closing the floor restored an outdated zoom');
  closePane(project, 'notes');
}

async function checkDesktop() {
  try {
    if (!mac || storageLocked || !window.Terminal || !window.FitAddon) return 'Boot / vendor scripts';
    // The throwaway desktop is a new install, so the welcome sheet is open. A person answers it before
    // using the windows behind it; close it the same way (Escape) so the checks start from the desktop.
    if ($('#sheet').open) hideSheet();
    const p = proj();
    const testID = 'xabcdefabcdefabcdefabcdef';
    const fixture = newProject('Fixture');
    fixture.id = testID;
    // A new install starts with one workspace, an existing desktop with its own; compare to that.
    const workspaces = S.projects.length + 1;
    S.projects.push(fixture);
    switchWorkspace(testID);
    if (!folders[testID] || [...agents, 'coderabbit'].some((k) => binaries[k] !== '/bin/echo'))
      return 'Missing test overrides';
    await checkPairRestarts(fixture);
    await checkFloor(fixture);
    await askJarvis('open CodeRabbit');
    if (front(fixture) !== 'coderabbit' || session(fixture, 'coderabbit')) return 'Unexpected review launch';
    await spawnTerminal(fixture, 'coderabbit', false, '');
    await checkTerminals(fixture, { coderabbit: ['review --uncommitted'] });
    switchWorkspace(p.id);
    await window.jarvEvent({ kind: 'summon' });
    if (!$('#asktext') || document.activeElement !== $('#asktext') || commandCapture) return 'Summon failed';
    await askJarvis('daily brief');
    if (!/Good (?:morning|afternoon|evening)[,.].*(?:Nothing needs you|Start with|Check |Now: |Next up: |skipped)/s.test($('#answer')?.textContent || '')) return 'Daily brief failed';
    await askJarvis('Remind me in 20 minutes to stretch');
    if ($('#taskTitle')?.value !== 'stretch' || !$('#dueTime')?.value || S.plan.tasks.length)
      return 'Reviewing a reminder failed';
    await window.jarvEvent({ kind: 'summon' });
    if (!$('#sheet').open) return 'Summon dismissed a draft';
    await $('.sheetButtons .primary').onclick();
    if (S.plan.tasks[0]?.title !== 'stretch') return 'Reminder save failed';
    goArea('jarvis', 'planner');
    const next = $('#planPage [data-focus="next"]');
    next.focus();
    next.click();
    if (document.activeElement.dataset.focus !== 'next') return 'Lost week control focus';
    goArea('health');
    const date = dayKey();
    mergeTotals(S.health, { [date]: { sleep: 4 } }, 'Manual');
    importTotals({ schema: 'jarv.health.v1', days: [{ date, sleep: 6.5 }] }, 'Apple Health');
    await $('.sheetButtons .primary').onclick();
    if (!$('#sheet').open || S.health[date].sleep.value !== 4) return 'Unexpected health overwrite';
    $('#replaceHealth').checked = true;
    await $('.sheetButtons .primary').onclick();
    if (S.health[date].sleep.value !== 6.5) return 'Replace retry failed';
    await askJarvis('How did I sleep?');
    if (!$('#answer').textContent.includes('6h 30m')) return 'Sleep query failed';
    checkFocusedApps();
    checkMaskedEdit();
    goArea('health');
    if (!(await flushState())) return 'Could not drain pending saves';
    // Call the async writer directly. Its first native save starts before it
    // yields. Change the state in the same turn, before the bridge can reply.
    S.name = 'First snapshot';
    const writing = persistLatest();
    S.name = 'Edited during save';
    if (!(await writing)) return 'Could not save concurrent edit';
    // Read the actual file before jarvFlush gets a chance to write anything.
    if (JSON.parse((await api('boot')).data).name !== 'Edited during save') return 'Concurrent edit was lost';
    S.name = 'Final edit';
    if (!(await window.jarvFlush())) return 'Final save failed';
    const saved = readState(JSON.parse((await api('boot')).data));
    if (saved.name !== S.name || saved.projects.length !== workspaces || !$('#healthSpace').querySelector('svg'))
      return 'Round trip failed';
    if (
      saved.posts[0]?.ig.caption !== 'Synthetic caption' ||
      saved.posts[0]?.reel.mode !== 'fit' ||
      saved.markets.sheet !== S.markets.sheet
    )
      return 'App drafts failed to persist';
    return 'OK';
  } catch (e) {
    return 'Smoke: ' + String(e?.message || e);
  }
}
