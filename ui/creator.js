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
function createDraft(kind) {
  if (S.posts.length >= Creator.limit) throw Error('Back up and remove a project before adding another.');
  const p = Creator.create(kind);
  S.posts.unshift(p);
  save();
  compose(p);
  $('#postTitle')?.focus();
}
// A spoken idea becomes a draft project. Nothing is planned or posted.
function saveIdea(kind, text) {
  if (S.posts.length >= Creator.limit) throw Error('Back up and remove a project before adding another.');
  const p = Creator.create(kind),
    idea = text.trim().replace(/^./, (c) => c.toUpperCase());
  p.title = idea.length > 60 ? idea.slice(0, 60).replace(/\s+\S*$/, '') + '…' : idea;
  p.idea = idea.slice(0, 3000);
  S.posts.unshift(p);
  save();
  return p;
}
function compose(post = null, k = 'ig') {
  studio.post = post;
  studio.channel = k;
  renderCreator();
  $('#creatorSpace').scrollTop = 0;
  settleFocus();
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
    '<label class="searchDraft"><input class="edit" type="search" id="draftSearch" placeholder="Search my drafts" aria-label="Search projects"></label></div>' +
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
  const week = $('.postWeek', root);
  for (const d of days) {
    const n = queue.filter((p) => p.day === d).length;
    const day = make(
      'button',
      {
        'aria-current': d === studio.day ? 'date' : 'false',
        'aria-label': studioDay(d) + ', ' + n + ' posts',
      },
      '<span>' +
        displayDay(d, { weekday: 'short' }) +
        '</span><b>' +
        Number(d.slice(-2)) +
        '</b><span aria-hidden="true">' +
        (n ? '●' : ' ') +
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
  const row = ({ p, k }) => {
    const r = make(
      'button',
      { class: 'dayProject' },
      '<small>' + Creator.brand[k] + ' · ' + planStatus(p[k]) + '</small><b>' + esc(Creator.label(p)) + '</b>'
    );
    r.onclick = () => compose(p, k);
    list.append(r);
  };
  shown.forEach(row);
  if (!shown.length) {
    const next = queue.find((q) => !q.p[q.k].posted && q.at > Date.now());
    list.append(
      make(
        'p',
        { class: 'subtext' },
        next
          ? 'Nothing on this date. Next planned post'
          : 'Nothing on this date. Choose a project and set a time for each platform.'
      )
    );
    if (next) row(next);
  }
  const earlier = due.filter((d) => d.day !== studio.day);
  if (earlier.length) {
    const late = make(
      'button',
      { class: 'mutelink' },
      earlier.length + ' due on other dates · Show earliest'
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
        '</strong>' +
        Creator.platforms
          .map(
            (k) =>
              '<em>' +
              Creator.brand[k] +
              ' · ' +
              (p[k].posted ? 'Posted' : p[k].when ? (p[k].when <= Date.now() ? 'Due' : 'Planned') : 'Draft') +
              '</em>'
          )
          .join('') +
        '</span>'
    );
    card.onclick = () => compose(p);
    const poster = projectPoster(p);
    if (poster) $('.coverArt', card).replaceChildren(make('img', { src: poster, alt: '' }));
    deck.append(card);
  }
  $('.searchDraft', root).hidden = !S.posts.length;
  if (!S.posts.length) {
    const empty = make(
      'div',
      { class: 'emptyState studioPanel' },
      ico('creator') +
        '<h3>No projects yet</h3><p>Start a reel or photo and it will appear here.</p><button class="secondary">New reel</button>'
    );
    on('button', () => createDraft('reel'), empty);
    deck.append(empty);
  } else if (!shown.length)
    deck.append(
      make(
        'p',
        { class: 'helptext' },
        'No matching projects.'
      )
    );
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
  for (const p of S.posts) $('#queueItem', b).append(make('option', { value: p.id }, esc(Creator.label(p))));
}
// Where this project stands on each platform. Each chip opens that platform.
const postChips = (p) =>
  '<div class="postChips">' +
  Creator.platforms
    .map((k) => {
      const c = p[k],
        state = c.posted ? 'posted' : !c.when ? 'draft' : c.when <= Date.now() ? 'due' : 'planned';
      return '<button class="' + state + '" data-chip="' + k + '"><i aria-hidden="true"></i>' + Creator.brand[k] + ' · ' + planStatus(c) + '</button>';
    })
    .join('') +
  '</div>';
function postEditor(root, p) {
  const k = studio.channel,
    c = p[k];
  root.innerHTML =
    '<header class="deskBar studioTools"><button class="mutelink" id="postBack">' +
    ico('prev') +
    'Creator Studio</button>' +
    '<div class="buttonrow"><button class="secondary" id="copyPostBrief">Copy draft brief</button><button class="secondary" id="removePost">Delete</button></div></header>' +
    '<input class="postTitle" aria-label="Project title" id="postTitle" maxlength="140" placeholder="Name your ' +
    p.kind +
    '">' +
    postChips(p) +
    '<div id="projectMedia"></div><div class="composeGrid"><section class="studioPanel postBody"><h2>The idea</h2>' +
    '<label class="field"><span>Story, shots or edit notes</span><textarea class="edit" id="storyText" rows="6" maxlength="3000" placeholder="A moment to open with, the story behind it, how it ends…"></textarea></label>' +
    '<button class="mutelink" id="filmTime">Find time to ' +
    (p.kind === 'reel' ? 'film' : 'shoot') +
    '</button></section>' +
    '<section class="studioPanel"><div class="platformTabs" role="group" aria-label="Change platform">' +
    Creator.platforms
      .map(
        (service) =>
          '<button aria-pressed="' +
          (service === k) +
          '" data-platform="' +
          service +
          '">' +
          Creator.brand[service] +
          '</button>'
      )
      .join('') +
    '</div>' +
    '<label class="field"><span>' +
    Creator.brand[k] +
    ' caption</span><textarea class="edit" rows="6" maxlength="3500" id="postCaption" aria-describedby="capWarn" placeholder="In your own words…"></textarea></label>' +
    '<p class="warn" id="capWarn" hidden></p>' +
    '<div class="deskBar"><div class="buttonrow"><button class="secondary" id="draftCaption">Work on caption</button><button class="mutelink" id="copyCaption">Copy caption</button></div><span id="capLength"></span></div>' +
    '<div class="planInfo"><strong>' +
    planStatus(c) +
    '</strong><div class="buttonrow">' +
    (c.posted
      ? '<button class="primary" id="logMetrics">Log analytics</button><button class="secondary" id="unpost">Undo posted</button>'
      : '<button class="primary" id="setPostPlan">' +
        (c.when ? 'Change plan' : 'Plan time') +
        '</button><button class="secondary" id="markPost">Mark posted</button>') +
    '<button class="secondary" id="postHandoff">Publishing &amp; reminders</button></div></div><p class="subtext">Planning sets a reminder. Publish in ' +
    Creator.brand[k] +
    ' yourself, then mark it here.</p></section>' +
    '<section class="studioPanel previewPanel" aria-label="Post preview"><div class="phone"></div><p class="subtext">Approximate. Each app cuts captions its own way.</p></section></div>' +
    '<p class="subtext">Text saves on this device. To collaborate, copy the brief and choose where to paste it.</p>';
  on('#postBack', () => compose(), root);
  if (p.kind === 'reel') reelTimeline($('#projectMedia', root), p);
  else drawPhoto($('#projectMedia', root), p);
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
  let captionOpen = false;
  const count = () => {
    setText('#capLength', Array.from(c.caption).length + ' characters');
    const warn = $('#capWarn', root),
      text = Creator.captionLimits(k, c.caption).join(' ');
    if (warn.textContent !== text) warn.textContent = text;
    warn.hidden = !text;
    $('#postCaption', root).setAttribute('aria-invalid', String(!!text));
    drawPreview($('.phone', root), p, k, captionOpen, () => {
      captionOpen = !captionOpen;
      // WebKit doesn't focus a button that is clicked, so do it here.
      $('.phoneText', root)?.focus({ preventScroll: true });
      count();
    });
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
  studio.redraw = count;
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
  for (const b of $$('[data-chip]', root))
    b.onclick = () => {
      studio.channel = b.dataset.chip;
      renderCreator();
      $('[data-chip="' + b.dataset.chip + '"]')?.focus({ preventScroll: true });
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
// A plain phone with the cover, your name and the caption as a viewer first meets them.
function drawPreview(phone, p, k, open, toggle) {
  const caption = p[k].caption.trim(),
    poster = projectPoster(p),
    // Keep the same picture while you type, so it never flickers.
    old = $('.phoneMedia img', phone),
    img = poster && old?.getAttribute('src') === poster ? old : poster && make('img', { src: poster, alt: 'Cover' }),
    held = phone.contains(document.activeElement),
    scroll = $('.phoneText span', phone)?.scrollTop || 0;
  phone.className = 'phone ' + p.kind + (p.reel?.mode === 'fit' ? ' fit' : '') + (open ? ' open' : '');
  phone.innerHTML =
    '<div class="phoneMedia">' +
    (poster ? '' : ico('creator') + '<small>' + (p.kind === 'reel' ? 'Add videos' : 'Choose a photo') + ' to see the cover</small>') +
    '</div>' +
    (p.kind === 'reel' ? '<div class="phoneButtons" aria-hidden="true"><i></i><i></i><i></i></div>' : '') +
    '<button class="phoneText" aria-expanded="' +
    open +
    '"><b>' +
    esc(S.name.trim() || 'You') +
    '</b><span>' +
    (esc(caption) || 'Your caption appears here.') +
    '</span><small>' +
    (open ? 'Show less' : 'Show all') +
    '</small></button>';
  if (img) {
    $('.phoneMedia', phone).append(img);
    // Match the sideways framing of the first cut.
    img.style.objectPosition = (p.reel?.clips[0]?.pos ?? 50) + '% 50%';
  }
  const text = $('.phoneText', phone),
    words = $('span', text);
  text.onclick = toggle;
  // Offer the rest only when some of it is hidden.
  $('small', text).hidden = !open && words.scrollHeight <= words.clientHeight + 1;
  text.disabled = $('small', text).hidden;
  // The caption field already holds the whole text. Name the action, not 3,500 characters.
  if (!text.disabled) text.setAttribute('aria-label', (open ? 'Show less' : 'Show all') + ' of the caption');
  if (open) words.scrollTop = scroll;
  // A redraw can come from a finished media job. Keep the keyboard where it was.
  if (held) (text.disabled ? $('#postCaption') : text)?.focus({ preventScroll: true });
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
    '<p>' +
      esc(Creator.label(p)) +
      '</p>' +
      field('Day', 'postDay', chosen, 'type="date"') +
      field('Local time', 'postClock', base ? localBlock(base).time : '', 'type="time"') +
      '<p class="subtext">' +
      esc(Intl.DateTimeFormat().resolvedOptions().timeZone) +
      ' · ' +
      (posted
        ? 'Only record a post that you’ve already published.'
        : 'This plan stays on your device. You publish in ' + Creator.brand[k] + '.') +
      '</p>',
    [
      cancel,
      ...(!posted && c.when
        ? [
            [
              'Remove time',
              () => {
                c.when = 0;
                hideSheet();
                savedPost();
              },
            ],
          ]
        : []),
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
    '<div class="island"><h3>Finish in ' +
      service +
      '</h3>' +
      '<p class="helptext">Copy your caption, then open ' +
      service +
      ' and choose the finished media there. Check your profile, time zone and the options available to your account. Opening the site sends no drafts or files.</p>' +
      '<div class="buttonrow"><button id="copyToPost" class="secondary">Copy caption</button>' +
      (mac
        ? '<button id="goService" class="primary">Open ' + service + '</button>'
        : '<a class="cta" target="_blank" rel="noopener noreferrer" href="' +
          (k === 'ig' ? 'https://business.facebook.com/' : 'https://www.tiktok.com/tiktokstudio') +
          '">Open ' +
          service +
          '</a>') +
      '</div></div><div class="island"><h3>' +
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
