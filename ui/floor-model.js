'use strict';
// The agent floor reads only output timing, the initial role and the exit code.
// It never guesses what a terminal is asking for, so every label describes output.
function makeFloor() {
  const order = ['claude', 'codex', 'coderabbit', 'shell', 'aux'];
  const always = ['claude', 'codex'];
  // Matches the "Output now" window in All sessions.
  const quietAfter = 2700;
  const checkAfter = 60000;
  const spacing = 210;
  const rowDepth = 300;
  const margin = 80;
  const aisle = 170;
  const front = 150;
  const back = 100;

  function since(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm';
    return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }

  function deskState(s, now = Date.now()) {
    if (!s) return { state: 'idle', label: 'Not running', short: 'Not running' };
    if (!s.live) {
      const code = Number.isInteger(s.exit) ? s.exit : null;
      return {
        state: code !== null && code !== 0 ? 'failed' : 'ended',
        label: code === null ? 'Ended' : 'Ended · exit ' + code,
        short: code === null ? 'Ended' : 'Exit ' + code,
      };
    }
    if (!s.last) return { state: 'starting', label: 'Starting', short: 'Starting' };
    const quiet = Math.max(0, now - s.last);
    if (quiet < quietAfter) return { state: 'working', label: 'Working · output now', short: 'Working' };
    const time = since(quiet);
    if (quiet < checkAfter) return { state: 'quiet', label: 'Quiet · ' + time, short: 'Quiet · ' + time };
    return {
      state: 'quiet',
      check: true,
      label: 'Quiet ' + time + ' · check terminal',
      short: 'Check · ' + time,
    };
  }

  function mode(k, s) {
    if (!s) return '';
    if (k === 'shell' || k === 'aux') return 'Shell';
    return s.writer ? 'Editor' : 'Review';
  }

  // lookup(projectId, kind) returns a session summary or undefined.
  // Each workspace is a pod of desks. Pods fill the floor in lines of up to three,
  // and the first workspace sits nearest the boss's desk.
  function plan(projects, lookup, { filter = 'all', current = '', now = Date.now() } = {}) {
    const pods = [];
    for (const p of projects) {
      const present = order.filter((k) => always.includes(k) || lookup(p.id, k));
      const busy = present.some((k) => lookup(p.id, k));
      if (filter === 'active' && p.id !== current && !busy) continue;
      pods.push({ id: p.id, name: p.name, hue: p.hue, kinds: present });
    }
    const n = pods.length;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
    const podWidth = Math.max(2, ...pods.map((r) => r.kinds.length)) * spacing + aisle;
    const width = cols * podWidth + margin * 2;
    const lines = Math.max(1, Math.ceil(n / cols));
    const depth = front + back + lines * rowDepth;
    return {
      width,
      depth,
      rows: pods.map((r, i) => {
        const line = Math.floor(i / cols),
          inLine = Math.min(cols, n - line * cols);
        const center = width / 2 + ((i % cols) - (inLine - 1) / 2) * podWidth;
        const y = depth - front - line * rowDepth;
        const desks = r.kinds.map((k, j) => {
          const s = lookup(r.id, k);
          return {
            key: r.id + ':' + k,
            pid: r.id,
            k,
            x: Math.round(center + (j - (r.kinds.length - 1) / 2) * spacing),
            y,
            mode: mode(k, s),
            // An ended session keeps the time it ran.
            runtime: s?.started ? since((s.live ? now : s.stopped || now) - s.started) : '',
            ...deskState(s, now),
          };
        });
        return { id: r.id, name: r.name, hue: r.hue, y, desks };
      }),
    };
  }

  function tally(layout) {
    const counts = { working: 0, starting: 0, quiet: 0, idle: 0, ended: 0, failed: 0 };
    for (const row of layout.rows) for (const d of row.desks) counts[d.state]++;
    return counts;
  }

  // Bring the chosen desk to the front row and center it. Units are floor pixels.
  function focus(layout, key) {
    const d = layout.rows.flatMap((r) => r.desks).find((v) => v.key === key);
    if (!d) return { x: 0, y: 0 };
    return { x: Math.round(layout.width / 2 - d.x), y: Math.max(0, layout.depth - front - d.y) };
  }

  // The newest line with words or numbers. Borders and spinners are skipped.
  function lastLine(text, max = 72) {
    const lines = String(text || '')
      .split('\n')
      .map((v) =>
        v
          .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
          .replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
          .trim()
      )
      .filter((v) => /[\p{L}\p{N}]/u.test(v));
    const line = (lines[lines.length - 1] || '').replace(/\s+/g, ' ');
    return line.length > max ? line.slice(0, max - 1) + '…' : line;
  }

  // Deterministic timing for the labeled browser simulation. No agent runs.
  function simulated(seed, k, now = Date.now()) {
    let h = 7;
    for (const c of seed + ':' + k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const period = 26000;
    const t = (now + (h % period)) % period;
    return {
      live: true,
      started: now - 300000 - (h % 2400000),
      last: t < 11000 ? now - 300 : now - (t - 11000),
      writer: false,
    };
  }

  return { order, deskState, plan, tally, focus, lastLine, simulated, since };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeFloor;
