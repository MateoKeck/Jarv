'use strict';
// Times in the recipe are integer milliseconds relative to each video track.
// File references in a restored recipe never grant permission to open files.
function makeReels({ validId }) {
  const empty = () => ({ mode: 'fill', mute: false, clips: [] });
  const total = (r) => r.clips.reduce((ms, item) => ms + item.end - item.start, 0);
  const limit = 180000;
  function validate(r) {
    if (
      !r ||
      !['fill', 'fit'].includes(r.mode) ||
      typeof r.mute !== 'boolean' ||
      !Array.isArray(r.clips) ||
      r.clips.length > 16
    )
      throw Error('Use up to 16 recordings, in Fit or Fill mode.');
    const seen = new Set();
    const clips = r.clips.map((c) => {
      if (
        !validId(c?.id) ||
        seen.has(c.id) ||
        typeof c.name !== 'string' ||
        !c.name ||
        c.name.length > 512 ||
        /[/\\\x00-\x1f]/.test(c.name) ||
        !Number.isSafeInteger(c.size) ||
        c.size < 1
      )
        throw Error('Check the video filename and size.');
      const { id, name, size, ms, start, end, pos } = c;
      if (
        ![ms, start, end, pos].every(Number.isSafeInteger) ||
        start < 0 ||
        end - start < 100 ||
        end > ms ||
        ms > 86400000 ||
        pos < 0 ||
        pos > 100
      )
        throw Error('Keep at least 0.1 seconds of ' + name + ' and stay within its length.');
      seen.add(id);
      return { id, name, size, ms, start, end, pos };
    });
    const recipe = { mode: r.mode, mute: r.mute, clips };
    if (total(recipe) > limit) throw Error('Keep the finished reel to 180 seconds or less.');
    return recipe;
  }
  // Short clips retain their full length. Apportion the remainder evenly
  // across longer clips, with at most a millisecond of rounding difference.
  function sample(r, duration, from) {
    const order = r.clips.slice().sort((a, b) => a.ms - b.ms);
    if (!order.length || !Number.isSafeInteger(duration) || duration < order.length * 100 || duration > limit)
      throw Error('Choose a duration of at least 0.1 seconds per clip and up to 180 seconds total.');
    let remaining = duration;
    for (const [i, c] of order.entries()) {
      const length = Math.min(c.ms, Math.floor(remaining / (order.length - i)));
      remaining -= length;
      const slack = c.ms - length;
      c.start = from === 'start' ? 0 : from === 'end' ? slack : Math.floor(slack / 2);
      c.end = c.start + length;
    }
    return remaining;
  }
  function propose(r, prompt) {
    const next = validate(r),
      notes = [];
    if (!next.clips.length) throw Error('Add videos first.');
    const text = prompt.trim().toLowerCase().replace(/[–—]/g, '-');
    if (/\b(no|not|don['’]?t|without)\b/.test(text.replace(/\b(no|without) (sound|audio)\b/g, '')))
      throw Error('Use positive instructions like “keep audio” or “fit the frame”.');
    const trim = text.match(
      /^trim (?:clip )?(\d+) (?:from )?(\d+(?:\.\d+)?)(?:\s*s(?:econds?)?)?\s*(?:to|-)\s*(\d+(?:\.\d+)?)(?:\s*s(?:econds?)?)?\.?$/
    );
    if (trim) {
      const cut = next.clips[Number(trim[1]) - 1];
      if (!cut) throw Error('Choose a clip number from the timeline.');
      cut.start = Math.round(Number(trim[2]) * 1000);
      cut.end = Math.round(Number(trim[3]) * 1000);
      notes.push('Change only the cut for clip ' + trim[1] + '.');
    } else {
      if (/\btrim\b.*\bclip\s+\d+/.test(text)) throw Error('Try “trim clip 2 from 1 to 4”.');
      const dur = [...text.matchAll(/(-?\d+(?:\.\d+)?)\s*[- ]?\s*(?:seconds?|secs?|s)\b/g)];
      if (dur.length > 1 || /\b(?:minutes?|mins?)\b/.test(text))
        throw Error('Use one total duration in seconds.');
      if (/\breverse (the )?order\b/.test(text)) {
        next.clips.reverse();
        notes.push('Reverse clip order.');
      }
      const sound = /\b(unmute|keep (the )?(audio|sound)|original audio|sound on)\b/.test(text);
      const quiet = /\b(mute|muted|silent|(no|without) (audio|sound))\b/.test(text);
      const fit = /\b(fit|letterbox)\b/.test(text),
        fill = /\b(fill|crop)\b/.test(text);
      if ((sound && quiet) || (fit && fill)) throw Error('Choose one sound option and one frame style.');
      if (quiet || sound) {
        next.mute = quiet;
        notes.push(quiet ? 'Mute the reel.' : 'Keep original audio when present.');
      }
      if (fit || fill) {
        next.mode = fit ? 'fit' : 'fill';
        notes.push(fit ? 'Fit whole clips inside 9:16.' : 'Crop to fill 9:16.');
      }
      if (dur.length || /\b(montage|trip|travel|highlights)\b/.test(text)) {
        const ms = dur.length ? Math.round(Number(dur[0][1]) * 1000) : 30000;
        const from = /\b(start|starts|beginning|beginnings|first)\b/.test(text)
          ? 'start'
          : /\b(end|ends|last)\b/.test(text)
            ? 'end'
            : 'middle';
        const short = sample(next, ms, from);
        notes.unshift(
          'Replace existing trims using the ' +
            from +
            ' of each original. Target ' +
            ms / 1000 +
            ' s.' +
            (short ? ' There is only ' + total(next) / 1000 + ' s of source footage.' : '')
        );
      }
    }
    if (!notes.length)
      throw Error('Try “30 second trip reel, mute”, “fit”, “reverse order” or “trim clip 2 from 1 to 4”.');
    return { recipe: validate(next), notes };
  }
  // Treat a reply as numeric data. It cannot introduce files, handles or commands.
  function cutRequest(r, code, prompt) {
    const { clips } = validate(r);
    if (!clips.length) throw Error('Add videos first.');
    return [
      prompt.trim() || 'Help shape this reel. Ask me which moments matter before suggesting cuts.',
      'Use the descriptions or recordings I choose to share. Ask about missing scene details. ' +
        'Keep one cut per clip, at least 0.1 seconds each, up to 180 seconds total. Stay within each original.',
      'Original lengths in seconds\n' + clips.map((c, i) => i + 1 + ' · ' + c.ms / 1000).join('\n'),
      'Reply with only the current list below, reordered and retimed. Keep the first line exactly. ' +
        'Use one row per clip in playback order, with clip number, start seconds and end seconds separated by spaces. Use up to 3 decimal places.',
      'Cuts ' + code + '\n' + clips.map((c, i) => [i + 1, c.start / 1000, c.end / 1000].join(' ')).join('\n'),
    ].join('\n\n');
  }
  function parseCuts(r, code, response) {
    const before = validate(r);
    if (!before.clips.length || typeof response !== 'string' || response.length > 3000)
      throw Error('Paste a short cut list for your current clips.');
    const rows = response
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    // Accept a single plain-text code block copied from chat.
    const fence = '```';
    if ([fence, fence + 'text', fence + 'plaintext'].includes(rows[0]) && rows.at(-1) === fence) {
      rows.shift();
      rows.pop();
    }
    if (!code || rows.shift() !== 'Cuts ' + code)
      throw Error(
        'This reply needs the first line from the current request. Ask for fresh cuts after changing the timeline or reopening Jarv.'
      );
    if (rows.length !== before.clips.length) throw Error('Include each numbered clip exactly once.');
    const seen = new Set();
    const clips = rows.map((row, i) => {
      const match = row.match(/^([1-9]\d?)\s+(\d{1,5}(?:\.\d{1,3})?)\s+(\d{1,5}(?:\.\d{1,3})?)$/);
      if (!match)
        throw Error(
          'Check cut ' + (i + 1) + '. Use clip number, start and end in seconds, separated by spaces.'
        );
      const clip = before.clips[Number(match[1]) - 1];
      if (!clip || seen.has(clip)) throw Error('Include each numbered clip exactly once.');
      seen.add(clip);
      return {
        ...clip,
        start: Math.round(Number(match[2]) * 1000),
        end: Math.round(Number(match[3]) * 1000),
      };
    });
    return validate({ ...before, clips });
  }
  return { empty, validate, propose, total, limit, cutRequest, parseCuts };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeReels;
