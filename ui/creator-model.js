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
  // Presentation only: a day word and a short distance for a planned or posted time,
  // such as { day: 'Tomorrow', rel: 'in 14 h' } or { day: '', rel: '3 days ago' }.
  function when(at, now = Date.now()) {
    const key = (ms, by = 0) => {
      const d = new Date(ms);
      d.setDate(d.getDate() + by);
      return dayKey(d);
    };
    const day = key(at);
    const word = { [key(now)]: 'Today', [key(now, 1)]: 'Tomorrow', [key(now, -1)]: 'Yesterday' }[day] || '';
    const gap = Math.abs(at - now),
      min = Math.round(gap / 60000),
      // With a day word, whole hours rounded down, so 23 h 40 min is never "Today · in 24 h".
      hours = (word ? Math.floor : Math.round)(gap / 3600000);
    // With a day word the distance stays in hours ("Tomorrow · in 37 h"); further out it
    // counts calendar days, so it never contradicts the day word. UTC keys keep DST out.
    const utc = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
    const days = Math.abs(Math.round((utc(day) - utc(key(now))) / 86400000));
    const size =
      min < 1
        ? ''
        : min < 60
          ? min + ' min'
          : word || hours < 24
            ? hours + ' h'
            : days + (days === 1 ? ' day' : ' days');
    return { day: word, rel: !size ? 'now' : at > now ? 'in ' + size : size + ' ago' };
  }
  return {
    when,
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
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeCreator;
