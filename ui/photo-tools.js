'use strict';
// Pick a nearby patch by comparing the outer ring, then feather its edge.
// Works on small spots in textured areas. Never reads outside the bitmap.
function repairSpot(data, width, height, cx, cy, r) {
  if (!Number.isInteger(r) || r < 1 || r > 180 || width * height * 4 !== data.length)
    throw Error('Invalid brush size.');
  if (cx < 0 || cy < 0 || cx >= width || cy >= height) throw Error('Select a spot in the photo.');
  const index = (x, y) => (y * width + x) * 4;
  const ring = [];
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12,
      x = cx + Math.round(Math.cos(a) * r),
      y = cy + Math.round(Math.sin(a) * r);
    if (x >= 0 && y >= 0 && x < width && y < height) ring.push(index(x, y));
  }
  let score = Infinity,
    offset;
  for (let i = 0; i < 40; i++) {
    const a = (i * Math.PI) / 10,
      dist = r * (i < 20 ? 2.3 : 3.4) + 2;
    const dx = Math.round(Math.cos(a) * dist),
      dy = Math.round(Math.sin(a) * dist);
    if (cx + dx < r || cy + dy < r || cx + dx + r >= width || cy + dy + r >= height) continue;
    const diff = index(dx, dy);
    let cost = 0;
    for (const p of ring) for (let ch = 0; ch < 4; ch++) cost += Math.abs(data[p + ch] - data[p + ch + diff]);
    if (cost < score) {
      score = cost;
      offset = diff;
    }
  }
  if (!Number.isFinite(score) || !ring.length) throw Error('No matching patch fits. Try a smaller brush.');
  for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y++)
    for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      const t = Math.min(1, (1 - d) * 3),
        w = t * t * (3 - 2 * t),
        p = index(x, y);
      for (let j = p; j < p + 4; j++) data[j] = data[j] * (1 - w) + data[j + offset] * w;
    }
}
function photoLook(text) {
  const t = text.trim().toLowerCase();
  if (/\b(not|don'?t|without|no|remove|erase)\b/.test(t)) return null;
  const crops = { '9:16': 9 / 16, '4:5': 0.8, '1:1': 1 };
  const ratio = Object.keys(crops).find((key) => t.includes(key)) || (/\bsquare\b/.test(t) ? '1:1' : '');
  const gray = /black (?:and|&) white|b&w|monochrome|gr[ae]yscale/.test(t);
  const warm = /\bwarm(?:er)?\b/.test(t),
    cool = /\bcool(?:er)?\b/.test(t);
  const light = /\b(brighten|brighter)\b/.test(t),
    dark = /\b(darken|darker)\b/.test(t);
  if ((light && dark) || (warm && cool) || (gray && (warm || cool)))
    throw Error('Choose one color and one light adjustment.');
  const ops = [
    ratio && 'Center crop ' + ratio,
    gray && 'Monochrome',
    warm && 'Warmer',
    cool && 'Cooler',
    light && 'Brighter',
    dark && 'Darker',
  ].filter(Boolean);
  return ops.length
    ? {
        ratio: crops[ratio],
        tint: warm ? 11 : cool ? -11 : 0,
        gain: light ? 1.12 : dark ? 0.88 : 1,
        gray,
        ops,
      }
    : null;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { repairSpot, photoLook };

const photoSessions = new Map();
// Projects waiting for a generated photo. Each counts as an open photo.
const photoJobs = new Set();
const openPhotos = () => new Set([...photoSessions.keys(), ...photoJobs]).size;
const photoRequestActive = () => photoJobs.size > 0 || [...photoSessions.values()].some((img) => img.busy);
const changedPhotos = () =>
  photoJobs.size > 0 || [...photoSessions.values()].some((img) => img.dirty || img.proposed || img.busy);
function photoCanvas(image, w = image.width, h = image.height) {
  const cv = make('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  cv.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, cv.width, cv.height);
  return cv;
}
async function readPhoto(url) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw Error('Could not open this image. Try PNG or JPEG.');
  }
  const w = img.naturalWidth,
    h = img.naturalHeight;
  if (!w || !h || w * h > 100000000) throw Error('Choose an image up to 100 megapixels.');
  const scale = Math.min(2048 / Math.max(w, h), 1);
  return photoCanvas(img, w * scale, h * scale);
}
const photoData = (c) => c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
function setImage(p, cv, original = false) {
  const a = photoSessions.get(p);
  if (a.busy) throw Error('Wait for the current photo request.');
  const n = 200 / Math.max(cv.width, cv.height);
  const thumb = photoCanvas(cv, cv.width * n, cv.height * n).toDataURL('image/jpeg', 0.86);
  a.undo = original ? null : a.current;
  a.current = cv;
  a.revision = (a.revision ?? 0) + 1;
  a.proposed = null;
  a.dirty = !original;
  a.thumb = thumb;
  if (studio.post === p && S.area === 'creator') drawPhoto($('#projectMedia'), p);
}
const aiPhoto = (p) => /^AI-generated-/.test(p.photo || '');
function currentPhoto(p, session, revision) {
  return S.posts.includes(p) && photoSessions.get(p) === session && session?.revision === revision;
}
async function choosePhoto(p) {
  const old = photoSessions.get(p),
    revision = old?.revision;
  if (photoJobs.has(p)) throw Error('Wait for the generated photo.');
  if (!old && openPhotos() >= 3) throw Error('Close an open photo in another project first.');
  if (old?.busy || old?.proposed) throw Error('Finish reviewing your photo edit first.');
  async function open(source) {
    let name, url, cv;
    if (mac) {
      const result = await api('photoOpen');
      if (!result?.png) return;
      name = result.name;
      url = 'data:image/png;base64,' + result.png;
    } else {
      if (!source) return;
      if (
        source.size > 75000000 ||
        !['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'].includes(source.type)
      )
        throw Error('Choose a photo up to 75 MB.');
      name = source.name;
      url = URL.createObjectURL(source);
    }
    try {
      cv = await readPhoto(url);
    } finally {
      if (!mac) URL.revokeObjectURL(url);
    }
    if (
      !currentPhoto(p, old, revision) ||
      old?.busy ||
      old?.proposed ||
      photoJobs.has(p) ||
      (!old && openPhotos() >= 3)
    )
      throw Error('Project changed. Choose again.');
    p.photo = name.replace(/[/\\\x00-\x1f]/g, '_').slice(0, 512);
    photoSessions.set(p, { original: cv, size: 1.5, zoom: 0, heal: false, prompt: '' });
    setImage(p, cv, true);
    save();
  }
  const pick = () =>
    mac
      ? open(null)
      : filePicker('image/png,image/jpeg,image/webp,image/heic,image/heif', false, (files) => open(files[0]));
  if (old?.dirty)
    ask(
      'Replace unsaved edits?',
      'Save a PNG copy first if you want to keep these edits.',
      'Choose another photo',
      pick,
      true
    );
  else await pick();
}
function applyLook(source, look) {
  const { ratio, gain, tint, gray } = look;
  const w = source.width,
    h = source.height;
  const dx = ratio ? Math.max(1, Math.min(w, Math.round(h * ratio))) : w,
    dy = ratio ? Math.max(1, Math.min(h, Math.round(w / ratio))) : h;
  const canvas = make('canvas', { width: dx, height: dy });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, -Math.floor((w - dx) / 2), -Math.floor((h - dy) / 2));
  if (gray || gain !== 1 || tint) {
    const pixels = ctx.getImageData(0, 0, dx, dy),
      d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      if (gray) {
        const y = 0.213 * d[i] + 0.715 * d[i + 1] + 0.072 * d[i + 2];
        d[i] = d[i + 1] = d[i + 2] = y * gain;
      } else {
        d[i] = d[i] * gain + tint;
        d[i + 1] *= gain;
        d[i + 2] = d[i + 2] * gain - tint;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }
  return canvas;
}
function reviewPhoto(p, cv, details) {
  const a = photoSessions.get(p),
    current = a.current,
    revision = a.revision,
    proposal = a.proposed;
  const b = sheet(
    'Review photo edit',
    '<p>' +
      esc(details) +
      '</p><div class="comparePhoto"></div>' +
      '<button class="mutelink" id="togglePhoto">See before</button>',
    [
      cancel,
      [
        'Keep edit',
        () => {
          if (!currentPhoto(p, a, revision) || a.proposed !== proposal)
            throw Error('The photo changed. Reopen the editor.');
          setImage(p, cv);
          hideSheet();
        },
        'primary',
      ],
    ]
  );
  const view = $('.comparePhoto', b);
  view.append(cv);
  let before = false;
  on(
    '#togglePhoto',
    (button) => {
      before = !before;
      view.replaceChildren(before ? photoCanvas(current) : cv);
      button.textContent = before ? 'See edit' : 'See before';
    },
    b
  );
}
async function writePhoto(p) {
  const a = photoSessions.get(p),
    current = a.current,
    revision = a.revision;
  const canMarkSaved = () => currentPhoto(p, a, revision) && !a.busy && !a.proposed;
  if (mac) {
    if ((await api('photoSave', { png: photoData(current) })) !== true) return;
    if (canMarkSaved()) a.dirty = false;
    toast('PNG saved.');
    return;
  }
  const blob = await new Promise((resolve) => current.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('Couldn’t prepare a PNG download.');
  const url = URL.createObjectURL(blob),
    name = 'Edited-' + Date.now() + '.png',
    link = make('a', { href: url, download: name });
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  // Browsers don't report whether a download was saved or cancelled.
  if (canMarkSaved() && a.dirty && studio.post === p && S.area === 'creator' && !$('#sheet').open) {
    sheet(
      'Did the edited PNG save?',
      '<p>Check your downloads for ' +
        name +
        '. Keep editing to retain the unsaved warning and try again.</p>',
      [
        ['Keep editing', hideSheet],
        [
          'I saved the file',
          () => {
            if (canMarkSaved()) a.dirty = false;
            hideSheet();
          },
          'primary',
        ],
      ]
    );
  } else toast('Download requested. Check your downloads before closing.', 5500);
}

function drawPhoto(host, p) {
  const a = photoSessions.get(p);
  const file = p.photo ? ' · ' + esc(p.photo) : '';
  const generating = photoJobs.has(p);
  const oldScroll = $('.canvasFrame', host);
  const scroll = a?.zoom ? [oldScroll?.scrollLeft || 0, oldScroll?.scrollTop || 0] : [0, 0];
  host.innerHTML =
    '<section class="studioPanel photoEditor"><header class="deskBar"><h2>Photo editor</h2>' +
    '<div class="buttonrow"><button id="photoGenerate" class="secondary">' +
    ico('picture') +
    'Generate</button><button id="photoChoose" class="' +
    (a ? 'secondary' : 'primary') +
    '">' +
    (a ? 'Replace photo' : 'Choose photo') +
    '</button>' +
    (a ? '<button class="primary" id="photoWrite">Save PNG</button>' : '') +
    '</div></header>' +
    '<p class="subtext wrapFile">On this device · Export to keep your image edits. Working copies are limited to 2048 pixels on the longest edge.' +
    file +
    '</p>' +
    (aiPhoto(p)
      ? '<p class="subtext">AI-generated. When you post a realistic generated photo, turn on Instagram’s AI label.</p>'
      : '') +
    (generating
      ? '<p class="subtext" role="status">Generating your photo. Keep Jarv open. You can leave this project while it runs.</p>'
      : '') +
    (a && !generating
      ? '<div class="photoGrid"><div class="canvasFrame"></div><div class="photoControls">' +
        '<div class="deskBar"><label>Zoom <select id="photoZoom" class="select"><option value="0">Fit</option><option value="1">100%</option><option value="2">200%</option></select></label>' +
        '<button class="mutelink" id="photoUndo">Undo last edit</button></div>' +
        '<label class="field"><span>Describe an edit</span><textarea class="edit" rows="3" id="photoAsk" maxlength="600" placeholder="Make it warmer and crop to 4:5"></textarea></label>' +
        '<p class="subtext">Local commands include warmer, cooler, brighter, darker, black and white, and centered 1:1, 4:5 or 9:16 crops.</p>' +
        '<div class="buttonrow"><button class="secondary" id="lookPrompt">Preview local edit</button><button class="secondary" id="promptPhoto">AI edit options</button></div>' +
        '<div class="deskBar"><label><input type="checkbox" id="healSwitch"> Heal a spot</label>' +
        '<label class="brushRange">Size <input id="brush" type="range" min="0.2" max="8" step="0.1"></label></div>' +
        '<p class="subtext" id="brushTip"></p>' +
        '<button id="photoClose" class="mutelink">Close photo</button></div></div>'
      : '') +
    '</section>';
  on('#photoChoose', () => choosePhoto(p), host);
  on('#photoGenerate', () => generatePhoto(p), host);
  if (generating) {
    $('#photoChoose', host).disabled = $('#photoGenerate', host).disabled = true;
    if ($('#photoWrite', host)) $('#photoWrite', host).disabled = true;
    return;
  }
  if (!a) return;
  const box = $('.canvasFrame', host),
    cv = a.current;
  cv.className = 'livePhoto';
  box.append(cv);
  if (showImageJob(host, p, a)) return;
  on('#promptPhoto', () => photoPromptOptions(p, a), host);
  const heal = $('#healSwitch', host),
    brush = $('#brush', host),
    zoom = $('#photoZoom', host);
  const radius = () => Math.max(1, Math.round((Math.min(cv.width, cv.height) * a.size) / 100));
  const update = () => {
    cv.style.cursor = a.heal ? 'crosshair' : 'default';
    cv.style.width = a.zoom ? cv.width * a.zoom + 'px' : 'auto';
    cv.classList.toggle('fitPhoto', !a.zoom);
    brush.disabled = !a.heal;
    $('#brushTip', host).textContent = a.heal
      ? 'Tap the spot to replace a ' + 2 * radius() + ' px patch with nearby texture. Zoom in for detail.'
      : cv.width + ' × ' + cv.height + ' · Enable spot healing for small marks.';
  };
  zoom.value = String(a.zoom);
  heal.checked = a.heal;
  brush.value = String(a.size);
  zoom.onchange = () => {
    a.zoom = Number(zoom.value);
    update();
  };
  heal.onchange = () => {
    a.heal = heal.checked;
    update();
  };
  brush.oninput = () => {
    a.size = Number(brush.value);
    update();
  };
  update();
  box.scrollLeft = scroll[0];
  box.scrollTop = scroll[1];
  cv.onclick = (e) =>
    attempt(() => {
      if (!a.heal) return;
      const b = cv.getBoundingClientRect(),
        x = Math.floor(((e.clientX - b.x) * cv.width) / b.width),
        y = Math.floor(((e.clientY - b.y) * cv.height) / b.height);
      const dst = photoCanvas(cv),
        ctx = dst.getContext('2d'),
        pixels = ctx.getImageData(0, 0, cv.width, cv.height);
      repairSpot(pixels.data, cv.width, cv.height, x, y, radius());
      ctx.putImageData(pixels, 0, 0);
      setImage(p, dst);
    });
  const prompt = $('#photoAsk', host);
  prompt.value = a.prompt;
  prompt.oninput = () => (a.prompt = prompt.value);
  on(
    '#lookPrompt',
    () => {
      if (/\b(spot|beauty mark|blemish)\b/i.test(a.prompt)) {
        heal.checked = a.heal = true;
        update();
        toast('Tap the mark on the photo.');
        return;
      }
      const look = photoLook(a.prompt);
      if (!look) throw Error('Try a color or crop command, or enable spot healing to cover a small mark.');
      reviewPhoto(p, applyLook(a.current, look), 'Only these changes will apply · ' + look.ops.join(' · '));
    },
    host
  );
  on('#photoUndo', () => setImage(p, a.undo), host).disabled = !a.undo;
  on('#photoWrite', () => writePhoto(p), host);
  on(
    '#photoClose',
    () => {
      const revision = a.revision;
      const close = () => {
        if (!currentPhoto(p, a, revision) || a.busy || a.proposed)
          throw Error('The photo changed. Reopen the editor.');
        photoSessions.delete(p);
        drawPhoto(host, p);
      };
      if (a.dirty)
        ask(
          'Discard unsaved photo edits?',
          'Save a PNG copy first if you want to keep your changes.',
          'Discard edits',
          close,
          true
        );
      else close();
    },
    host
  );
}
