'use strict';
// The agent floor reads only output timing, the initial role and the exit code.
// It never guesses what a terminal is asking for, so every label describes output.
function makeFloor() {
  const order = ['claude', 'codex', 'coderabbit', 'shell', 'aux'];
  const always = ['claude', 'codex'];
  // Matches the "Output now" window in All sessions.
  const quietAfter = 2700;
  const checkAfter = 60000;
  const spacing = 200;
  const rowDepth = 316;
  const margin = 90;
  const aisle = 150;
  const front = 140;
  const back = 50;
  // Pods of four or five desks push their desks together into a bench, so a busy floor
  // stays wide enough to read. The 172px desktops touch at the tightest spacing.
  const pitch = (n) => (n >= 5 ? 176 : n === 4 ? 188 : spacing);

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
      // The tag's amber "check" style carries the nudge; the words stay plain.
      short: 'Quiet · ' + time,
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
  // cols sets how many pods share a line (a phone's portrait floor stacks them, one per line);
  // left out, it follows the number of pods.
  function plan(projects, lookup, { filter = 'all', current = '', now = Date.now(), cols: want = 0 } = {}) {
    const pods = [];
    for (const p of projects) {
      const present = order.filter((k) => always.includes(k) || lookup(p.id, k));
      const busy = present.some((k) => lookup(p.id, k));
      if (filter === 'active' && p.id !== current && !busy) continue;
      pods.push({ id: p.id, name: p.name, hue: p.hue, kinds: present });
    }
    const n = pods.length;
    const cols = want >= 1 ? Math.min(want, Math.max(1, n)) : n <= 1 ? 1 : n <= 4 ? 2 : 3;
    const podWidth =
      Math.max(2 * spacing, ...pods.map((r) => r.kinds.length * pitch(r.kinds.length))) + aisle;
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
        const gap = pitch(r.kinds.length);
        const desks = r.kinds.map((k, j) => {
          const s = lookup(r.id, k);
          return {
            key: r.id + ':' + k,
            pid: r.id,
            k,
            x: Math.round(center + (j - (r.kinds.length - 1) / 2) * gap),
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

  // Attention: which desks have something Mateo has not looked at yet. Still
  // output facts only: when output stopped, when he last looked (seen), when the
  // current burst began (burst) and a paste with no Return after it (pasted).
  const settleAfter = 5000;
  const minBurst = 8000;
  const pasteNag = 30000;
  const needRank = { failed: 0, pasted: 1, unread: 2, ended: 3 };
  function attention(s, now = Date.now()) {
    if (!s) return null;
    const seen = s.seen || 0;
    if (!s.live) {
      const at = s.stopped || 0;
      if (!at || at <= seen) return null;
      const failed = Number.isInteger(s.exit) && s.exit !== 0;
      return failed
        ? { need: 'failed', at, label: 'Exit ' + s.exit + ' · unread' }
        : { need: 'ended', at, label: 'Ended · unread' };
    }
    // A paste nags only after half a minute with nobody looking at that terminal.
    if (s.pasted && now - Math.max(s.pasted, seen) >= pasteNag)
      return {
        need: 'pasted',
        at: s.pasted,
        label: 'Pasted ' + since(now - s.pasted) + ' ago · Return not pressed',
      };
    if (!s.last || s.last <= seen) return null;
    const quiet = now - s.last;
    if (quiet < settleAfter) return null;
    // A blip (an echo or one status line) only counts once it has sat for a minute.
    if (s.last - (s.burst || s.last) < minBurst && quiet < checkAfter) return null;
    return { need: 'unread', at: s.last, label: 'New output · quiet ' + since(quiet) };
  }
  // entries: [[key, summary]]. Most urgent first; within a kind, waiting longest first.
  function queue(entries, now = Date.now()) {
    return entries
      .map(([key, s]) => ({ key, ...attention(s, now) }))
      .filter((v) => v.need)
      .sort((a, b) => needRank[a.need] - needRank[b.need] || a.at - b.at || (a.key < b.key ? -1 : 1));
  }
  // The fitted room stops growing at 1.1 in a view of about 1180 x 630, the floor window in a
  // 1440 x 900 Station. A bigger view raises the limit in step with its shorter side, so a sparse
  // floor on a big display is framed as it is on a laptop instead of sitting small in the middle.
  const roomRef = [1180, 630];
  const bigView = (w, h) => Math.max(1, Math.min(w / roomRef[0], h / roomRef[1]) || 1);
  const roomMax = (w, h) => 1.1 * bigView(w, h);
  // A picked desk's close-up: its pod (at most three desks wide, pod px) fills 82% of the view's
  // width, never closer than 2.6x the fit and 1.2 (scaled with the view like roomMax), though
  // always at least 1.6x the fit when the pod allows it.
  function closeUp(fit, pod, w, h) {
    const most = Math.max(fit * 1.6, Math.min(fit * 2.6, 1.2 * bigView(w, h)));
    return Math.min((w * 0.82) / pod, most);
  }
  // Arrow keys on the floor. "up" walks toward the back wall (smaller y).
  function neighbor(layout, key, dir) {
    const desks = layout.rows.flatMap((r) => r.desks);
    const d = desks.find((v) => v.key === key);
    if (!d) return desks[0]?.key || '';
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir] || [0, 0];
    let best = null,
      score = Infinity;
    for (const v of desks) {
      const along = (v.x - d.x) * dx + (v.y - d.y) * dy;
      if (v === d || along <= 0) continue;
      const s = along + Math.abs(dx ? v.y - d.y : v.x - d.x) * 3;
      if (s < score) [best, score] = [v, s];
    }
    return best ? best.key : key;
  }
  // Keys the person typed, as xterm reports them. Replies the terminal sends to the CLI
  // (device attributes, cursor and focus reports, OSC colors) and bracketed pastes are not.
  const userInput = (text) =>
    !!text &&
    !text.includes('\x1b[200~') &&
    // F1-F4 send ESC O P-S, or ESC [ 1 ; n P/Q/S with a modifier. ESC [ 1 ; n R is left out
    // because a cursor position report looks the same.
    (text[0] !== '\x1b' || /^\x1b(?:$|[^[\]O]|[[O][A-DHFZ]$|O[P-S]$|\[\d+(?:;\d+)?[~A-DHFPQS]$)/.test(text));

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

  // ---- The queue across Jarv: sidebar counts, the Jarvis tile, the brief and catch-up.
  // Output timing and exit codes only. Callers add agent and workspace names, never text
  // from a terminal.
  // Every session, the attention queue first in queue order, then working, starting, quiet
  // and ended sessions in the order they started, so a live list doesn't reshuffle.
  function roster(entries, now = Date.now()) {
    const needs = new Map(queue(entries, now).map((v, i) => [v.key, [i, v]]));
    return entries
      .filter(([, s]) => s)
      .map(([key, s]) => {
        const d = deskState(s, now),
          [i, n] = needs.get(key) || [];
        const ran = s.burst && s.last ? s.last - s.burst : 0;
        return {
          key,
          state: d.state,
          // Quiet long enough to look at (the floor's amber "check").
          check: !n && !!d.check,
          need: n ? n.need : '',
          label: n ? n.label : d.label,
          short: n ? n.label.split(' · ')[0] : d.short,
          at: n ? n.at : (s.live ? s.last || s.started : s.stopped) || 0,
          started: s.started || 0,
          up: s.started ? (s.live ? now : s.stopped || now) - s.started : 0,
          // The latest stretch of output, when it was long enough to be real work.
          ran: ran >= minBurst ? ran : 0,
          // Needs first in queue order, then by start time, so working and quiet flips
          // never reorder the list.
          rank: n ? i : needs.size,
        };
      })
      .sort((a, b) => a.rank - b.rank || a.started - b.started || (a.key < b.key ? -1 : 1));
  }
  // How many desks need Mateo, in total and per workspace id.
  function needCounts(q) {
    const by = {};
    for (const v of q) {
      const pid = v.key.split(':')[0];
      by[pid] = (by[pid] || 0) + 1;
    }
    return { total: q.length, by };
  }
  // What joined the queue after t, the moment Mateo stepped away.
  const newSince = (q, t) => q.filter((v) => v.at > t);
  function headline(rows) {
    const need = rows.filter((r) => r.need).length,
      live = rows.filter((r) => r.state !== 'ended' && r.state !== 'failed').length;
    return (
      (need ? need + (need === 1 ? ' agent needs you' : ' agents need you') : 'Nothing needs you') +
      ' · ' +
      live +
      ' running'
    );
  }
  // One catch-up line. clock(ms) formats a time of day: after half an hour, "quiet since
  // 3:12 AM" reads better than "quiet 5h 12m".
  function statusLine(row, clock, now = Date.now()) {
    // Past 20 hours a clock time needs its day ("quiet since Fri 3:12 AM").
    const day = (t) =>
      now - t >= 72000000 ? new Date(t).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' : '';
    const stamp = (t) => day(t) + clock(t);
    const long = now - row.at >= 1800000,
      when = long ? ' at ' + stamp(row.at) : ' · ' + since(now - row.at) + ' ago';
    let text = row.label;
    if (row.need === 'unread' && long) text = 'New output · quiet since ' + stamp(row.at);
    else if (row.need === 'failed' || row.need === 'ended')
      text = row.label.replace(' · unread', '') + when + ' · unread';
    else if (!row.need && (row.state === 'ended' || row.state === 'failed'))
      text = row.label.replace(/^Ended/, 'Ended' + when);
    else if (!row.need && row.state === 'quiet' && long) text = 'Quiet since ' + stamp(row.at);
    else if (!row.need && row.state === 'working' && row.up) text = 'Working · running ' + since(row.up);
    return text + (row.ran >= 60000 && row.state !== 'working' ? ' · worked ' + since(row.ran) : '');
  }
  // The catch-up answer: each desk that needs Mateo on its own line, then the rest grouped by
  // state so four running agents take one line. name(key) gives "Codex in Jarv".
  function digest(rows, name, clock, now = Date.now(), max = 6) {
    const line = (r) => name(r.key) + ' · ' + statusLine(r, clock, now),
      needs = rows.filter((r) => r.need),
      lines = [headline(rows), ...needs.slice(0, max).map(line)];
    if (needs.length > max) lines.push('And ' + (needs.length - max) + ' more need you.');
    for (const [title, states] of [
      ['Working', ['working']],
      ['Starting', ['starting']],
      ['Quiet', ['quiet']],
      ['Ended', ['ended', 'failed']],
    ]) {
      const list = rows.filter((r) => !r.need && states.includes(r.state));
      if (list.length === 1) lines.push(line(list[0]));
      else if (list.length)
        lines.push(
          title +
            ' · ' +
            list
              .slice(0, 4)
              .map((r) => name(r.key))
              .join(', ') +
            (list.length > 4 ? ' and ' + (list.length - 4) + ' more' : '')
        );
    }
    return lines;
  }

  return {
    quietAfter,
    order,
    deskState,
    plan,
    tally,
    focus,
    lastLine,
    simulated,
    since,
    attention,
    queue,
    neighbor,
    roomMax,
    closeUp,
    userInput,
    roster,
    needCounts,
    newSince,
    headline,
    statusLine,
    digest,
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeFloor;
