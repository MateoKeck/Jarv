// Evaluated by WebKit against a fresh, throwaway desktop in --smoke only.
async function checkDesktop() {
  try {
    if (!mac || storageLocked || !window.Terminal || !window.FitAddon) return 'Boot / vendor scripts';
    const p = proj();
    const testID = 'xabcdefabcdefabcdefabcdef';
    const fixture = newProject('Fixture');
    fixture.id = testID;
    S.projects.push(fixture);
    switchWorkspace(testID);
    if (!folders[testID] || binaries.codex !== '/bin/echo') return 'Missing test overrides';
    await Promise.all(agents.map((k) => spawnTerminal(fixture, k, false, 'PULSE_' + k)));
    for (let i = 0; i < 100; i++) {
      if (!agents.some((k) => running(fixture, k))) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    for (const k of agents) {
      const s = session(fixture, k);
      const output = screenText(s);
      if (
        s.exit !== 0 ||
        !output.includes('PULSE_' + k) ||
        !output.includes(k === 'claude' ? 'plan' : 'read-only')
      ) {
        return 'PTY failed for ' + k;
      }
    }
    await askJarvis('open CodeRabbit');
    if (front(fixture) !== 'coderabbit' || session(fixture, 'coderabbit')) return 'Unexpected review launch';
    await spawnTerminal(fixture, 'coderabbit', false, '');
    for (let i = 0; i < 100 && running(fixture, 'coderabbit'); i++) {
      await new Promise((r) => setTimeout(r, 80));
    }
    const reviewer = session(fixture, 'coderabbit');
    if (reviewer.exit !== 0 || !screenText(reviewer).includes('review --uncommitted')) return 'Review mode';
    switchWorkspace(p.id);
    await window.jarvEvent({ kind: 'summon' });
    if (!$('#asktext') || document.activeElement !== $('#asktext') || commandCapture) return 'Summon failed';
    await askJarvis('daily brief');
    if (!$('#answer')?.textContent.includes('tasks')) return 'Daily brief failed';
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
    if (saved.name !== S.name || saved.projects.length !== 5 || !$('#healthSpace').querySelector('svg'))
      return 'Round trip failed';
    return 'OK';
  } catch (e) {
    return 'Smoke: ' + String(e?.message || e);
  }
}
