'use strict';
// Vibe notes and generated photos. Paid requests run only on the Mac after a
// native confirmation. The browser copies prompts for a chat of your choice.
let vibeDraft = '';
function vibeEditor() {
  const before = S.vibe;
  const b = sheet(
    'My vibe',
    '<p>Describe what you want your feed to give off. Generated photos and caption requests use these notes as a guide, not a template.</p>' +
      '<label class="field"><span>Vibe notes</span><textarea class="edit" id="vibeNotes" rows="9" maxlength="' +
      Creator.vibeLimit +
      '" placeholder="Mood: easy, sunlit, a little cinematic&#10;Color and light: warm, natural, soft shadows&#10;Framing: candid, wide scenery, shot from behind&#10;Captions and voice: short, lowercase, dry humor&#10;Avoid: posed selfies, heavy filters"></textarea></label>' +
      '<p class="subtext" id="vibeCount"></p>' +
      '<div class="island"><h3>Learn from posts you like</h3><p class="helptext">' +
      (mac
        ? 'Choose screenshots of posts you like. Jarv sends them with this request to OpenAI once and puts the suggested notes above for you to review.'
        : 'Copy the request, paste it into your chat of choice and attach screenshots of posts you like. Paste the reply into the notes above.') +
      '</p><label class="field"><span>Request · Edit before sharing</span><textarea class="edit" rows="5" id="vibeAsk" maxlength="4000"></textarea></label>' +
      '<div class="buttonrow"><button class="secondary" id="copyVibeAsk">Copy request</button>' +
      (mac ? '<button class="primary" id="learnVibe">Choose screenshots</button>' : '') +
      '</div><p class="helptext" id="vibeState" role="status"></p></div>',
    [
      cancel,
      [
        'Save notes',
        () => {
          const text = notes.value.trim();
          if (!validText(text, Creator.vibeLimit))
            throw Error('Keep vibe notes under ' + Creator.vibeLimit.toLocaleString('en-US') + ' characters.');
          if (S.vibe !== before) throw Error('Your vibe notes changed in another tab. Copy your text and reopen.');
          S.vibe = { notes: text, updated: text ? Date.now() : 0 };
          vibeDraft = '';
          save();
          hideSheet();
          toast(text ? 'Vibe notes saved.' : 'Vibe notes cleared.');
        },
        'primary',
      ],
    ]
  );
  const notes = $('#vibeNotes', b),
    request = $('#vibeAsk', b),
    status = $('#vibeState', b);
  let edited = false;
  function syncNotes() {
    if (!edited) request.value = Creator.vibeRequest(notes.value);
    const saved = S.vibe.updated
      ? ' · Last saved ' + displayDay(dayKey(new Date(S.vibe.updated)), { month: 'short', day: 'numeric' })
      : '';
    $('#vibeCount', b).textContent =
      notes.value.length + ' of ' + Creator.vibeLimit.toLocaleString('en-US') + ' characters' + saved;
  }
  notes.value = S.vibe.notes;
  if (vibeDraft) {
    notes.value = vibeDraft.slice(0, Creator.vibeLimit);
    status.textContent = 'Suggested notes from your screenshots. Review and edit, then Save notes.';
  }
  notes.oninput = syncNotes;
  request.oninput = () => (edited = true);
  syncNotes();
  on(
    '#copyVibeAsk',
    () =>
      copy(request.value, () => {
        if (!b.isConnected) return;
        request.focus();
        request.select();
        status.textContent = 'Clipboard access failed. Copy the selected request yourself.';
      }),
    b
  );
  on(
    '#learnVibe',
    async (btn) => {
      if (!mac || btn.disabled) return;
      const text = request.value.trim();
      if (!text || text.length > 4000) throw Error('Write a request of up to 4,000 characters.');
      if (photoRequestActive()) throw Error('Wait for the current photo request.');
      btn.disabled = true;
      status.textContent = 'Choose screenshots, then review the request on this Mac.';
      const current = () => b.isConnected && $('#sheet').open;
      try {
        const reply = await api('vibeLearn', { prompt: text });
        if (!reply) {
          if (current()) status.textContent = 'Nothing was sent.';
          return;
        }
        if (typeof reply !== 'string') throw Error('No usable notes came back.');
        if (!current()) {
          vibeDraft = reply;
          return toast('Your suggested vibe notes are ready. Open My vibe to review them.', 6500);
        }
        notes.value = reply.slice(0, Creator.vibeLimit);
        syncNotes();
        status.textContent =
          'Suggested notes are above. Review and edit, then Save notes. Cancel keeps your saved notes.';
      } catch (e) {
        if (current()) status.textContent = e.message || 'The request failed. Nothing was saved.';
        else throw e;
      } finally {
        btn.disabled = false;
      }
    },
    b
  );
}

function generatePhoto(p) {
  if (!p || !S.posts.includes(p) || p.kind !== 'photo') throw Error('Open a photo project first.');
  const old = photoSessions.get(p);
  if (photoRequestActive()) throw Error('Wait for the current photo request.');
  if (old?.proposed) throw Error('Finish reviewing your photo edit first.');
  if (old?.dirty)
    return ask(
      'Replace unsaved edits?',
      'A generated photo replaces the working photo in this project. Save a PNG copy first if you want to keep your edits.',
      'Continue',
      () => generateSheet(p),
      true
    );
  generateSheet(p);
}
function generateSheet(p) {
  const refs = [];
  const notes = S.vibe.notes.trim();
  const shapes = Object.entries(Creator.shapes)
    .map(([key, s]) => '<option value="' + key + '">' + esc(s.label) + '</option>')
    .join('');
  const b = sheet(
    'Generate photo',
    '<label class="field"><span>Describe the shot</span><textarea class="edit" id="shotText" rows="3" maxlength="' +
      Creator.shotLimit +
      '" placeholder="Morning on Lake Atitlán from a wooden boat, volcanoes in the haze" autofocus></textarea></label>' +
      '<div class="deskBar"><label>Shape <select class="select" id="shotShape">' +
      shapes +
      '</select></label><label><input type="checkbox" id="useVibe"' +
      (notes ? ' checked' : ' disabled') +
      '> Use my vibe</label></div>' +
      (notes ? '' : '<p class="subtext">Add notes under My vibe to guide the style.</p>') +
      (mac
        ? '<div class="island"><h3>Your photos as references · Optional</h3><p class="helptext">Add up to three of your own photos so the new one fits the place, light and people. Each is sent at up to 1024 pixels.</p>' +
          '<div class="refRow" id="shotRefs"></div><button class="secondary" id="addRef">Add photo</button></div>' +
          '<p class="subtext">A paid OpenAI request sends the prompt and any reference photos. You’ll review it and enter your API key on this Mac. Provider charges and data policies apply.'
        : '<p class="subtext">In the browser, copy the prompt into your chat of choice and attach any photos there. Download the result, then use Choose photo.') +
      ' When you post a realistic generated photo, turn on Instagram’s AI label.</p>',
    [
      cancel,
      ['Copy prompt', () => copy(prompt() + '\n\nUse the ' + shape().label + ' format.')],
      mac
        ? [
            'Review paid request',
            () =>
              runGenerate(p, {
                prompt: prompt(),
                size: shape().size,
                refs: refs.map(photoData),
              }),
            'primary',
          ]
        : ['Mac setup', macGuide, 'primary'],
    ]
  );
  const shape = () => Creator.shapes[$('#shotShape', b).value];
  const prompt = () =>
    Creator.shotPrompt({
      shot: $('#shotText', b).value,
      notes: $('#useVibe', b).checked ? notes : '',
      refs: refs.length,
    });
  function drawRefs() {
    const row = $('#shotRefs', b);
    row.replaceChildren();
    refs.forEach((cv, i) => {
      const k = 96 / Math.max(cv.width, cv.height);
      const chip = make('div', { class: 'refChip' });
      chip.append(photoCanvas(cv, cv.width * k, cv.height * k));
      const remove = make('button', { class: 'mutelink', 'aria-label': 'Remove reference ' + (i + 1) }, 'Remove');
      remove.onclick = () => {
        refs.splice(i, 1);
        drawRefs();
      };
      chip.append(remove);
      row.append(chip);
    });
    $('#addRef', b).disabled = refs.length >= 3;
  }
  on(
    '#addRef',
    async (btn) => {
      if (btn.disabled || refs.length >= 3) return;
      btn.disabled = true;
      try {
        const result = await api('photoOpen');
        if (!result?.png || !b.isConnected) return;
        const cv = await readPhoto('data:image/png;base64,' + result.png);
        const k = Math.min(1, 1024 / Math.max(cv.width, cv.height));
        if (!b.isConnected || refs.length >= 3) return;
        refs.push(k < 1 ? photoCanvas(cv, cv.width * k, cv.height * k) : cv);
      } finally {
        if (b.isConnected) drawRefs();
      }
    },
    b
  );
}
async function runGenerate(p, args) {
  const old = photoSessions.get(p),
    revision = old?.revision;
  if (!S.posts.includes(p)) throw Error('This project was removed. Nothing was sent.');
  if (photoRequestActive()) throw Error('Wait for the current photo request.');
  if (old?.proposed || old?.busy) throw Error('Finish reviewing your photo edit first.');
  if (!old && openPhotos() >= 3) throw Error('Close an open photo in another project first.');
  hideSheet();
  photoJobs.add(p);
  const onScreen = () => studio.post === p && S.area === 'creator' && $('#projectMedia');
  try {
    if (onScreen()) drawPhoto($('#projectMedia'), p);
    const png = await api('photoGenerate', args);
    if (!png) return;
    const cv = await readPhoto('data:image/png;base64,' + png);
    if (!S.posts.includes(p) || photoSessions.get(p) !== old || old?.revision !== revision)
      throw Error(
        'The project changed while generating. The photo was not applied. Check provider charges before retrying.'
      );
    photoJobs.delete(p);
    p.photo = 'AI-generated-' + dayKey() + '.png';
    photoSessions.set(p, { original: cv, size: 1.5, zoom: 0, heal: false, prompt: '' });
    setImage(p, cv, true);
    // The result exists only in memory until it is saved as a PNG.
    photoSessions.get(p).dirty = true;
    save();
    toast(
      onScreen()
        ? 'Generated photo ready. Save a PNG to keep it.'
        : 'Your generated photo is ready in ' + Creator.label(p) + '. Save a PNG to keep it.',
      6500
    );
  } finally {
    photoJobs.delete(p);
    if (onScreen()) drawPhoto($('#projectMedia'), p);
  }
}
