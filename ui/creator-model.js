'use strict';
function makeCreator({ uid, validId, validText, dayKey, localTimeExists }) {
  const platforms = ['ig', 'tt'];
  const brand = { ig: 'Instagram', tt: 'TikTok' };
  const label = (post) => post.title.trim() || (post.kind === 'photo' ? 'Untitled photo' : 'Untitled reel');
  const channel = () => ({ caption: '', when: 0, posted: 0 });
  function create(kind = 'reel') {
    if (!['photo', 'reel'].includes(kind)) throw Error('Choose a photo or a reel.');
    return { id: uid(), kind, title: '', idea: '', ig: channel(), tt: channel() };
  }
  function time(day, local) {
    if (!localTimeExists(day, local) || day < '2000-01-01' || day > '2099-12-31')
      throw Error('Choose an existing local time between 2000 and 2099.');
    return Date.parse(day + 'T' + local);
  }
  const validWhen = (n) =>
    n === 0 || (Number.isSafeInteger(n) && n >= Date.UTC(1999, 11, 30) && n <= Date.UTC(2100, 0, 2));
  const limit = 150;
  function validate(posts) {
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
      for (const k of platforms) {
        const c = p[k];
        if (!c || !validText(c.caption, 3500) || !validWhen(c.when) || !validWhen(c.posted))
          throw Error('Invalid posting plan.');
        row[k] = { caption: c.caption, when: c.when, posted: c.posted };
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
  return { platforms, brand, label, create, time, limit, validate, queue, reminder };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeCreator;
