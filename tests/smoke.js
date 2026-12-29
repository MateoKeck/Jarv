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
    goArea('jarvis', 'command');
    await askJarvis('daily brief');
    if (!$('#answer')?.textContent.includes('tasks')) return 'Daily brief failed';
    goArea('jarvis', 'planner');
    goArea('health');
    if (!(await flushState())) return 'Save failed';
    const saved = readState(JSON.parse((await api('boot')).data));
    if (saved.projects.length !== 5 || !$('#healthSpace').querySelector('svg')) return 'Round trip failed';
    return 'OK';
  } catch (e) {
    return 'Smoke: ' + String(e?.message || e);
  }
}
