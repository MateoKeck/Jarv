'use strict';
function makeCreator({ uid, validId, validText, dayKey, localTimeExists, Reels }) {
  const platforms = ['ig', 'tt'];
  const brand = { ig: 'Instagram', tt: 'TikTok' };
  const label = (post) => post.title.trim() || (post.kind === 'photo' ? 'Untitled photo' : 'Untitled reel');
  const channel = () => ({ caption: '', when: 0, posted: 0, stats: [] });
  const totals = {
    views: 'Views',
    likes: 'Likes',
    comments: 'Comments',
    saves: 'Saves',
    shares: 'Shares',
    follows: 'Follows',
  };
  const actions = ['likes', 'comments', 'saves', 'shares'];
  function snapshots(rows) {
    if (!Array.isArray(rows) || rows.length > 36)
      throw Error('Keep up to 36 readings per post and platform.');
    const seen = new Set();
    return rows
      .map((s) => {
        if (!s || seen.has(s.day)) throw Error('Use one reading per day.');
        time(s.day, '12:00');
        seen.add(s.day);
        const row = { day: s.day };
        for (const key of Object.keys(totals)) {
          if (s[key] == null) continue;
          if (!Number.isSafeInteger(s[key]) || s[key] < 0 || s[key] > 1e10)
            throw Error('Use nonnegative whole numbers.');
          row[key] = s[key];
        }
        if (Object.keys(row).length === 1) throw Error('Enter at least one count.');
        return row;
      })
      .sort((a, b) => a.day.localeCompare(b.day));
  }
  function summary(posts, platform = '') {
    const result = { rows: [], views: 0, viewPosts: 0, rate: null, ratePosts: 0 };
    let denominator = 0,
      numerator = 0;
    for (const p of posts) {
      for (const k of platforms) {
        if ((platform && platform !== k) || !p[k].posted) continue;
        const counts = p[k].stats.at(-1);
        let rate = null;
        if (counts?.views != null) {
          result.views += counts.views;
          result.viewPosts++;
          if (counts.views > 0 && actions.every((key) => counts[key] != null)) {
            const hits = actions.reduce((n, a) => n + counts[a], 0);
            rate = (100 * hits) / counts.views;
            numerator += hits;
            denominator += counts.views;
            result.ratePosts++;
          }
        }
        result.rows.push({ p, k, counts, rate });
      }
    }
    if (denominator) result.rate = (100 * numerator) / denominator;
    return result;
  }
  function create(kind = 'reel') {
    if (!['photo', 'reel'].includes(kind)) throw Error('Choose a photo or a reel.');
    const p = { id: uid(), kind, title: '', idea: '', ig: channel(), tt: channel() };
    if (kind === 'reel') p.reel = Reels.empty();
    else p.photo = '';
    return p;
  }
  function time(day, local) {
    if (!localTimeExists(day, local) || day < '2000-01-01' || day > '2099-12-31')
      throw Error('Choose an existing local time between 2000 and 2099.');
    return Date.parse(day + 'T' + local);
  }
  const validWhen = (n) =>
    n === 0 || (Number.isSafeInteger(n) && n >= Date.UTC(1999, 11, 30) && n <= Date.UTC(2100, 0, 2));
  const limit = 150;
  function validate(posts, importing = true) {
    if (!Array.isArray(posts) || posts.length > limit)
      throw Error('Keep up to ' + limit + ' Creator projects.');
    const seen = new Set();
    return posts.map((p) => {
      if (
        !validId(p?.id) ||
        seen.has(p.id) ||
        !['photo', 'reel'].includes(p.kind) ||
        !validText(p.title, 140) ||
        !validText(p.idea, 3000)
      )
        throw Error('Invalid draft.');
      seen.add(p.id);
      const row = { id: p.id, kind: p.kind, title: p.title, idea: p.idea };
      if (p.kind === 'reel') row.reel = Reels.validate(p.reel === undefined ? Reels.empty() : p.reel);
      else {
        const photo = p.photo ?? '';
        if (!validText(photo, 512) || /[/\\\x00-\x1f]/.test(photo)) throw Error('Invalid photo filename.');
        row.photo = photo;
      }
      for (const k of platforms) {
        const c = p[k];
        if (!c || !validText(c.caption, 3500) || !validWhen(c.when) || !validWhen(c.posted))
          throw Error('Invalid posting plan.');
        const stats = snapshots(c.stats ?? []);
        if (!c.posted && stats.length) throw Error('Only posted projects can have readings.');
        if (importing && c.posted) {
          const first = dayKey(new Date(c.posted)),
            today = dayKey();
          if (c.posted > Date.now() || stats.some((s) => s.day < first || s.day > today))
            throw Error(
              'Check the posting time and analytics dates for ' +
                brand[k] +
                '. Readings must fall between the posting day and today on this device.'
            );
        }
        row[k] = { caption: c.caption, when: c.when, posted: c.posted, stats };
      }
      return row;
    });
  }
  // Vibe notes describe the overall style. They guide generated photos and
  // caption requests without copying any single reference post.
  const vibeLimit = 2000;
  const vibeBlank = () => ({ notes: '', updated: 0 });
  function validateVibe(v) {
    if (v === undefined) return vibeBlank();
    if (!v || typeof v !== 'object' || !validText(v.notes, vibeLimit) || !validWhen(v.updated))
      throw Error('Keep vibe notes under ' + vibeLimit.toLocaleString('en-US') + ' characters.');
    return { notes: v.notes, updated: v.notes.trim() ? v.updated : 0 };
  }
  function vibeRequest(notes = '') {
    return [
      'These are Instagram posts I like. Don’t describe each post. Work out the overall vibe I’m going for, so an assistant can create photos and captions that fit my feed without copying any of these posts.',
      'Write short, plain notes under these headings: Mood · Color and light · Framing · Subjects and settings · Captions and voice · Avoid.',
      'Keep it under 200 words. Describe the style only. Leave out names, usernames, faces and other identifying details.',
      notes.trim() ? 'My current notes. Keep what still fits and update the rest.\n' + notes.trim() : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  const shapes = {
    portrait: { size: '1088x1360', label: 'Portrait 4:5 · feed' },
    square: { size: '1024x1024', label: 'Square 1:1' },
    story: { size: '1152x2048', label: 'Story 9:16' },
  };
  const shotLimit = 600;
  function shotPrompt({ shot = '', notes = '', refs = 0 } = {}) {
    if (!shot.trim() || !validText(shot, shotLimit))
      throw Error('Describe the shot in up to ' + shotLimit + ' characters.');
    if (!Number.isInteger(refs) || refs < 0 || refs > 3) throw Error('Attach up to three reference photos.');
    return [
      'Create one realistic photo for my Instagram.',
      'Shot: ' + shot.trim(),
      refs
        ? 'Use the attached photo' +
          (refs > 1 ? 's' : '') +
          ' as references for the place, light, colors and people. Make a new photo. Don’t copy one exactly.'
        : '',
      notes.trim() ? 'My overall vibe. Use it as a guide, not a template.\n' + notes.trim() : '',
      'It should look like a real photo, not an illustration. Leave out text, logos, watermarks and borders unless the shot asks for them.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  function queue(posts, history = false) {
    return posts
      .flatMap((p) =>
        platforms.flatMap((k) => {
          const c = p[k];
          if (!history && c.posted) return [];
          const at = c.posted || c.when;
          return at ? [{ p, k, at, day: dayKey(new Date(at)) }] : [];
        })
      )
      .sort((a, b) => a.at - b.at);
  }
  // The brief can recover a reminder missed while Jarv was closed. Never
  // pass captions, filenames or the project title into Jarvis.
  function briefPlans(posts, day = dayKey()) {
    return queue(posts)
      .filter((item) => item.day <= day)
      .map(({ p, k, at }) => ({ ref: 'post.' + k + '.' + p.id, platform: brand[k], at }));
  }
  // Use only fixed labels and a stable, opaque UID. Keep titles and captions private.
  function reminder(p, k, now = Date.now()) {
    if (!platforms.includes(k) || !validId(p.id) || p[k].posted || !validWhen(p[k].when) || p[k].when <= now)
      throw Error('Plan a future time for this platform first.');
    const stamp = (ms) =>
      new Date(ms)
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}Z$/, 'Z');
    const text = 'Review ' + brand[k] + ' post';
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Jarv//Creator Studio//EN',
      'BEGIN:VEVENT',
      'UID:' + p.id + '.' + k + '@jarv.local',
      'DTSTAMP:' + stamp(now),
      'DTSTART:' + stamp(p[k].when),
      'DURATION:PT15M',
      'CLASS:PRIVATE',
      'SUMMARY:' + text,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-PT10M',
      'DESCRIPTION:' + text,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
  }
  return {
    platforms,
    brand,
    label,
    create,
    time,
    limit,
    validate,
    queue,
    briefPlans,
    reminder,
    totals,
    summary,
    snapshots,
    vibeLimit,
    vibeBlank,
    validateVibe,
    vibeRequest,
    shapes,
    shotLimit,
    shotPrompt,
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeCreator;
