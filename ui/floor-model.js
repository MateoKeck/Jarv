'use strict';
// The agent floor reads only output timing, the initial role and the exit code.
// It never guesses what a terminal is asking for, so every label describes output.
function makeFloor() {
  const order = ['claude', 'codex', 'coderabbit', 'shell', 'aux'];
  const always = ['claude', 'codex'];
  // Matches the "Output now" window in All sessions.
  const quietAfter = 2700;
  const spacing = 204;
  const rowDepth = 350;
  const margin = 40;
  const aisle = 64;
  const front = 70;
  const back = 150;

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
        // A session you stopped ended as asked, whatever code the signal left.
        state: code !== null && code !== 0 && !s.stopAsked ? 'failed' : 'ended',
        label: code === null ? 'Ended' : 'Ended · exit ' + code,
        short: code === null ? 'Ended' : 'Exit ' + code,
      };
    }
    const quiet = Math.max(0, now - s.last);
    // The dot keeps its output timing. The words say that Return is still yours to press.
    if (s.pasted)
      return {
        state: !s.last ? 'starting' : quiet < quietAfter ? 'working' : 'quiet',
        label: 'Pasted · Return not pressed',
        short: 'Pasted · press Return',
      };
    if (!s.last) return { state: 'starting', label: 'Starting', short: 'Starting' };
    if (quiet < quietAfter) return { state: 'working', label: 'Working · output now', short: 'Working' };
    const time = since(quiet);
    return { state: 'quiet', label: 'Quiet · ' + time, short: 'Quiet · ' + time };
  }

  function mode(k, s) {
    if (!s) return '';
    if (k === 'shell' || k === 'aux') return 'Shell';
    return s.writer ? 'Editor' : 'Review';
  }

  // Attention: an agent needs a look when something new happened that nobody saw.
  // A turn is a timestamp, so each turn raises at most one flag.
  const settleAfter = 12000, silentAfter = 60000, longRun = 8000, unsentAfter = 30000;
  const rank = { failed: 0, unsent: 1, quiet: 2, silent: 3, done: 4 };

  // Terminal input that ends a turn. Pasted text and Option-Return are newlines.
  function submits(data) {
    return String(data)
      .replace(/\x1b\[200~[\s\S]*?\x1b\[201~/g, '')
      .replace(/\x1b\r/g, '')
      .includes('\r');
  }
  // One key that chooses in an approval menu: a number, a Codex letter, or Shift-Tab in Claude Code.
  function picks(data) {
    return /^(?:[1-9yapd]|\x1b\[Z)$/i.test(data);
  }
  // Focus, mouse, color, mode and device reports that xterm answers on its own.
  function typed(data) {
    return String(data).replace(/\x1b(?:\[(?:[IO]|<[\d;]+[mM]|[?>]?[\d;]*(?:[cnR]|\$y))|[\]P][\s\S]*?(?:\x07|\x1b\\))/g, '') !== '';
  }

  // What happened to one session, and which turn it belongs to. Timing and exit codes only.
  function event(s, now, noted = 0) {
    const agent = s.k === 'claude' || s.k === 'codex';
    if (!s.live) {
      if (s.stopAsked || (s.touched && s.stopped - s.touched < 3000)) return null;
      if (s.exit) return { reason: 'failed', turn: s.stopped, code: s.exit };
      return s.k === 'coderabbit' ? { reason: 'done', turn: s.stopped, code: 0 } : null;
    }
    if (s.k === 'coderabbit') return null;
    // Text pasted by Jarv that nobody has sent, edited or looked at since.
    if (s.pasted && now - s.pasted >= unsentAfter && s.pasted > noted) return { reason: 'unsent', turn: s.pasted };
    const asked = s.asked || 0;
    if (!s.last) {
      const from = Math.max(s.started, asked);
      return agent && now - from >= silentAfter ? { reason: 'silent', turn: from - 0.5 } : null;
    }
    if (agent && asked >= s.last) return now - asked >= silentAfter ? { reason: 'silent', turn: asked - 0.5 } : null;
    if (now - s.last < settleAfter) return null;
    const from = Math.max(s.burst || s.last, s.touched || 0, s.resized || 0);
    const turn = Math.max(agent ? asked : 0, s.last - from >= longRun ? s.burst : 0);
    return turn ? { reason: 'quiet', turn } : null;
  }

  // prev and the result are plain data: { [key]: { id, turn, flag } }.
  function attend(prev, rows, { now = Date.now(), viewing = '', dwelled = false } = {}) {
    const next = {}, raised = [], cleared = [];
    for (const s of rows) {
      const old = prev[s.key]?.id === s.id ? prev[s.key] : { id: s.id, turn: 0, flag: null };
      let { turn, flag, noted = 0 } = old;
      const from = Math.max(s.burst || 0, s.touched || 0, s.resized || 0);
      if (flag && ((s.touched || 0) > flag.at || (s.asked || 0) > flag.at ||
          (s.live && s.burst > flag.at && s.last - from >= longRun) ||
          (flag.reason === 'silent' && s.last > flag.at) ||
          (!s.live && ['quiet', 'silent', 'unsent'].includes(flag.reason)) ||
          (viewing === s.key && dwelled))) flag = null;
      // Watching it fall quiet counts as seen, so leaving early raises nothing later.
      const e = event(s, viewing === s.key ? now + settleAfter - quietAfter : now, noted);
      if (e && (e.reason === 'unsent' || e.turn > turn)) {
        if (e.reason === 'unsent') noted = e.turn;
        else turn = e.turn;
        // Output from before the paste must not hide that the paste still waits for Return.
        const older = flag?.reason === 'unsent' && e.reason === 'quiet' && e.turn <= flag.turn;
        if (viewing !== s.key && !older) {
          flag = { ...e, key: s.key, at: now, since: e.reason === 'unsent' ? s.pasted : Math.max(s.last || 0, s.asked || 0, s.started || 0) };
          raised.push(flag);
        }
      }
      if (prev[s.key]?.flag && !flag) cleared.push(s.key);
      next[s.key] = { id: s.id, turn, flag, noted };
    }
    for (const key of Object.keys(prev)) if (!next[key] && prev[key].flag) cleared.push(key);
    return { next, raised, cleared };
  }
  function waiting(watch) {
    return Object.values(watch).map((w) => w.flag).filter(Boolean)
      .sort((a, b) => rank[a.reason] - rank[b.reason] || a.at - b.at || a.key.localeCompare(b.key));
  }
  function nextWaiting(watch, current = '') {
    const list = waiting(watch);
    return list.length ? list[(list.findIndex((f) => f.key === current) + 1) % list.length].key : '';
  }
  function neighbor(layout, key, dir) {
    const desks = layout.rows.flatMap((r) => r.desks);
    const d = desks.find((v) => v.key === key);
    if (!d) return desks[0]?.key || '';
    const near = (list) => list.sort((a, b) =>
      Math.abs(a.y - d.y) - Math.abs(b.y - d.y) || Math.abs(a.x - d.x) - Math.abs(b.x - d.x) || a.x - b.x)[0]?.key || key;
    if (dir === 'ArrowLeft') return near(desks.filter((v) => v.y === d.y && v.x < d.x));
    if (dir === 'ArrowRight') return near(desks.filter((v) => v.y === d.y && v.x > d.x));
    // Up walks away from the boss's desk, toward smaller y.
    if (dir === 'ArrowUp') return near(desks.filter((v) => v.y < d.y));
    if (dir === 'ArrowDown') return near(desks.filter((v) => v.y > d.y));
    return key;
  }
  // Where one new flag should show. Native only helps when the person is elsewhere.
  function channel({ onScreen, active, idle, notices, native }) {
    if (active && !idle) return onScreen ? 'badge' : notices ? 'notice' : 'badge';
    return native ? 'native' : notices ? 'notice' : 'badge';
  }
  // After a paste, Return may be offered only if nothing could have changed meanwhile.
  // The terminal must also have shown the text. An agent that is asking for approval may ignore
  // a paste, and then Return would answer its question instead.
  function armed({ key, current, pastedAt, released, working, live, last, shown }) {
    return key === current && live && released && !working && !!shown && last >= pastedAt && last <= pastedAt + 1500;
  }
  // "Start last time's agents" starts only in the current workspace, like every other launch.
  // Other workspaces are only listed, to switch to. ok says whether an agent can start there now.
  function resume(projects, current, ok) {
    const rows = (p) => (p.ran || []).filter((k) => ok(p, k)).map((k) => ({ p, k }));
    return {
      here: projects.filter((p) => p.id === current).flatMap(rows),
      elsewhere: projects.filter((p) => p.id !== current).map((p) => ({ p, ks: rows(p).map((r) => r.k) })).filter((r) => r.ks.length),
    };
  }
  // A second Press Return this soon after the last is the same press, such as a double click.
  function again(last, now) {
    return now - (last || 0) < 700;
  }
  // Claude Code and Codex fold long text into a line such as [Pasted text #1 +12 lines].
  // Only a copy that wasn't there before the paste counts.
  function echoed(text, screen, before = '') {
    if (asking(text, screen)) return false;
    const plain = (v) => String(v).replace(/[\s│|]/g, '').toLowerCase(),
      count = (v, part) => plain(v).split(part).length - 1,
      more = (part) => count(screen, part) > count(before, part),
      own = plain(text);
    if (!own) return false;
    // A word as short as "yes" can turn up anywhere. It counts only at the end of a line.
    const ends = (v) => String(v).split('\n').filter((line) => plain(line).endsWith(own)).length;
    if (own.length < 6) return ends(screen) > ends(before);
    // A tall paste can scroll its own start out of the input box, so its end counts too.
    return (
      more(own.slice(0, 24)) || more(own.slice(-24)) || more('[pastedtext') || more('[pastedcontent') ||
      (/\.(?:png|jpe?g|gif|webp)\b/i.test(text) && more('[image#'))
    );
  }
  // A menu that Return would answer: the last marked line is a choice, and the words such menus
  // come with are near it. An earlier prompt further up, or a list you pasted yourself, is not one.
  function asking(text, screen) {
    const bare = (v) => String(v).replace(/[\s│|]/g, '').toLowerCase(),
      own = bare(text),
      all = String(screen).split('\n'),
      lines = all.slice(all.flatMap((v, i) => (v.trim() ? [i] : [])).at(-26) || 0),
      at = lines.findLastIndex((v) => /^[\s│|]*[❯›>]/.test(v));
    if (at < 0) return false;
    const choice = lines[at].replace(/^[\s│|]*[❯›>]\s*/, ''),
      below = lines.slice(at + 1),
      keys = /enter (?:to )?(?:confirm|select|continue|submit)/i;
    if (!/^\d+[.)]/.test(choice)) return !!bare(choice) && below.some((v) => keys.test(v) && !own.includes(bare(v)));
    // "1. Yes" can be both your text and the menu's. Then the menu's other choices, above or below,
    // or the keys it names under them tell them apart.
    // A list further up, past a blank line or a box edge, is the agent's own text.
    const edge = lines.slice(0, at).findLastIndex((v) => !/[^\s│|─━╭╮╰╯]/.test(v)),
      others = /^1[.)]/.test(choice) ? below : [...lines.slice(edge + 1, at), ...below],
      menu = others.some((v) => /^[\s│|]*\d+[.)]/.test(v) && !own.includes(bare(v))) ||
        below.some((v) => (/esc to cancel/i.test(v) || keys.test(v)) && !own.includes(bare(v)));
    if (own.startsWith(bare(choice).slice(0, 24)) && !menu) return false;
    return /do you (?:want|trust)|would you like|esc to cancel/i.test(lines.join('\n')) || keys.test(lines.join('\n'));
  }
  // Gather flags for 3 seconds, then at most one native alert per agent each minute.
  function batch(pending, sent, now) {
    if (!pending.length || now - Math.min(...pending.map((f) => f.at)) < 3000) return { send: [], hold: pending };
    const ready = (f) => now - (sent[f.key] || 0) >= 60000;
    return { send: pending.filter(ready), hold: pending.filter((f) => !ready(f)) };
  }
  function why(flag, now = Date.now(), brief = false) {
    const time = since(Math.max(0, now - (flag.since || flag.at)));
    if (flag.reason === 'failed') return (brief ? 'Exit ' : 'Ended · exit ') + flag.code;
    if (flag.reason === 'done') return brief ? 'Review ended' : 'Review ended · exit 0';
    if (flag.reason === 'unsent') return brief ? 'Not sent' : 'Pasted ' + time + ' ago · Return not pressed';
    if (brief) return (flag.reason === 'silent' ? 'Silent · ' : 'Stopped · ') + time;
    return (flag.reason === 'silent' ? 'No output · ' : 'Output stopped · ') + time + ' ago';
  }

  // Answers questions about agents. rows are plain session facts plus names.
  // "spoken" leaves out anything that came from a terminal or a prompt.
  function report(rows, watch, { scope = 'all', agent = '', pid = '', current = '', now = Date.now() } = {}) {
    const flag = (s) => watch[s.key]?.flag;
    const head = (s) => s.label + ' in ' + s.place;
    const state = (s) => (flag(s) ? why(flag(s), now) : deskState(s, now).label);
    const line = (s) => head(s) + ' · ' + state(s);
    const reply = (lines, key = '', spoken = lines) => ({ text: lines.join('\n'), spoken: spoken.map((v) => v.replace(/\.$/, '')).join('. '), key });
    const count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
    if (scope === 'needs') {
      const due = waiting(watch).map((f) => rows.find((s) => s.key === f.key)).filter(Boolean);
      if (due.length)
        return reply([count(due.length, 'agent') + ' to check.', ...due.map(line)], due[0].key);
      const live = rows.filter((s) => s.live).length;
      return reply([live ? 'Nobody needs you. ' + count(live, 'session') + ' running.' : 'Nobody needs you. No agents are running.']);
    }
    if (scope === 'one') {
      let list = rows.filter((s) => s.k === agent && (!pid || s.pid === pid));
      if (!pid && list.length > 1) {
        const here = list.filter((s) => s.pid === current && s.live);
        const live = list.filter((s) => s.live);
        list = here.length ? here : live.length ? live : list;
      }
      if (!list.length) return null;
      if (list.length > 1) return reply(list.map(line), list[0].key);
      const s = list[0],
        lines = [line(s)],
        ran = s.started ? since((s.live ? now : s.stopped || now) - s.started) : '';
      if (ran) lines.push((mode(s.k, s) || 'Session') + ' at launch · ' + (s.live ? 'running ' : 'ran ') + ran);
      const spoken = [...lines];
      if (s.prompt) lines.push('Started with: ' + s.prompt.split('\n')[0].slice(0, 90));
      if (s.line) lines.push('Last line on screen: ' + s.line);
      return reply(lines, s.key, spoken);
    }
    const live = rows.filter((s) => s.live);
    if (!live.length) return reply(['No agents are running.']);
    const order = [...live].sort((a, b) => !!flag(b) - !!flag(a) || (b.last || 0) - (a.last || 0));
    return reply([count(live.length, 'session') + ' running.', ...order.map(line)], order[0].key);
  }

  // lookup(projectId, kind) returns a session summary or undefined.
  // Each workspace is a pod of desks. Pods fill the floor in lines of up to three,
  // and the first workspace sits nearest the boss's desk.
  function plan(projects, lookup, { filter = 'all', current = '', now = Date.now(), watch = {}, short = false } = {}) {
    // A short window has width to spare, so desks spread out and labels fit.
    const gap = short ? 310 : spacing;
    const pods = [];
    for (const p of projects) {
      const present = order.filter((k) => always.includes(k) || lookup(p.id, k));
      const busy = present.some((k) => lookup(p.id, k));
      if (filter === 'active' && p.id !== current && !busy) continue;
      pods.push({ id: p.id, name: p.name, hue: p.hue, kinds: present });
    }
    const n = pods.length;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
    // Each group takes only the width of its own desks. Lines are centered.
    const size = (r) => Math.max(2, r.kinds.length) * gap;
    const across = (line) =>
      pods.slice(line * cols, (line + 1) * cols).reduce((sum, r) => sum + size(r) + aisle, -aisle);
    const lines = Math.max(1, Math.ceil(n / cols));
    const width = Math.max(size({ kinds: always }), ...Array.from({ length: lines }, (_, i) => across(i))) + margin * 2;
    const depth = front + back + (lines - 1) * rowDepth;
    return {
      width,
      depth,
      rows: pods.map((r, i) => {
        const line = Math.floor(i / cols);
        const before = pods.slice(line * cols, i).reduce((sum, v) => sum + size(v) + aisle, 0);
        const center = (width - across(line)) / 2 + before + size(r) / 2;
        const y = depth - front - line * rowDepth;
        const desks = r.kinds.map((k, j) => {
          const s = lookup(r.id, k),
            flag = watch[r.id + ':' + k]?.flag || null,
            state = deskState(s, now);
          return {
            key: r.id + ':' + k,
            pid: r.id,
            k,
            x: Math.round(center + (j - (r.kinds.length - 1) / 2) * gap),
            y,
            mode: mode(k, s),
            // An ended session keeps the time it ran.
            runtime: s?.started ? since((s.live ? now : s.stopped || now) - s.started) : '',
            ...state,
            attn: flag,
            ...(flag ? { label: why(flag, now), short: why(flag, now, true) } : {}),
          };
        });
        return { id: r.id, name: r.name, hue: r.hue, y, desks };
      }),
    };
  }

  // Desks to check are counted by the button beside these, so each desk counts once.
  function tally(layout) {
    const counts = { working: 0, starting: 0, quiet: 0, idle: 0, ended: 0, failed: 0 };
    for (const row of layout.rows) for (const d of row.desks) if (!d.attn) counts[d.state]++;
    return counts;
  }

  // Bring the chosen desk to the front row and center it. Units are floor pixels.
  function focus(layout, key) {
    const d = layout.rows.flatMap((r) => r.desks).find((v) => v.key === key);
    if (!d) return { x: 0, y: 0 };
    return { x: Math.round(layout.width / 2 - d.x), y: Math.max(0, layout.depth - front - d.y) };
  }

  // What a screen shows, without its blinking status dots. Claude Code's thinking mark turns through
  // · ✢ ✳ ✶ ✻ ✽ and sometimes is the only thing that moves while it works, so those count.
  function words(screen) {
    return String(screen).replace(/[\s●•⏺○◦◯]/g, '');
  }
  // Claude Code and Codex keep a prompt box and hints under what they said. This leaves them out.
  // With a menu open, it ends at the question.
  function said(screen) {
    const lines = String(screen).split('\n'),
      edge = /^[\s─━╌═]*$/,
      mark = /^[\s│|]*[❯›>](?:\s|$)/,
      extra = /^\s*(?:[✻✽✶✢✳∗·]\s+\S+ for \d.*|Worked for .*|ctrl\+\w to .*|[◐◓◑◒○●]\s\w+ · \/effort)$/i;
    let end = lines.findLastIndex((v) => mark.test(v));
    if (end < 0) return screen;
    if (asking('', screen)) {
      // A numbered menu starts at choice 1, wherever the marker is.
      const first = lines.slice(0, end + 1).findLastIndex((v) => /^[\s│|]*(?:[❯›>]\s*)?1[.)]\s/.test(v));
      if (first >= 0 && end - first < 16) end = first;
    }
    const kept = lines.slice(0, end).filter((v) => !edge.test(v) && !extra.test(v));
    return kept.length ? kept.join('\n') : screen;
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

  // A window bigger than 1440 x 900 raises the close-up limits with its shorter side.
  // At 1440 x 900 and smaller (in either direction) the factor is 1.
  const bigWindow = (w, h) => Math.max(1, Math.min(w / 1440, h / 900) || 1);
  // On a laptop-sized window a floor of two rows or fewer that is already readable stays whole.
  const wholeFloor = (fit, rows, big = 1) => big === 1 && fit >= 0.72 && rows <= 2;
  // How close a picked desk comes: 1.3 times the fit, between 0.8 and 1.4, both grown with the window.
  function closeUp(fit, rows, big = 1) {
    if (wholeFloor(fit, rows, big)) return fit;
    return Math.max(fit, Math.min(Math.max(fit * 1.3, 0.8 * big), 1.4 * big));
  }

  return {
    bigWindow, wholeFloor, closeUp,
    submits, typed, attend, waiting, nextWaiting, neighbor, why, report, channel, batch, armed, again, resume, echoed,
    order, deskState, mode, plan, tally, focus, lastLine, words, said, asking, picks, simulated, since };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeFloor;
