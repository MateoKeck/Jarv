'use strict';
// A project owns its file permissions only for this session. Backups carry
// edit instructions, never object URLs, native handles, thumbnails or paths.
const mediaSessions = new WeakMap(),
  cutUndo = new WeakMap(),
  cutDrafts = new WeakMap();
function mediaLinks(p) {
  if (!mediaSessions.has(p)) mediaSessions.set(p, new Map());
  return mediaSessions.get(p);
}
function projectPoster(p) {
  if (p.kind === 'photo') return photoSessions.get(p)?.thumb || '';
  return mediaSessions.get(p)?.get(p.reel?.clips[0]?.id)?.thumb || '';
}
function releaseClips(links) {
  if (mac) {
    const handles = links.map((q) => q.handle).filter(Boolean);
    if (handles.length) attempt(() => api('reel', { verb: 'release', handles }));
  } else for (const q of links) if (q.url) URL.revokeObjectURL(q.url);
}
function releaseMedia(p) {
  photoSessions.delete(p);
  releaseClips([...mediaLinks(p).values()]);
  mediaSessions.delete(p);
  cutUndo.delete(p);
}
function filePicker(accept, multiple, chosen) {
  const field = document.createElement('input');
  field.type = 'file';
  field.accept = accept;
  field.multiple = multiple;
  field.onchange = () => attempt(() => chosen(Array.from(field.files)));
  field.click();
}
function previewURL(file) {
  return new Promise((resolve, reject) => {
    const v = make('video', { preload: 'auto', muted: '', playsinline: '' });
    const url = URL.createObjectURL(file);
    const timeout = setTimeout(() => finish(null), 20000);
    function finish(result) {
      clearTimeout(timeout);
      v.onerror = v.onloadeddata = null;
      v.removeAttribute('src');
      v.load();
      if (result) resolve(result);
      else {
        URL.revokeObjectURL(url);
        reject(Error('Could not read ' + file.name + '. Try MP4 or open on the Mac.'));
      }
    }
    v.onerror = () => finish(null);
    v.onloadeddata = () => {
      if (!Number.isFinite(v.duration) || !v.videoWidth || v.duration < 0.1) return finish(null);
      const ratio = 220 / Math.max(v.videoWidth, v.videoHeight);
      const cv = make('canvas', {
        width: Math.round(v.videoWidth * ratio),
        height: Math.round(v.videoHeight * ratio),
      });
      let thumb = '';
      try {
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        thumb = cv.toDataURL('image/jpeg', 0.8);
      } catch {}
      finish({ url, name: file.name, size: file.size, ms: Math.floor(v.duration * 1000), thumb });
    };
    v.src = url;
  });
}
let reelBusy = false;
async function chooseReels(p, relink, only = null) {
  if (reelBusy) throw Error('Finish the current reel operation first.');
  const old = p.reel;
  const picked = async (files) => {
    if (reelBusy) throw Error('Finish the current reel operation first.');
    if (!mac && !files.length) return;
    reelBusy = true;
    let links = [];
    try {
      if (mac) links = await api('reel', { verb: 'choose' });
      else {
        if (files.length > 16) throw Error('Choose up to 16 recordings.');
        toast('Opening videos on this device…');
        for (const f of files) links.push(await previewURL(f));
      }
      if (!links.length) return;
      if (!S.posts.includes(p) || old !== p.reel)
        throw Error('The project changed. Choose the videos again.');
      const map = mediaLinks(p);
      const selected = new Map();
      let next = Reels.validate(old);
      if (relink) {
        // Only match unique, disconnected cuts. Explicit per-cut relinking
        // also supports multiple cuts from the same original.
        for (const link of links) {
          const matches = old.clips.filter(
            (c) =>
              (only ? only === c.id : !map.has(c.id)) &&
              c.name === link.name &&
              c.size === link.size &&
              Math.abs(c.ms - link.ms) <= 100 &&
              c.end <= link.ms
          );
          if (matches.length !== 1 || selected.has(matches[0].id))
            throw Error(
              'No unique match for ' + link.name + '. Relink one cut at a time using its original file.'
            );
          selected.set(matches[0].id, link);
        }
      } else {
        for (const link of links) {
          const id = uid();
          next.clips.push({
            id,
            name: link.name,
            size: link.size,
            ms: link.ms,
            start: 0,
            end: Math.min(3000, link.ms),
            pos: 50,
          });
          selected.set(id, link);
        }
        next = Reels.validate(next);
      }
      for (const [id, m] of selected) {
        if (map.has(id)) releaseClips([map.get(id)]);
        map.set(id, m);
      }
      links = [];
      applyCuts(p, next, false);
      toast(
        relink ? 'Originals linked. Preview the cuts to verify.' : 'Clips added. Review the cuts and order.'
      );
    } finally {
      if (links.length) releaseClips(links);
      reelBusy = false;
    }
  };
  if (mac) return picked(null);
  filePicker('video/*,.mov,.m4v,.mp4', !only, picked);
}
function applyCuts(p, recipe, undo = true) {
  const next = Reels.validate(recipe);
  if (undo) cutUndo.set(p, p.reel);
  else cutUndo.delete(p);
  p.reel = next;
  save();
  if (studio.post === p && S.area === 'creator' && $('#projectMedia')) reelTimeline($('#projectMedia'), p);
}
// Example commands, shown as one-click chips under the cut box and in Supported edits.
const cutExamples = [
  ['30 s trip reel · mute', 'Make a 30 second trip reel, use the middle, mute'],
  ['15 s from the start', '15 seconds from the start, keep audio'],
  ['Fit + reverse order', 'Fit the frame and reverse order'],
  ['Trim clip 1', 'Trim clip 1 from 0 to 1.5'],
];
const sparkle =
  '<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 3.5l1.9 5.2 5.1 1.8-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.8ZM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" fill="currentColor"/></svg>';
function reelTimeline(host, p) {
  const r = p.reel,
    n = r.clips.length,
    linked = mediaLinks(p);
  const missing = r.clips.filter((c) => !linked.has(c.id));
  if (!n) {
    host.innerHTML =
      '<section class="studioPanel reel"><header class="deskBar mediaHead"><h2>Reel editor</h2></header>' +
      '<div class="mediaEmpty"><div class="emptyFrames" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<div><h3>Add your clips</h3><p>Choose up to 16 recordings. Each starts with a cut of up to three seconds, framed for 9:16. Files stay on this device.</p></div>' +
      '<button id="loadClips" class="primary">' +
      ico('plus') +
      'Add videos</button></div></section>';
    on('#loadClips', () => chooseReels(p, false), host);
    postPreview(p);
    return;
  }
  const total = Reels.total(r);
  host.innerHTML =
    '<section class="studioPanel reel"><header class="deskBar mediaHead"><div><h2>Reel editor</h2>' +
    '<p class="mediaMeta"><span>9:16</span><span>' +
    total / 1000 +
    ' s</span><span>' +
    n +
    (n === 1 ? ' cut' : ' cuts') +
    '</span><span>' +
    (r.mode === 'fit' ? 'Fit' : 'Fill') +
    '</span><span>' +
    (r.mute ? 'Muted' : 'Sound on') +
    '</span></p></div>' +
    '<div class="buttonrow"><button class="mutelink" id="undoReel">' +
    ico('reset') +
    'Undo edit</button>' +
    '<button class="secondary" id="playReel">' +
    ico('play') +
    'Preview</button>' +
    '<button class="primary" id="saveReel">' +
    ico('download') +
    (mac ? 'Export MP4' : 'MP4 on Mac') +
    '</button></div></header>' +
    (missing.length
      ? '<div class="mediaAlert" role="status">' +
        ico('info') +
        '<span><b>' +
        (missing.length === n
          ? 'Originals not linked'
          : missing.length + ' of ' + n + ' cuts need their original') +
        '</b> Relink after reopening to preview or export. Cuts and order are kept.</span>' +
        '<button class="primary" id="relinkClips">Relink originals</button></div>'
      : '') +
    '<div class="clipRail"></div>' +
    '<div class="reelRuler" aria-hidden="true"></div><div class="rulerScale" aria-hidden="true"><span>0 s</span><span>' +
    Math.round(total / 200) / 10 +
    ' s</span><span>' +
    total / 1000 +
    ' s</span></div>' +
    '<div class="reelToolbar"><label class="inlineSelect">Frame <select aria-label="Framing" class="select" id="reelFrame"><option value="fill">Fill vertical</option><option value="fit">Fit whole frame</option></select></label>' +
    '<label class="toggleChip"><input id="reelMute" type="checkbox">' +
    ico('mute') +
    'Mute</label></div>' +
    '<div class="cutCommand"><label class="cmdLabel" for="cutText">Describe a cut</label><div class="commandBox">' +
    sparkle +
    '<input id="cutText" class="edit" maxlength="300" placeholder="Make a 30 second trip reel, use the middle, mute">' +
    '<button id="previewPlan" class="secondary">Review edit</button></div>' +
    '<div class="cutHints"><span class="hintLabel">Try</span></div></div>' +
    '<div class="deskBar reelFoot"><div class="buttonrow"><button id="collaborateReel" class="secondary">' +
    ico('chat') +
    'Work on cuts</button><button id="reelIdeas" class="mutelink">Supported edits</button></div>' +
    '<p class="subtext">Files stay local. Select a clip to trim, frame or reorder.</p></div>' +
    '</section>';
  on('#relinkClips', () => chooseReels(p, true), host);
  const rail = $('.clipRail', host),
    ruler = $('.reelRuler', host);
  r.clips.forEach((c, i) => {
    const link = linked.get(c.id),
      length = (c.end - c.start) / 1000;
    // A 9:16 poster shows the frame as exported: cropped at its position in Fill, letterboxed in Fit.
    const button = make(
      'button',
      {
        class: 'cutBtn' + (link ? '' : ' missing'),
        'aria-label':
          'Cut ' + (i + 1) + ', ' + c.name + ', ' + length + ' seconds' + (link ? '' : ', needs relinking'),
      },
      '<span class="poster' +
        (r.mode === 'fit' ? ' fit' : '') +
        '">' +
        ico('creator') +
        (link ? '' : '<em>Relink</em>') +
        '<span class="cutNum">' +
        (i + 1) +
        '</span><span class="cutDur">' +
        length +
        ' s</span></span>' +
        '<b>' +
        esc(c.name) +
        '</b><small>' +
        c.start / 1000 +
        '–' +
        c.end / 1000 +
        ' s of ' +
        c.ms / 1000 +
        '</small>'
    );
    if (link?.thumb) {
      const img = make('img', { src: link.thumb, alt: '' });
      img.style.objectPosition = c.pos + '% 50%';
      $('.poster .ico', button).replaceWith(img);
    }
    button.onclick = () => cutDetails(p, i);
    rail.append(button);
    const seg = make('i', { class: link ? '' : 'missing' }, '<span>' + (i + 1) + '</span>');
    seg.style.flexGrow = String(c.end - c.start);
    ruler.append(seg);
  });
  const add = make(
    'button',
    { class: 'addClip', id: 'loadClips' },
    ico('plus') + '<span>Add videos</span><small>' + n + ' of 16</small>'
  );
  rail.append(add);
  on('#loadClips', () => chooseReels(p, false), host).disabled = n >= 16;
  const fill = $('#reelFrame', host),
    mute = $('#reelMute', host);
  fill.value = r.mode;
  mute.checked = r.mute;
  const adjust = (recipe, selector) => {
    const pending = $('#cutText', host).value;
    applyCuts(p, recipe);
    $('#cutText', host).value = pending;
    $(selector, host).focus({ preventScroll: true });
  };
  fill.onchange = () => adjust({ ...r, mode: fill.value }, '#reelFrame');
  mute.onchange = () => adjust({ ...r, mute: mute.checked }, '#reelMute');
  on('#undoReel', () => applyCuts(p, cutUndo.get(p), false), host).disabled = !cutUndo.has(p);
  on('#playReel', () => outputReel(p, 'play'), host).disabled = !!missing.length;
  on('#saveReel', () => (mac ? outputReel(p, 'save') : macGuide()), host).disabled = mac && !!missing.length;
  const text = $('#cutText', host);
  text.value = cutDrafts.get(r)?.prompt || '';
  on('#previewPlan', () => cutProposal(p, text.value), host);
  on('#collaborateReel', () => cutEditor(p, text.value), host);
  text.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      $('#previewPlan', host).click();
    }
  };
  // One click fills the cut box with an example. Review edit still shows every change first.
  for (const [label, command] of cutExamples) {
    const chip = make('button', { class: 'hintChip', title: command }, esc(label));
    chip.onclick = () => {
      text.value = command;
      text.focus();
    };
    $('.cutHints', host).append(chip);
  }
  on(
    '#reelIdeas',
    () => {
      const b = sheet(
        'Timed edits',
        '<p>Choose an example to edit. Samples can come from the start, middle or end. The editor works from durations and order. It cannot identify scenes, add music or retouch video.</p><div class="slotTimes"></div>',
        [done]
      );
      for (const [, s] of cutExamples) {
        const btn = make(
          'button',
          { class: 'secondary cutExample' },
          sparkle + '<span>' + esc(s) + '</span>'
        );
        btn.onclick = () => {
          hideSheet();
          text.value = s;
          text.focus();
        };
        $('.slotTimes', b).append(btn);
      }
    },
    host
  );
  postPreview(p);
}
function cutProposal(p, text) {
  const before = p.reel;
  reviewCuts(p, before, Reels.propose(before, text));
}
// Each cut shows where it sits in its original, so a sampled trim reads at a glance.
function reviewCuts(p, before, { recipe, notes }, back = cancel) {
  const rows = recipe.clips
    .map(
      (c, i) =>
        '<li><span class="cutIdx">' +
        (i + 1) +
        '</span><span class="cutRow"><b class="wrapFile">' +
        esc(c.name) +
        '</b><small>' +
        c.start / 1000 +
        ' → ' +
        c.end / 1000 +
        ' s · ' +
        (c.end - c.start) / 1000 +
        ' s</small><span class="trimBar"><i style="left:' +
        ((100 * c.start) / c.ms).toFixed(2) +
        '%;width:' +
        ((100 * (c.end - c.start)) / c.ms).toFixed(2) +
        '%"></i></span></span></li>'
    )
    .join('');
  sheet(
    'Review ' + Reels.total(recipe) / 1000 + ' s reel',
    '<ul class="editNotes">' +
      notes.map((note) => '<li>' + esc(note) + '</li>').join('') +
      '</ul><p class="helptext">Only the listed edits will apply. Check each timed sample for the moments you want.</p><ol class="cutList">' +
      rows +
      '</ol>',
    [
      back,
      [
        'Use these cuts',
        () => {
          if (!S.posts.includes(p) || p.reel !== before) throw Error('Your cuts changed. Review again.');
          applyCuts(p, recipe);
          hideSheet();
        },
        'primary',
      ],
    ]
  );
}

// The reply code is random, stays valid for one timeline in memory, and
// carries no clip ID, filename or file permission into a copied request.
function cutEditor(p, prompt) {
  const before = p.reel;
  const old = cutDrafts.get(before);
  prompt = prompt.trim();
  if (old?.prompt === prompt) return showCutDraft(p, before, old);
  function freshDraft() {
    const code = uid().slice(1);
    showCutDraft(p, before, { prompt, code, request: Reels.cutRequest(before, code, prompt), reply: '' });
  }
  if (old && (old.reply || old.request !== Reels.cutRequest(before, old.code, old.prompt))) {
    sheet(
      'Use the new cut description?',
      '<p>Replacing this draft clears the edited request and any pasted cuts. It gives the new request a fresh code. Your timeline stays the same.</p>',
      [
        ['Keep previous draft', () => showCutDraft(p, before, old)],
        ['Replace draft', freshDraft, 'primary danger'],
      ]
    );
    return;
  }
  freshDraft();
}
function showCutDraft(p, before, draft) {
  if (!S.posts.includes(p) || p.reel !== before)
    throw Error('The timeline changed. Open Work on cuts again.');
  cutDrafts.set(before, draft);
  const body = sheet(
    'Work on cuts',
    '<p>Add the moments you want by clip number. Copy the request to chat and paste the suggested list below. You choose whether to share any recordings there.</p>' +
      '<details><summary>Match clip numbers to your local files</summary><ol class="cutNames"></ol></details>' +
      '<div class="flowStep"><span class="stepNum">1</span><div>' +
      '<label class="field"><span>Request · Check before sharing</span><textarea id="cutRequest" class="edit" maxlength="8000" rows="5"></textarea></label>' +
      '<button class="secondary" id="copyCuts">Copy request</button>' +
      '<p class="subtext" id="cutShareStatus" role="status">The generated list has only a temporary code, clip numbers and times. Anything you type is included. Keep this timeline open until you apply the cuts.</p>' +
      '</div></div><div class="flowStep"><span class="stepNum">2</span><div>' +
      '<label class="field"><span>Suggested cuts</span><textarea id="cutReply" class="edit" rows="4" maxlength="3000" placeholder="Paste the reply, including the first line"></textarea></label>' +
      '</div></div>',
    [
      cancel,
      [
        'Review cuts',
        () => {
          if (!S.posts.includes(p) || p.reel !== before)
            throw Error('The timeline changed. Copy a fresh request.');
          const recipe = Reels.parseCuts(before, draft.code, reply.value);
          reviewCuts(
            p,
            before,
            { recipe, notes: ['Update timing and playback order. Keep framing and sound settings.'] },
            ['Back', () => showCutDraft(p, before, draft)]
          );
        },
        'primary',
      ],
    ]
  );
  const files = $('.cutNames', body);
  for (const clip of before.clips) files.append(make('li', { class: 'wrapFile' }, esc(clip.name)));
  const input = $('#cutRequest', body),
    reply = $('#cutReply', body);
  input.value = draft.request;
  reply.value = draft.reply;
  input.oninput = () => {
    draft.request = input.value;
  };
  reply.oninput = () => {
    draft.reply = reply.value;
  };
  on(
    '#copyCuts',
    () => {
      if (!S.posts.includes(p) || p.reel !== before)
        throw Error('The timeline changed. Open Work on cuts again.');
      if (!input.value.split(/\r?\n/).some((line) => line.trim() === 'Cuts ' + draft.code))
        throw Error('Keep the line “Cuts ' + draft.code + '” in your request so the reply can be matched.');
      return copy(input.value, () => {
        if (!body.isConnected || !$('#sheet').open) return;
        input.focus();
        input.select();
        $('#cutShareStatus', body).textContent = 'Clipboard access failed. Use Copy on the selected request.';
      });
    },
    body
  );
}

function cutDetails(p, i) {
  const r = p.reel,
    c = r.clips[i],
    maps = mediaLinks(p),
    link = maps.get(c.id);
  const move = (by, b) => {
    if (p.reel !== r) throw Error('The timeline changed.');
    const list = r.clips.slice();
    const ms = (id) => {
      const val = $(id, b);
      if (!val.value || !val.checkValidity()) throw Error('Use seconds from 0 to ' + c.ms / 1000 + '.');
      return Math.round(Number(val.value) * 1000);
    };
    const clip = { ...c, start: ms('#cutIn'), end: ms('#cutOut'), pos: Number($('#cropPos', b).value) };
    list.splice(i, 1);
    list.splice(i + by, 0, clip);
    applyCuts(p, { ...r, clips: list });
    hideSheet();
    $$('.cutBtn')[i + by]?.focus();
  };
  const number = 'type="number" min="0" max="' + c.ms / 1000 + '" step="0.001" required';
  // The stage shows the original frame with the 9:16 window that Fill mode keeps,
  // and a bar showing which part of the original this cut uses.
  const b = sheet(
    'Cut ' + (i + 1) + ' of ' + r.clips.length,
    '<div class="cutStage"><div class="cutFrame' +
      (link?.thumb ? '' : ' blank') +
      '">' +
      (link?.thumb ? '<img alt="" src="' + esc(link.thumb) + '">' : ico('creator')) +
      '<i class="cropWindow" aria-hidden="true"></i></div>' +
      '<div class="cutFacts"><b class="wrapFile">' +
      esc(c.name) +
      '</b><span>' +
      c.ms / 1000 +
      ' s original' +
      (link ? '' : ' · Not linked') +
      '</span><span class="trimBar" aria-hidden="true"><i></i></span><span class="trimText" aria-live="polite"></span></div></div>' +
      '<div class="cutPlayer"></div>' +
      '<div class="countFields">' +
      field('In · Seconds', 'cutIn', c.start / 1000, number) +
      field('Out · Seconds', 'cutOut', c.end / 1000, number) +
      '</div>' +
      '<label class="field rangeField"><span>Horizontal crop in Fill mode · Left to right</span><input type="range" id="cropPos" min="0" max="100" value="' +
      c.pos +
      '"><span class="rangeEnds" aria-hidden="true"><small>Left</small><small>' +
      (r.mode === 'fit' ? 'Fit mode shows the whole frame' : 'Center') +
      '</small><small>Right</small></span></label>' +
      '<div class="buttonrow"><button id="moveCutUp" class="secondary">' +
      ico('prev') +
      'Save &amp; move earlier</button>' +
      '<button id="moveCutDown" class="secondary">Save &amp; move later' +
      ico('next') +
      '</button></div>' +
      '<div class="buttonrow sourceRow"><button class="mutelink" id="linkOne">' +
      ico('connection') +
      'Relink this original</button>' +
      (link && mac
        ? '<button class="mutelink" id="viewSource">' + ico('play') + 'Play original</button>'
        : '') +
      '</div>',
    [
      [
        'Remove',
        () =>
          ask(
            'Remove this cut?',
            c.name + ' will remain in its original folder.',
            'Remove cut',
            () => {
              if (p.reel !== r) throw Error('The timeline changed.');
              if (link) releaseClips([link]);
              maps.delete(c.id);
              applyCuts(p, { ...r, clips: r.clips.filter((row) => row !== c) }, false);
            },
            true
          ),
        'secondary lead danger',
      ],
      cancel,
      ['Save cut', () => move(0, b), 'primary'],
    ]
  );
  const crop = $('#cropPos', b),
    win = $('.cropWindow', b),
    still = $('.cutFrame img', b),
    bar = $('.cutFacts .trimBar i', b),
    inField = $('#cutIn', b),
    outField = $('#cutOut', b);
  const frame = () => {
    const ratio = still?.naturalWidth ? still.naturalWidth / still.naturalHeight : 16 / 9,
      share = r.mode === 'fit' ? 1 : Math.min(1, 9 / 16 / ratio);
    win.style.width = share * 100 + '%';
    win.style.left = (Number(crop.value) / 100) * (1 - share) * 100 + '%';
    // A source narrower than 9:16 keeps its full width and loses top and bottom, centred like
    // playback (object-position x% 50%).
    const tall = r.mode === 'fit' ? 1 : Math.min(1, (ratio * 16) / 9),
      edge = ((1 - tall) / 2) * 100 + '%';
    win.style.top = edge;
    win.style.bottom = edge;
  };
  const trim = () => {
    const from = Math.round(Number(inField.value) * 1000),
      to = Math.round(Number(outField.value) * 1000),
      ok = inField.value !== '' && outField.value !== '' && to - from >= 100 && from >= 0 && to <= c.ms;
    bar.style.left = clamp(from / c.ms, 0, 1) * 100 + '%';
    bar.style.width = clamp((to - from) / c.ms, 0, 1) * 100 + '%';
    bar.parentElement.classList.toggle('bad', !ok);
    $('.trimText', b).textContent = ok
      ? from / 1000 + ' → ' + to / 1000 + ' s · ' + (to - from) / 1000 + ' s cut'
      : 'Keep at least 0.1 s between in and out, within ' + c.ms / 1000 + ' s.';
  };
  crop.oninput = frame;
  if (still) still.onload = frame;
  inField.oninput = outField.oninput = trim;
  frame();
  trim();
  on('#moveCutUp', () => move(-1, b), b).disabled = i === 0;
  on('#moveCutDown', () => move(1, b), b).disabled = i === r.clips.length - 1;
  on(
    '#linkOne',
    () => {
      hideSheet();
      return chooseReels(p, true, c.id);
    },
    b
  );
  on('#viewSource', () => api('reel', { verb: 'source', handle: link.handle }), b);
  if (link && !mac) {
    const v = make('video', { src: link.url, controls: '', playsinline: '', class: 'clipSource' });
    const player = $('.cutPlayer', b);
    player.append(v);
    v.onloadedmetadata = () => (v.currentTime = c.start / 1000);
    const row = make('div', { class: 'buttonrow' });
    for (const [key, txt] of [
      ['cutIn', 'Use as start'],
      ['cutOut', 'Use as end'],
    ]) {
      const bt = make('button', { class: 'secondary' }, txt);
      bt.onclick = () => {
        v.pause();
        $('#' + key, b).value = Math.min(c.ms, Math.round(v.currentTime * 1000)) / 1000;
        trim();
      };
      row.append(bt);
    }
    player.append(row);
    $('#sheet').addEventListener('close', () => v.pause(), { once: true });
  }
}
async function outputReel(p, verb) {
  if (reelBusy) throw Error('Another reel operation is still running.');
  const recipe = Reels.validate(p.reel),
    map = mediaLinks(p);
  if (!recipe.clips.length || recipe.clips.some((c) => !map.has(c.id))) throw Error('Relink each original.');
  if (!mac) return playBrowserCut(recipe, map);
  const params = {
    verb,
    fill: recipe.mode === 'fill',
    mute: recipe.mute,
    clips: recipe.clips.map(({ id, start, end, pos }) => ({ start, end, pos, handle: map.get(id).handle })),
  };
  let b;
  reelBusy = true;
  if (verb === 'save') {
    b = sheet(
      'Export MP4',
      '<div class="exportCard"><span class="emptyBadge">' +
        ico('download') +
        '</span><div><b>Exporting your reel</b><p>1080 × 1920 · 30 fps · ' +
        Reels.total(recipe) / 1000 +
        ' seconds</p></div></div><div class="busyBar" role="progressbar" aria-label="Exporting"><i></i></div>' +
        '<p class="subtext">Choose a new filename in the Mac dialog. The export continues if you dismiss this message. Keep Jarv open.</p>',
      [
        ['Cancel export', () => api('reel', { verb: 'cancel' })],
        ['Hide', hideSheet],
      ]
    );
  }
  try {
    const done = await api('reel', params);
    if (verb === 'save') toast(done ? 'MP4 saved. Review it before sharing.' : 'Export cancelled.', 6500);
  } finally {
    reelBusy = false;
    if (b?.isConnected) hideSheet();
  }
}
function playBrowserCut(r, map) {
  const b = sheet(
    'Preview cuts',
    '<div class="cutSegments" aria-hidden="true">' +
      r.clips.map(() => '<i></i>').join('') +
      '</div><video playsinline class="verticalPreview"></video><p class="previewTitle"></p>' +
      '<div class="buttonrow"><button id="pausePreview" class="secondary">Play</button>' +
      '<button id="restartCuts" class="secondary">Restart</button></div>' +
      '<p class="subtext">Approximate preview. The Mac exports an MP4 using the saved cuts.</p>',
    [done]
  );
  const v = $('video', b),
    btn = $('#pausePreview', b),
    segments = $('.cutSegments', b);
  // Fill finished cuts, and the playing cut by its progress.
  const paint = (at, share = 0) => {
    if (!segments) return;
    Array.from(segments.children).forEach((el, j) =>
      el.style.setProperty('--p', String(j < at ? 1 : j > at ? 0 : share))
    );
  };
  v.muted = r.mute;
  v.style.objectFit = r.mode === 'fit' ? 'contain' : 'cover';
  let index = -1,
    generation = 0,
    running = false,
    frame;
  const current = (token) => token === generation && b.isConnected && $('#sheet').open;
  function control(label, busy = false) {
    btn.disabled = busy;
    btn.textContent = label;
  }
  async function play(token) {
    control('Starting…', true);
    try {
      await v.play();
      if (!current(token)) return;
      running = true;
      control('Pause');
    } catch (e) {
      // Restart and close can interrupt a pending play on the same element.
      if (!current(token)) return;
      running = false;
      control('Play');
      toast('Select Play to start the preview. If it still fails, try the Mac app.');
    }
  }
  function pick(i) {
    const token = ++generation;
    index = i;
    running = false;
    v.onloadedmetadata = v.onerror = null;
    v.pause();
    paint(i);
    if (i >= r.clips.length) {
      control('Replay');
      return;
    }
    control('Loading…', true);
    const c = r.clips[i];
    v.style.objectPosition = c.pos + '% 50%';
    $('.previewTitle', b).textContent = i + 1 + ' of ' + r.clips.length + ' · ' + c.name;
    v.onloadedmetadata = () => {
      if (!current(token)) return;
      v.onloadedmetadata = null;
      v.currentTime = c.start / 1000;
      return play(token);
    };
    v.onerror = () => {
      if (!current(token)) return;
      ++generation;
      running = false;
      control('Retry');
      problem('The browser could not play this file. Try the Mac app.');
    };
    v.src = map.get(c.id).url;
  }
  const tick = () => {
    if (!b.isConnected || !$('#sheet').open) return clean();
    const c = r.clips[index];
    if (running && c)
      paint(index, Math.min(1, Math.max(0, (v.currentTime * 1000 - c.start) / (c.end - c.start))));
    if (running && c && v.readyState >= 2 && !v.seeking && (v.ended || v.currentTime * 1000 >= c.end))
      pick(index + 1);
    frame = requestAnimationFrame(tick);
  };
  const clean = () => {
    ++generation;
    cancelAnimationFrame(frame);
    running = false;
    v.onloadedmetadata = v.onerror = null;
    v.pause();
    v.removeAttribute('src');
    v.load();
    $('#sheet').removeEventListener('close', clean);
  };
  $('#sheet').addEventListener('close', clean, { once: true });
  on(
    '#pausePreview',
    () => {
      if (btn.disabled) return;
      if (index >= r.clips.length) return pick(0);
      if (v.error) return pick(index);
      if (!running) return play(generation);
      running = false;
      v.pause();
      control('Play');
    },
    b
  );
  on('#restartCuts', () => pick(0), b);
  pick(0);
  frame = requestAnimationFrame(tick);
}
