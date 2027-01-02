'use strict';
const studioDay = (day) => displayDay(day, { month: 'short', day: 'numeric', year: 'numeric' });
const studio = { day: null, post: null, channel: 'ig' };
const postDate = (n) =>
  displayDay(dayKey(new Date(n)), { month: 'short', day: 'numeric', year: 'numeric' }) +
  ' · ' +
  displayTime(new Date(n));
const planStatus = (c) =>
  c.posted
    ? 'Posted ' + postDate(c.posted)
    : c.when
      ? (c.when <= Date.now() ? 'Due ' : 'Planned ') + postDate(c.when)
      : 'Draft';
// One status word per platform entry: posted, due, planned or draft.
const chipState = (c) =>
  c.posted ? 'posted' : c.when ? (c.when <= Date.now() ? 'due' : 'planned') : 'draft';
const stateName = { posted: 'Posted', due: 'Due', planned: 'Planned', draft: 'Draft' };
function statusChips(p) {
  return Creator.platforms
    .map((k) => {
      const state = chipState(p[k]);
      return '<em class="chip-' + state + '">' + Creator.brand[k] + ' · ' + stateName[state] + '</em>';
    })
    .join('');
}
// "Today · 6:30 PM" and "in 15 h" for the editor, calendar and time dialog. 12-hour times only.
function whenText(at, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  const d = new Date(at),
    w = Creator.when(at),
    year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return { day: w.day || displayDay(dayKey(d), { ...opts, ...year }), time: displayTime(d), rel: w.rel };
}
// Phone preview: an approximate Instagram or TikTok screen built from the draft.
const glyphs = {
  heart: 'M12 20.2s-7.6-4.5-7.6-10A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.7c0 5.5-7.6 10-7.6 10Z',
  comment: 'M20.5 11.6a8.5 8.5 0 0 1-12.7 7.4L3.5 20.3l1.3-4.2a8.5 8.5 0 1 1 15.7-4.5Z',
  send: 'M21.2 3.2 10.4 13.9M21.2 3.2l-6.6 17.6-4.2-6.9-7.1-4.1Z',
  save: 'M6 20.5V4.8c0-.7.6-1.3 1.3-1.3h9.4c.7 0 1.3.6 1.3 1.3v15.7L12 16.2Z',
  share: 'M13.5 4.5 21 11.6l-7.5 7v-4.2c-5.2 0-8.5 1.5-11 5 .9-5.6 4.2-10 11-10.6Z',
  music:
    'M9 17.5v-12l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm10-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
};
const glyph = (id, fill = false) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" class="glyph"><path d="' +
  glyphs[id] +
  '" fill="' +
  (fill ? 'currentColor' : 'none') +
  '" stroke="currentColor" stroke-width="' +
  (id === 'dots' ? 3.2 : 1.9) +
  '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// The Instagram feed shows the first 125 characters of a caption before "more".
// Full-screen overlays (Reels, TikTok) show less; those cuts are approximate.
function previewCaption(text, k, feed) {
  const chars = Array.from(text.trim());
  if (!chars.length) return '<span class="capEmpty">Your caption appears here</span>';
  const limit = feed ? 125 : k === 'ig' ? 55 : 80,
    cut = chars.length > limit;
  return (
    esc(chars.slice(0, limit).join('')).replace(
      /(^|\s)([#@][\p{L}\p{N}_.]+)/gu,
      '$1<span class="tag">$2</span>'
    ) + (cut ? '… <span class="more">more</span>' : '')
  );
}
function phoneMedia(p) {
  if (p.kind === 'photo') {
    const cv = photoSessions.get(p)?.current;
    if (!cv) return null;
    const n = Math.min(1, 540 / Math.max(cv.width, cv.height));
    const copy = photoCanvas(cv, cv.width * n, cv.height * n);
    copy.className = 'phoneShot';
    return { el: copy, ratio: cv.width / cv.height };
  }
  const clip = p.reel.clips[0],
    link = clip && mediaLinks(p).get(clip.id);
  if (!link?.thumb) return null;
  const img = make('img', { src: link.thumb, alt: '', class: 'phoneShot' });
  img.style.objectFit = p.reel.mode === 'fit' ? 'contain' : 'cover';
  img.style.objectPosition = clip.pos + '% 50%';
  return { el: img };
}
function postPreview(p) {
  const host = $('#phonePreview');
  if (!host || studio.post !== p) return;
  const k = studio.channel,
    feed = p.kind === 'photo' && k === 'ig',
    media = phoneMedia(p);
  const name = (S.name || 'You').trim() || 'You',
    avatar =
      '<span class="phoneAvatar" aria-hidden="true">' + esc(Array.from(name)[0].toUpperCase()) + '</span>';
  const empty =
    '<span class="phoneEmpty">' +
    ico(p.kind === 'photo' ? 'picture' : 'creator') +
    '<span>' +
    (p.kind === 'photo'
      ? 'Choose a photo to preview'
      : p.reel.clips.length
        ? 'Relink clip 1 to preview'
        : 'Add videos to preview') +
    '</span></span>';
  const caption = '<p class="phoneCaption"></p>';
  host.className = 'phone ' + k + (feed ? ' feed' : ' full');
  // A picture of the post; its figcaption already says it is an approximate preview.
  host.setAttribute('aria-hidden', 'true');
  host.innerHTML = feed
    ? '<div class="phoneScreen"><header class="feedHead">' +
      avatar +
      '<b>' +
      esc(name) +
      '</b>' +
      glyph('dots') +
      '</header><div class="feedMedia"></div><div class="feedActions">' +
      glyph('heart') +
      glyph('comment') +
      glyph('send') +
      '<span class="stretch"></span>' +
      glyph('save') +
      '</div>' +
      caption +
      '</div>'
    : '<div class="phoneScreen"><div class="fullMedia"></div><div class="phoneTop">' +
      (k === 'ig' ? '<b>Reels</b>' : '<span>Following</span><b>For You</b>') +
      '</div><div class="phoneRail">' +
      (k === 'tt' ? avatar : '') +
      glyph('heart', k === 'tt') +
      glyph('comment', k === 'tt') +
      (k === 'tt' ? glyph('save', true) + glyph('share', true) : glyph('send') + glyph('dots')) +
      '</div><div class="phoneMeta"><div class="phoneWho">' +
      avatar +
      '<b>' +
      esc(name) +
      '</b>' +
      (k === 'ig' ? '<span class="followPill">Follow</span>' : '') +
      '</div>' +
      caption +
      '<small>' +
      glyph('music') +
      'Original audio</small></div><i class="phoneProgress"></i></div>';
  const box = $(feed ? '.feedMedia' : '.fullMedia', host);
  if (media) box.append(media.el);
  else box.innerHTML = empty;
  // The feed keeps a photo between 4:5 portrait and 1.91:1 landscape.
  if (feed) box.style.aspectRatio = String(media ? Math.min(1.91, Math.max(0.8, media.ratio)) : 0.8);
  previewText(p);
}
function previewText(p) {
  const host = $('#phonePreview'),
    el = host && $('.phoneCaption', host);
  if (!el) return;
  const k = studio.channel,
    name = (S.name || 'You').trim() || 'You';
  const feed = host.classList.contains('feed');
  el.innerHTML = (feed ? '<b>' + esc(name) + '</b> ' : '') + previewCaption(p[k].caption, k, feed);
}
function createDraft(kind) {
  if (S.posts.length >= Creator.limit) throw Error('Back up and remove a project before adding another.');
  const p = Creator.create(kind);
  S.posts.unshift(p);
  save();
  compose(p);
  $('#postTitle')?.focus();
}
function compose(post = null, k = 'ig') {
  studio.post = post;
  studio.channel = k;
  renderCreator();
  $('#creatorSpace').scrollTop = 0;
}
function renderCreator() {
  if (S.area !== 'creator') return;
  const area = $('#creatorSpace');
  if (!studio.day) studio.day = dayKey();
  area.innerHTML = '<main class="dashboard creator"></main>';
  const root = $('main', area);
  if (studio.post && S.posts.includes(studio.post)) return postEditor(root, studio.post);
  studio.post = null;
  if (studio.stats) return creatorStats(root);
  root.innerHTML =
    '<header class="studioCover"><div><p class="microlabel">Instagram &nbsp; / &nbsp; TikTok</p><h1>Creator Studio</h1>' +
    '<div class="buttonrow"><button class="primary" id="addReel">' +
    ico('plus') +
    'New reel</button><button class="secondary" id="addPhoto">' +
    ico('plus') +
    'New photo</button><button class="secondary" id="postStats">Analytics</button></div></div>' +
    '<div aria-hidden="true" class="filmStrip"><i></i><i></i><i></i></div></header>' +
    '<div class="deskBar studioTabs"><h2>Posting plan</h2><button class="mutelink" id="studioPrefs">Local storage &amp; backup</button></div>' +
    '<section class="postCalendar"></section><div class="deskBar studioTabs"><h2>Projects</h2>' +
    '<label class="searchDraft">' +
    ico('search') +
    '<input class="edit" type="search" id="draftSearch" placeholder="Search my drafts" aria-label="Search projects"></label></div>' +
    '<section id="postDeck"></section>';
  on('#addReel', () => createDraft('reel'), root);
  on('#addPhoto', () => createDraft('photo'), root);
  on(
    '#postStats',
    () => {
      studio.stats = true;
      compose();
    },
    root
  );
  on('#studioPrefs', studioSettings, root);
  const search = $('#draftSearch', root);
  search.oninput = () => drawPostDeck(root, search.value.trim());
  drawQueue($('.postCalendar', root));
  drawPostDeck(root, '');
}
function drawQueue(root) {
  const queue = Creator.queue(S.posts, true);
  const days = weekDays(studio.day);
  const due = queue.filter(({ p, k, at }) => !p[k].posted && at <= Date.now());
  const shown = queue.filter((q) => q.day === studio.day);
  const change = (d) => {
    studio.day = d;
    drawQueue(root);
    $('[aria-current="date"]', root)?.focus({ preventScroll: true });
  };
  root.innerHTML =
    '<section class="studioPanel"><div class="deskBar"><h3>' +
    displayDay(studio.day, { month: 'long', year: 'numeric' }) +
    '</h3>' +
    '<div class="buttonrow">' +
    iconbtn('prev', 'Previous week') +
    '<button data-today class="mutelink">Today</button>' +
    iconbtn('next', 'Next week') +
    '</div></div>' +
    '<div class="postWeek"></div><p class="subtext">Local device time · Mark each post once you publish it.</p></section>' +
    '<section class="studioPanel"><header class="deskBar"><h3>' +
    displayDay(studio.day, { weekday: 'short', month: 'short', day: 'numeric' }) +
    '</h3>' +
    '<button class="mutelink" id="queueDay">Plan a post</button></header><div id="dayPosts"></div></section>';
  const week = $('.postWeek', root),
    today = dayKey();
  for (const d of days) {
    const items = queue.filter((p) => p.day === d),
      n = items.length;
    // Up to three dots per day, tinted by status (posted, due, planned).
    const dots = items
      .slice(0, 3)
      .map((q) => '<i class="dot-' + chipState(q.p[q.k]) + '"></i>')
      .join('');
    const day = make(
      'button',
      {
        'aria-current': d === studio.day ? 'date' : 'false',
        'aria-label':
          studioDay(d) + (d === today ? ', today' : '') + ', ' + n + (n === 1 ? ' post' : ' posts'),
        class: d === today ? 'isToday' : '',
      },
      '<span>' +
        displayDay(d, { weekday: 'short' }) +
        '</span><b>' +
        Number(d.slice(-2)) +
        '</b><span class="dayDots" aria-hidden="true">' +
        dots +
        (n > 3 ? '<small>+' + (n - 3) + '</small>' : '') +
        '</span>'
    );
    day.onclick = () => change(d);
    week.append(day);
  }
  on('[aria-label="Previous week"]', () => change(shiftDay(studio.day, -7)), root);
  on('[aria-label="Next week"]', () => change(shiftDay(studio.day, 7)), root);
  on('[data-today]', () => change(dayKey()), root);
  on('#queueDay', () => planFromDay(studio.day), root);
  const list = $('#dayPosts', root);
  // Time first (12-hour), then the project, platform and status.
  const row = ({ p, k, at }, other = false) => {
    const state = chipState(p[k]),
      w = whenText(at);
    const r = make(
      'button',
      {
        class: 'dayProject is-' + state,
        'aria-label': Creator.label(p) + ', ' + Creator.brand[k] + ', ' + planStatus(p[k]),
      },
      '<span class="dayTime"><b>' +
        w.time +
        '</b><small>' +
        (other ? w.day : stateName[state]) +
        '</small></span><i class="coverArt mini ' +
        p.kind +
        '" aria-hidden="true">' +
        ico('creator') +
        '</i><span class="dayWhat"><b>' +
        esc(Creator.label(p)) +
        '</b><small>' +
        Creator.brand[k] +
        ' · ' +
        (p.kind === 'photo' ? 'Photo' : 'Reel') +
        (other ? ' · ' + stateName[state] : '') +
        '</small></span>'
    );
    const poster = projectPoster(p);
    if (poster) $('.coverArt', r).replaceChildren(make('img', { src: poster, alt: '' }));
    r.onclick = () => compose(p, k);
    list.append(r);
  };
  shown.forEach((q) => row(q));
  if (!shown.length) {
    const next = queue.find((q) => !q.p[q.k].posted && q.at > Date.now());
    list.append(
      make(
        'p',
        { class: 'subtext dayEmpty' },
        next
          ? 'Nothing on this date. Next planned post'
          : 'Nothing on this date. Choose a project and set a time for each platform.'
      )
    );
    if (next) row(next, true);
  }
  const earlier = due.filter((d) => d.day !== studio.day);
  if (earlier.length) {
    const late = make(
      'button',
      { class: 'lateLink' },
      ico('timer') + earlier.length + ' due on other dates · Show earliest'
    );
    late.onclick = () => change(earlier[0].day);
    list.append(late);
  }
}
function drawPostDeck(root, query) {
  const deck = $('#postDeck', root);
  deck.replaceChildren();
  const shown = S.posts.filter((p) =>
    [Creator.label(p), p.idea, p.ig.caption, p.tt.caption].some((s) =>
      s.toLowerCase().includes(query.toLowerCase())
    )
  );
  for (const p of shown) {
    const card = make(
      'button',
      { class: 'draftCard' },
      '<i class="coverArt ' +
        p.kind +
        '" aria-hidden="true">' +
        ico('creator') +
        '</i>' +
        '<span><small>' +
        p.kind +
        '</small><strong>' +
        esc(Creator.label(p)) +
        '</strong><span class="postChips">' +
        statusChips(p) +
        '</span></span>'
    );
    card.onclick = () => compose(p);
    const poster = projectPoster(p);
    if (poster) $('.coverArt', card).replaceChildren(make('img', { src: poster, alt: '' }));
    deck.append(card);
  }
  if (!shown.length && S.posts.length) deck.append(make('p', { class: 'helptext' }, 'No matching projects.'));
  else if (!shown.length) {
    const empty = make(
      'div',
      { class: 'deckEmpty' },
      '<span class="emptyBadge">' +
        ico('creator') +
        '</span><div><h3>No projects yet</h3><p>Start a reel or a photo post. Drafts, captions and posting plans stay on this device.</p></div>' +
        '<div class="buttonrow"><button class="primary" data-new="reel">' +
        ico('plus') +
        'New reel</button><button class="secondary" data-new="photo">' +
        ico('plus') +
        'New photo</button></div>'
    );
    on('[data-new="reel"]', () => createDraft('reel'), empty);
    on('[data-new="photo"]', () => createDraft('photo'), empty);
    deck.append(empty);
  }
}
function planFromDay(day) {
  if (!S.posts.length) {
    return sheet('Start a project', '<p>Write a draft, then set a time for ' + studioDay(day) + '.</p>', [
      cancel,
      [
        'New photo',
        () => {
          hideSheet();
          createDraft('photo');
        },
      ],
      [
        'New reel',
        () => {
          hideSheet();
          createDraft('reel');
        },
        'primary',
      ],
    ]);
  }
  const b = sheet(
    'Plan for ' + studioDay(day),
    '<label class="field"><span>Project</span><select class="select" id="queueItem"></select></label>' +
      '<label class="field"><span>Platform</span><select class="select" id="queueService"><option value="ig">Instagram</option><option value="tt">TikTok</option></select></label>',
    [
      cancel,
      [
        'Set time',
        () => {
          const p = S.posts.find((p) => p.id === $('#queueItem', b).value),
            k = $('#queueService', b).value;
          if (!p || p[k].posted) throw Error('Choose an unpublished draft.');
          postTime(p, k, false, day);
        },
        'primary',
      ],
    ]
  );
  for (const p of S.posts)
    $('#queueItem', b).append(
      make('option', { value: p.id }, (p.kind === 'photo' ? 'Photo · ' : 'Reel · ') + esc(Creator.label(p)))
    );
}
function postEditor(root, p) {
  const k = studio.channel,
    c = p[k],
    state = chipState(c),
    at = c.posted || c.when,
    w = at ? whenText(at) : null,
    last = c.stats.at(-1);
  // The next step for this platform is the one primary action.
  const lead = { draft: 'setPostPlan', planned: 'postHandoff', due: 'markPost', posted: 'logMetrics' }[state];
  const btn = (id, label, icon = '') =>
    '<button class="' +
    (id === lead ? 'primary' : 'secondary') +
    '" id="' +
    id +
    '">' +
    (icon ? ico(icon) : '') +
    label +
    '</button>';
  const readings = last
    ? '<div class="miniStats" aria-label="Latest reading">' +
      Object.entries(Creator.totals)
        .filter(([key]) => last[key] != null)
        .map(([key, title]) => '<span><b>' + last[key].toLocaleString('en-US') + '</b>' + title + '</span>')
        .join('') +
      '</div><p class="subtext">As of ' +
      studioDay(last.day) +
      ' · ' +
      c.stats.length +
      (c.stats.length === 1 ? ' reading' : ' readings') +
      '</p>'
    : '';
  root.innerHTML =
    '<header class="deskBar studioTools"><button class="mutelink" id="postBack">' +
    ico('prev') +
    'Creator Studio</button>' +
    '<div class="buttonrow"><button class="secondary" id="copyPostBrief">' +
    ico('copy') +
    'Copy draft brief</button><button class="secondary danger" id="removePost">' +
    ico('trash') +
    'Delete</button></div></header>' +
    '<div class="editorHead"><p class="editorMeta"><span class="kindTag">' +
    (p.kind === 'reel' ? 'Reel' : 'Photo') +
    '</span><span class="postChips">' +
    statusChips(p) +
    '</span></p>' +
    '<input class="postTitle" aria-label="Project title" id="postTitle" maxlength="140" placeholder="Name your ' +
    p.kind +
    '"></div>' +
    '<div class="editorGrid"><div class="editorMain"><div id="projectMedia"></div>' +
    '<section class="studioPanel postBody"><header class="panelHead"><h2>The idea</h2>' +
    '<button class="mutelink" id="filmTime">' +
    ico('calendar') +
    'Find time to ' +
    (p.kind === 'reel' ? 'film' : 'shoot') +
    '</button></header>' +
    '<label class="field"><span>Story, shots or edit notes</span><textarea class="edit" id="storyText" rows="5" maxlength="3000" placeholder="A moment to open with, the story behind it, how it ends…"></textarea></label>' +
    '</section></div>' +
    '<aside class="editorSide"><section class="studioPanel postPanel"><div class="platformTabs" role="group" aria-label="Change platform">' +
    Creator.platforms
      .map(
        (service) =>
          '<button aria-pressed="' +
          (service === k) +
          '" data-platform="' +
          service +
          '" title="' +
          Creator.brand[service] +
          ' · ' +
          stateName[chipState(p[service])] +
          '">' +
          Creator.brand[service] +
          '<i class="tabDot dot-' +
          chipState(p[service]) +
          '" aria-hidden="true"></i></button>'
      )
      .join('') +
    '</div>' +
    '<figure class="previewWrap"><div id="phonePreview" class="phone"></div><figcaption>Approximate preview</figcaption></figure>' +
    '<label class="field captionField"><span>' +
    Creator.brand[k] +
    ' caption</span><textarea class="edit" rows="5" maxlength="3500" id="postCaption" placeholder="In your own words…"></textarea></label>' +
    '<div class="captionTools"><div class="buttonrow"><button class="secondary" id="draftCaption">' +
    ico('pencil') +
    'Work on caption</button><button class="mutelink" id="copyCaption">' +
    ico('copy') +
    'Copy caption</button></div><span id="capLength"></span></div>' +
    '<div class="planInfo is-' +
    state +
    '"><div class="planHead"><span class="planBadge" aria-hidden="true">' +
    ico(state === 'posted' ? 'check' : state === 'draft' ? 'pencil' : 'calendar') +
    '</span><div class="planText"><small><em class="chip-' +
    state +
    '">' +
    (state === 'due' ? 'Due now' : stateName[state]) +
    '</em>' +
    Creator.brand[k] +
    '</small><strong>' +
    (w ? w.day + ' · ' + w.time : 'No time yet') +
    '</strong><span>' +
    (w
      ? state === 'due'
        ? 'Planned ' + w.rel + '. Publish, then mark it posted.'
        : state === 'posted'
          ? 'Posted ' + w.rel
          : w.rel
      : 'Plan a time and Jarv reminds you.') +
    '</span></div></div>' +
    (state === 'posted'
      ? readings ||
        '<p class="subtext">No readings yet. Log the totals ' + Creator.brand[k] + ' shows for this post.</p>'
      : '') +
    '<div class="buttonrow">' +
    (c.posted
      ? [
          ['logMetrics', 'Log analytics', 'plus'],
          ['postHandoff', 'Publishing &amp; reminders'],
        ]
      : [
          ['setPostPlan', c.when ? 'Change plan' : 'Plan time', 'calendar'],
          ['markPost', 'Mark posted', 'check'],
          ['postHandoff', 'Publishing &amp; reminders'],
        ]
    )
      .sort((x, y) => (y[0] === lead) - (x[0] === lead))
      .map((b) => btn(...b))
      .join('') +
    (c.posted ? '<button class="mutelink undoPosted" id="unpost">Undo posted</button>' : '') +
    '</div></div>' +
    (c.posted
      ? ''
      : '<p class="subtext">Planning sets a reminder. Publish in ' +
        Creator.brand[k] +
        ' yourself, then mark it here.</p>') +
    '</section></aside></div>' +
    '<p class="subtext editorFoot">Text saves on this device. To collaborate, copy the brief and choose where to paste it.</p>';
  on('#postBack', () => compose(), root);
  if (p.kind === 'reel') reelTimeline($('#projectMedia', root), p);
  else drawPhoto($('#projectMedia', root), p);
  postPreview(p);
  on(
    '#removePost',
    () =>
      ask(
        'Delete this project?',
        Creator.label(p) +
          ', its cuts, unsaved image edits and platform entries will be removed from this device. Original media and exported files remain.',
        'Delete',
        () => {
          if (photoSessions.get(p)?.busy)
            throw Error('Finish the photo request before deleting the project.');
          releaseMedia(p);
          S.posts = S.posts.filter((item) => item !== p);
          studio.post = null;
          savedPost();
        },
        true
      ),
    root
  );
  // Instagram allows 2,200 characters per caption. TikTok shows a plain count.
  const count = () => {
    const n = Array.from(c.caption).length,
      el = $('#capLength', root);
    el.textContent =
      k === 'ig' ? n.toLocaleString('en-US') + ' / 2,200' : n.toLocaleString('en-US') + ' characters';
    el.classList.toggle('over', k === 'ig' && n > 2200);
    el.title = k === 'ig' && n > 2200 ? 'Over Instagram’s 2,200-character limit' : '';
    previewText(p);
  };
  function bind(id, obj, name) {
    const input = $(id, root);
    input.value = obj[name];
    input.oninput = () => {
      obj[name] = input.value;
      count();
      save();
    };
  }
  bind('#postTitle', p, 'title');
  bind('#storyText', p, 'idea');
  bind('#postCaption', c, 'caption');
  count();
  on('#draftCaption', () => captionEditor(p, k, $('#postCaption', root)), root);
  on('#filmTime', () => suggestTime((p.kind === 'reel' ? 'Film ' : 'Shoot ') + Creator.label(p), 30), root);
  on(
    '#copyPostBrief',
    () =>
      copy(
        [
          Creator.label(p),
          p.idea,
          ...Creator.platforms
            .filter((k) => p[k].caption.trim())
            .map((k) => Creator.brand[k] + '\n' + p[k].caption),
        ]
          .filter(Boolean)
          .join('\n\n')
      ),
    root
  );
  for (const b of $$('[data-platform]', root))
    b.onclick = () => {
      studio.channel = b.dataset.platform;
      renderCreator();
      $('.platformTabs [aria-pressed=true]')?.focus({ preventScroll: true });
    };
  on(
    '#copyCaption',
    () => {
      if (!c.caption.trim()) throw Error('Write a caption first.');
      return copy(c.caption);
    },
    root
  );
  on('#setPostPlan', () => postTime(p, k), root);
  on('#postHandoff', () => postHandoff(p, k), root);
  on('#markPost', () => postTime(p, k, true), root);
  on('#logMetrics', () => metricHistory(p, k), root);
  on(
    '#unpost',
    () =>
      ask(
        'Return to draft?',
        'Clears this platform’s local status, time and all its analytics. The public post is unaffected.',
        'Return to draft',
        () => {
          c.posted = c.when = 0;
          c.stats = [];
          savedPost();
        },
        true
      ),
    root
  );
}
function captionEditor(project, platform, source) {
  const channel = project[platform],
    original = channel.caption;
  const name = Creator.brand[platform];
  const body = sheet(
    name + ' caption',
    '<label class="field"><span>Request · Edit before sharing</span><textarea class="edit" rows="5" id="captionBrief" maxlength="9000"></textarea></label>' +
      '<div class="buttonrow"><button class="secondary" id="copyRequest">Copy request</button>' +
      (appleAI && mac ? '<button class="primary" id="makeCaption">Draft on device</button>' : '') +
      '</div><p class="helptext" id="captionState" role="status">Paste the request into your chat of choice, then paste the reply below. ' +
      (appleAI && mac
        ? 'Apple Intelligence can also draft from the text above on this Mac.'
        : 'With Apple Intelligence enabled on a supported Mac, Jarv can draft here.') +
      '</p><label class="field"><span>Proposed caption · Review before using</span><textarea class="edit" rows="4" id="captionProposal" maxlength="3500" placeholder="Paste or write a suggestion"></textarea></label>' +
      '<p class="subtext">Only the selected platform’s local draft will change. Nothing is published.</p>',
    [
      cancel,
      [
        original.trim() ? 'Replace draft' : 'Use caption',
        () => {
          const proposed = output.value.trim();
          if (!proposed || !validText(proposed, 3500))
            throw Error('Enter a caption of up to 3,500 characters.');
          if (!source.isConnected || !S.posts.includes(project) || channel.caption !== original)
            throw Error('The project changed. Copy your suggestion and reopen it.');
          source.value = proposed;
          source.dispatchEvent(new Event('input', { bubbles: true }));
          hideSheet();
          source.focus();
        },
        'primary',
      ],
    ]
  );
  const input = $('#captionBrief', body),
    output = $('#captionProposal', body);
  const status = $('#captionState', body);
  input.value = [
    'Write one short, casual ' +
      name +
      ' caption in my voice. Use only the details I provide. Skip hashtags.',
    project.title.trim(),
    project.idea.trim(),
    original.trim() ? 'Current caption\n' + original.trim() : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  on(
    '#copyRequest',
    () =>
      copy(input.value, () => {
        if (!body.isConnected || !$('#sheet').open) return;
        input.focus();
        input.select();
        status.textContent =
          'Clipboard access failed. Use Copy on the selected request. Your caption is still below.';
      }),
    body
  );
  on(
    '#makeCaption',
    async (btn) => {
      if (!mac || !appleAI || btn.disabled) return;
      const text = input.value,
        before = output.value;
      if (!text.trim() || text.length > 4000)
        throw Error('For on-device drafting, use up to 4,000 characters.');
      btn.disabled = true;
      status.textContent = 'Drafting on this Mac…';
      const current = () => body.isConnected && $('#sheet').open;
      try {
        const suggested = await api('caption', { text });
        if (!current()) return;
        if (text !== input.value || before !== output.value) {
          status.textContent = 'Your text changed. Draft again to use the latest version.';
          return;
        }
        if (!validText(suggested, 3500) || !suggested.trim()) throw Error('No usable caption came back.');
        output.value = suggested;
        status.textContent = 'Check each detail. The suggested caption is editable.';
      } catch (e) {
        if (current()) status.textContent = e.message || 'Could not generate text. Try copying the request.';
      } finally {
        btn.disabled = false;
      }
    },
    body
  );
}
function savedPost() {
  save();
  if (alertsOn && !storageLocked) attempt(syncAlerts);
  renderCreator();
}
function postTime(p, k, posted = false, day = null) {
  const c = p[k],
    now = new Date();
  const base = posted ? now : c.when ? new Date(c.when) : null;
  const chosen = day || (base ? dayKey(base) : studio.day || dayKey());
  const verb = posted ? 'Record posting' : 'Plan time';
  const b = sheet(
    verb + ' · ' + Creator.brand[k],
    '<p class="sheetLead">' +
      esc(Creator.label(p)) +
      '</p>' +
      '<div class="quickTimes" role="group" aria-label="Quick picks"></div>' +
      '<div class="whenFields">' +
      field('Day', 'postDay', chosen, 'type="date"') +
      field('Local time', 'postClock', base ? localBlock(base).time : '', 'type="time"') +
      '</div><p class="whenLine" aria-live="polite"></p>' +
      '<p class="subtext">' +
      esc(Intl.DateTimeFormat().resolvedOptions().timeZone) +
      ' · ' +
      (posted
        ? 'Only record a post that you’ve already published.'
        : 'This plan stays on your device. You publish in ' + Creator.brand[k] + '.') +
      '</p>',
    [
      ...(!posted && c.when
        ? [
            [
              'Remove time',
              () => {
                c.when = 0;
                hideSheet();
                savedPost();
              },
              'secondary lead',
            ],
          ]
        : []),
      cancel,
      [
        posted ? 'Mark posted' : 'Save plan',
        () => {
          const at = Creator.time($('#postDay', b).value, $('#postClock', b).value);
          if (posted ? at > Date.now() : at <= Date.now())
            throw Error(posted ? 'Use a time that has already passed.' : 'Choose a future time.');
          c[posted ? 'posted' : 'when'] = at;
          studio.day = dayKey(new Date(at));
          hideSheet();
          savedPost();
        },
        'primary',
      ],
    ]
  );
  // A readable summary of the chosen time (12-hour) and a few one-click picks.
  const dayIn = $('#postDay', b),
    clock = $('#postClock', b),
    line = $('.whenLine', b),
    picks = $('.quickTimes', b);
  const show = () => {
    let at = NaN;
    try {
      at = Creator.time(dayIn.value, clock.value);
    } catch {}
    for (const chip of $$('button', picks))
      chip.setAttribute(
        'aria-pressed',
        String(chip.dataset.day === dayIn.value && chip.dataset.time === clock.value)
      );
    if (!Number.isFinite(at)) {
      line.className = 'whenLine';
      line.textContent = 'Choose a day and a time.';
      return;
    }
    const wrong = posted ? at > Date.now() : at <= Date.now(),
      w = whenText(at, { weekday: 'long', month: 'long', day: 'numeric' });
    line.className = 'whenLine' + (wrong ? ' warn' : '');
    line.textContent =
      w.day + ' at ' + w.time + ' · ' + (wrong ? (posted ? 'Still ahead' : 'Already passed') : w.rel);
  };
  const slot = (key, time) => {
    try {
      return Creator.time(key, time);
    } catch {
      return NaN;
    }
  };
  const options = [];
  if (posted) {
    const ago = new Date(Date.now() - 3600e3);
    options.push(
      ['Just now', dayKey(now), localBlock(now).time],
      ['1 hour ago', dayKey(ago), localBlock(ago).time]
    );
    const y = shiftDay(dayKey(), -1);
    options.push(['Yesterday ' + displayTime(new Date(slot(y, '18:00'))), y, '18:00']);
  } else {
    const start = day || dayKey(),
      soon = Date.now() + 10 * 60000;
    for (const [by, time] of [
      [0, '12:00'],
      [0, '18:00'],
      [0, '20:00'],
      [1, '09:00'],
      [1, '12:00'],
      [1, '18:00'],
      [2, '12:00'],
    ]) {
      const key = shiftDay(start, by),
        at = slot(key, time);
      if (!(at > soon) || options.length >= 4) continue;
      const w = whenText(at, { weekday: 'short' });
      options.push([w.day + ' ' + w.time, key, time]);
    }
  }
  for (const [label, key, time] of options) {
    const chip = make('button', { type: 'button', 'data-day': key, 'data-time': time }, esc(label));
    chip.onclick = () => {
      dayIn.value = key;
      clock.value = time;
      show();
    };
    picks.append(chip);
  }
  dayIn.oninput = clock.oninput = dayIn.onchange = clock.onchange = show;
  show();
}
function studioSettings() {
  sheet(
    'Creator Studio storage',
    '<p>Drafts and planned times stay in ' +
      (mac ? 'Jarv on this Mac.' : 'this browser profile. Clearing site data removes them.') +
      ' Export a private backup to move projects between devices. Backups include text, filenames, cuts, plans and analytics. They exclude media files and file permissions.</p>',
    [
      [
        'Restore',
        () =>
          pickJSON('creator', (obj) => {
            if (obj?.schema !== 'jarv.posts.v1') throw Error('Choose a Creator Studio backup.');
            const next = Creator.validate(obj.posts);
            ask(
              'Replace Creator Studio?',
              'This replaces your local projects with ' +
                next.length +
                ' from the backup. Unsaved photo edits will be lost. Save edited PNGs and back up your projects before replacing them.',
              'Replace',
              () => {
                if ([...photoSessions.values()].some((a) => a.busy))
                  throw Error('Finish the photo request before restoring.');
                S.posts.forEach(releaseMedia);
                S.posts = next;
                studio.post = null;
                savedPost();
              },
              true
            );
          }),
      ],
      ['Export', () => download({ schema: 'jarv.posts.v1', posts: S.posts }, 'creator')],
      done,
    ]
  );
}

// Retain the most recently clicked destination while a dialog or its
// successor owns the screen. Never close an edit or approve an action.
let deferredPost = null;
function openPostReminder(ref) {
  const dialog = $('#sheet');
  if (dialog.open) {
    if (!deferredPost)
      dialog.addEventListener(
        'close',
        () => {
          const latest = deferredPost;
          deferredPost = null;
          if (latest) openPostReminder(latest);
        },
        { once: true }
      );
    deferredPost = ref;
    return toast('Finish this dialog to open your planned post.');
  }
  deferredPost = null;
  const [, k, id] = ref.split('.');
  const p = S.posts.find((p) => p.id === id);
  studio.stats = false;
  openView('creator');
  if (p && Creator.platforms.includes(k)) compose(p, k);
  else compose();
}
function postHandoff(p, k) {
  const c = p[k],
    service = k === 'ig' ? 'Meta Business Suite' : 'TikTok Studio';
  const b = sheet(
    Creator.brand[k] + ' · Publishing',
    '<div class="island handoffStep"><h3><span class="stepNum">1</span>Finish in ' +
      service +
      '</h3>' +
      '<blockquote class="capQuote">' +
      (c.caption.trim()
        ? esc(c.caption.trim())
        : '<span class="capEmpty">No ' + Creator.brand[k] + ' caption yet</span>') +
      '</blockquote>' +
      '<p class="helptext">Copy your caption, then open ' +
      service +
      ' and choose the finished media there. Check your profile, time zone and the options available to your account. Opening the site sends no drafts or files.</p>' +
      '<div class="buttonrow"><button id="copyToPost" class="secondary">' +
      ico('copy') +
      'Copy caption</button>' +
      (mac
        ? '<button id="goService" class="primary">Open ' + service + '</button>'
        : '<a class="cta" target="_blank" rel="noopener noreferrer" href="' +
          (k === 'ig' ? 'https://business.facebook.com/' : 'https://www.tiktok.com/tiktokstudio') +
          '">Open ' +
          service +
          '</a>') +
      '</div></div><div class="island handoffStep"><h3><span class="stepNum">2</span>' +
      planStatus(c) +
      '</h3><p class="helptext">' +
      (mac && alertsOn
        ? 'Mac alerts cover your next 50 reminders and timed tasks combined.'
        : 'Jarv can remind you while it’s open.') +
      ' To set an alert in another calendar, save a reminder file and import it. It contains the platform and time only. Later changes won’t sync.</p>' +
      '<div class="buttonrow"><button class="secondary" id="remindICS">Save calendar reminder</button>' +
      (mac ? '<button class="mutelink" id="postAlertPrefs">Manage Mac alerts</button>' : '') +
      '</div></div>',
    [done]
  );
  on('#copyToPost', () => copy(c.caption), b).disabled = !c.caption.trim();
  on('#goService', () => api('link', { target: k }), b);
  on('#postAlertPrefs', alertSettings, b);
  on('#remindICS', () => download(Creator.reminder(p, k), 'post'), b).disabled =
    !!c.posted || c.when <= Date.now();
}
