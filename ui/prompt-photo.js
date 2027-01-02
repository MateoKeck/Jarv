'use strict';
function paintPromptMask(b, source) {
  const cv = photoCanvas(source),
    ctx = cv.getContext('2d');
  const mask = make('canvas', { width: cv.width, height: cv.height }),
    pen = mask.getContext('2d');
  const size = $('#maskSize', b);
  cv.style.touchAction = 'none';
  cv.style.cursor = 'crosshair';
  let any = false,
    tracked,
    previous;
  pen.strokeStyle = '#f6499f';
  pen.lineCap = 'round';
  function present() {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(source, 0, 0);
    ctx.globalAlpha = 0.62;
    ctx.drawImage(mask, 0, 0);
    ctx.globalAlpha = 1;
    $('#editScope', b).textContent = any ? 'Apply inside the pink area' : 'Apply to the whole image';
  }
  function draw(e) {
    if (tracked !== e.pointerId) return;
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.x) * cv.width) / r.width,
      y = ((e.clientY - r.y) * cv.height) / r.height;
    pen.lineWidth = (Number(size.value) * Math.min(cv.width, cv.height)) / 100;
    pen.beginPath();
    pen.moveTo(...(previous || [x - 0.01, y]));
    pen.lineTo(x, y);
    pen.stroke();
    previous = [x, y];
    any = true;
    present();
  }
  cv.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    tracked = e.pointerId;
    previous = null;
    cv.setPointerCapture(tracked);
    draw(e);
  };
  cv.onpointermove = draw;
  cv.onlostpointercapture = () => {
    tracked = undefined;
    previous = null;
  };
  $('.comparePhoto', b).append(cv);
  on(
    '#clearPaint',
    () => {
      pen.clearRect(0, 0, cv.width, cv.height);
      any = false;
      present();
    },
    b
  );
  present();
  return () => (any ? mask : null);
}
// The edit API expects the change region to be transparent, unlike the
// visible pink selection. The two images always share their dimensions.
function providerMask(selection) {
  const cv = make('canvas', { width: selection.width, height: selection.height });
  const ctx = cv.getContext('2d');
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(selection, 0, 0);
  return photoData(cv);
}
function selectedResult(source, result, selection) {
  const edited = photoCanvas(result, source.width, source.height);
  const layer = edited.getContext('2d');
  layer.globalCompositeOperation = 'destination-in';
  layer.drawImage(selection, 0, 0);
  const composite = photoCanvas(source);
  composite.getContext('2d').drawImage(edited, 0, 0);
  return composite;
}
function showImageJob(root, p, a) {
  if (!a.busy && !a.proposed) return false;
  const cv = a.current;
  cv.onclick = null;
  cv.style.cursor = 'default';
  cv.style.width = 'auto';
  cv.classList.add('fitPhoto');
  $('#photoWrite', root).disabled = true;
  $('#photoChoose', root).disabled = true;
  for (const zoom of $$('.stageBar button', root)) zoom.disabled = true;
  $('.canvasFrame', root).classList.toggle('working', !!a.busy);
  const controls = $('.photoControls', root);
  if (a.busy) {
    controls.innerHTML =
      '<div class="jobCard" role="status"><span class="spinner" aria-hidden="true"></span><div><b>Editing with AI</b>' +
      '<p>Waiting for the photo edit. Keep Jarv open. You can return to this project while it processes.</p></div></div>';
  } else {
    controls.innerHTML =
      '<div class="jobCard ready"><span class="emptyBadge">' +
      ico('check') +
      '</span><div><b>AI result ready</b>' +
      '<p>Review this result before saving a copy. It stays in memory until you keep or discard it.</p></div></div>' +
      '<div class="buttonrow"><button class="primary" id="seeResult">Review AI edit</button><button class="mutelink" id="rejectImage">Discard result</button></div>';
    on('#seeResult', () => reviewPhoto(p, a.proposed.canvas, a.proposed.details), root);
    on(
      '#rejectImage',
      () =>
        ask(
          'Discard the result?',
          'The version from before this request will remain. Discarding cannot undo any provider charge.',
          'Discard result',
          () => {
            a.proposed = null;
            drawPhoto(root, p);
          },
          true
        ),
      root
    );
  }
  return true;
}
function photoPromptOptions(p, a) {
  const revision = a.revision;
  const b = sheet(
    'AI photo edit',
    '<p>For changes like removing someone from the background, describe what to change and what to keep.</p>' +
      '<label class="field"><span>Instructions</span><textarea id="photoInstructions" class="edit" rows="3" maxlength="600" placeholder="Remove the person on the right and rebuild the background. Keep me and the lighting unchanged."></textarea></label>' +
      (mac
        ? '<div class="deskBar"><label class="brushRange">Brush <input type="range" min="1" max="24" value="7" id="maskSize"></label>' +
          '<button class="mutelink" id="clearPaint">Clear selection</button></div><p class="subtext">Optionally paint where to apply the changes. <b id="editScope"></b>.</p>' +
          '<div class="comparePhoto"></div><p class="subtext">A paid OpenAI edit sends the entire working photo, the prompt and any selection. You’ll review the request and enter your API key on this Mac. Provider charges and data policies apply.</p>'
        : '<p class="subtext">In the browser, copy these instructions, then attach your photo in chat if you choose. The Mac app also offers masked edits through your own OpenAI API key.</p>'),
    [
      cancel,
      [
        'Copy prompt',
        () => {
          if (!a.prompt.trim()) throw Error('Describe the edit first.');
          return copy(a.prompt);
        },
      ],
      mac
        ? [
            'Review paid request',
            () => {
              return runPhotoPrompt(p, a, revision, selection());
            },
            'primary',
          ]
        : ['Mac setup', macGuide, 'primary'],
    ]
  );
  const text = $('#photoInstructions', b);
  text.value = a.prompt;
  text.oninput = () => {
    a.prompt = text.value;
    const other = $('#photoAsk');
    if (other && studio.post === p && currentPhoto(p, a, revision)) other.value = text.value;
  };
  const selection = mac ? paintPromptMask(b, a.current) : null;
}
async function runPhotoPrompt(p, a, revision, selection) {
  if (!currentPhoto(p, a, revision) || a.proposed)
    throw Error('The photo changed. Reopen AI edit options. Nothing was sent.');
  if (!a.prompt.trim()) throw Error('Enter an instruction first.');
  if ([...photoSessions.values()].some((img) => img.busy)) throw Error('Wait for the current request.');
  const source = a.current;
  const args = { png: photoData(source), prompt: a.prompt.trim() };
  if (selection) args.mask = providerMask(selection);
  hideSheet();
  a.busy = true;
  const onScreen = () => studio.post === p && S.area === 'creator' && $('#projectMedia');
  try {
    if (onScreen()) drawPhoto($('#projectMedia'), p);
    const png = await api('photoPrompt', args);
    if (!png) return;
    const result = await readPhoto('data:image/png;base64,' + png);
    if (!currentPhoto(p, a, revision))
      throw Error(
        'The source photo changed. The result was not applied. Check provider charges before retrying.'
      );
    const details = selection
      ? 'AI pixels were resized to the original working frame and applied only to the painted area. Check alignment and edges.'
      : 'Full-frame AI edit. Inspect the subject, dimensions and background carefully.';
    const canvas = selection ? selectedResult(source, result, selection) : result;
    a.proposed = { canvas, details };
    if (onScreen() && !$('#sheet').open) reviewPhoto(p, canvas, details);
    else toast('Your Creator Studio photo edit is ready to review.', 6500);
  } finally {
    a.busy = false;
    if (onScreen()) drawPhoto($('#projectMedia'), p);
  }
}
