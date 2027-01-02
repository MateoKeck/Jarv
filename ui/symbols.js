'use strict';
// Icons use the same line weight throughout the desktop.
const strokes = {
  search: 'M21 21l-5-5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  sidebar:
    'M4 4h16a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 4 4ZM9 4v16',
  split:
    'M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V6A1.5 1.5 0 0 1 4 4.5ZM12 4.5v15',
  overlap:
    'M8 7.5h12A1.5 1.5 0 0 1 21.5 9v10a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V9A1.5 1.5 0 0 1 8 7.5ZM4 16.5A1.5 1.5 0 0 1 2.5 15V5A1.5 1.5 0 0 1 4 3.5h12A1.5 1.5 0 0 1 17.5 5',
  maximize: 'M4 10V5h5 M20 10V5h-5 M4 14v5h5 M20 14v5h-5',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M6 18L18 6',
  plus: 'M4.5 12h15M12 4.5v15',
  down: 'M6 9l6 6 6-6',
  next: 'M9 6l6 6-6 6',
  check: 'M5 12l4.5 4.5L19 7',
  both: 'M4 8h10v12H4z M10 5V4h10v12h-3',
  folder: 'M3 18V6a2 2 0 0 1 2-2h5l2.5 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  shell:
    'M20 4.5H4A1.5 1.5 0 0 0 2.5 6v12A1.5 1.5 0 0 0 4 19.5h16a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 20 4.5ZM6.5 9.5 9 12l-2.5 2.5M12 15h4',
  notes: 'M6 3h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM15 3v5h5M8 12h8m-8 4h6',
  tasks:
    'M19 13v6a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19V5.5A1.5 1.5 0 0 1 5.5 4h9M8.5 10.5l3.5 3.6L21 5',
  prompts: 'M3 6h6l2 2h10v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM7 3h11M9 13l1.5 1.5L9 16m4.5.2H16',
  bookmark: 'M5.5 20V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v15L12 15.5Z',
  noteadd: 'M12 20H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v6M8 8h7m-7 4h4m6.5 2v7m-3.5-3.5h7',
  picture:
    'M3.5 18V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2ZM7 20l8-9 5.5 6M10 9a1.4 1.4 0 1 0-2.8 0 1.4 1.4 0 0 0 2.8 0Z',
  monitor:
    'M5 4h14a2 2 0 0 1 2 2v10a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 16V6a2 2 0 0 1 2-2ZM12 17.5V21M8 21h8',
  laptop: 'M4.5 16V6a1.5 1.5 0 0 1 1.5-1.5h12A1.5 1.5 0 0 1 19.5 6v10M2 16.5h20l-1.5 3h-17Z',
  world: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3a14 14 0 0 0 0 18 14 14 0 0 0 0-18Z',
  download: 'M4 15v5h16v-5M12 3v11.5M7.5 10l4.5 4.5 4.5-4.5',
  upload: 'M4 15v5h16v-5M12 15V3M7.5 7.5 12 3l4.5 4.5',
  copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4.5 16.5A2 2 0 0 1 3 14.6V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2',
  trash: 'M3 6h18M9 3h6M5.5 6l1 14h11l1-14M10 10v6m4-6v6',
  dictation: 'M15 6v5a3 3 0 0 1-6 0V6a3 3 0 1 1 6 0ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  moon: 'M20.5 14.6A8.7 8.7 0 0 1 9.4 3.5a8.9 8.9 0 1 0 11.1 11.1Z',
  sun: 'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM12 2v2M12 22v-2M2 12h2m18 0h-2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  settings:
    'M9 3h6l.5 2.1 1.8 1 2.1-.4 2.4 4.6-1.6 1.2v1.7l1.6 1.5-2.5 4.4-2.1-.6-1.7 1-.5 2H9l-.5-2-1.7-1-2.1.6-2.5-4.4 1.6-1.5v-1.7l-1.6-1.2 2.4-4.6 2.1.4 1.8-1L9 3ZM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0Z',
  pencil: 'M5 14.5 16 3.5a2.8 2.8 0 0 1 4 4L9 18.5 4 20ZM13.5 6l4 4',
  reset: 'M3.5 10a8.5 8.5 0 1 1 .5 5.2M3 5v5.5h5.5',
  bell: 'M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2.5 7.5h-17C4 16.5 6 15 6 10ZM10 20.5a2.2 2.2 0 0 0 4 0',
  timer: 'M20.5 13.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0ZM9.5 2h5M12 5V2m6 5 2-2m-8 8.5 3.5-3.5',
  page: 'M5 3h14v18H5zM8.5 7h7M8.5 11h7m-7 4h4',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-8h.01',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 20a8 6 0 0 1 16 0',
  code: 'm7.5 7-5 5 5 5M16.5 7l5 5-5 5M14 4 10 20',
  layers: 'M2 8l10-5 10 5-10 5zM2 12.7l10 5 10-5M2 17l10 5 10-5',
  box: 'M12 2.5l9 5.2v8.6l-9 5.2-9-5.2V7.7ZM12 12.8v8.7M3 7.7l9 5.1 9-5.1',
  audio: 'M3.5 10v4M7.5 6v12M12 3v18M16.5 7v10M20.5 9v6',
  chart: 'M5 18l4-13M10 18l3-9M15 18l5-15',
  target: 'M20.5 12a8.5 8.5 0 1 0-17 0 8.5 8.5 0 0 0 17 0ZM16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z',
  headphones: 'M4 16v-4a8 8 0 1 1 16 0v4m-16 2v-4h4v6H6a2 2 0 0 1-2-2Zm16 0v-4h-4v6h2a2 2 0 0 0 2-2Z',
  command: 'M9 7v10a3 3 0 1 1-3-3h12a3 3 0 1 1-3 3V7a3 3 0 1 1 3 3H6a3 3 0 1 1 3-3Z',
  shield: 'M12 2.5l8 3v6q0 6-8 10-8-4-8-10v-6ZM8.5 12l2.5 2.5 5-5',
  resize: 'M7 19 19 7m-6 12 6-6',
  sample: 'm9 7.5 7 4.5-7 4.5zM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
};
const fills = {
  studio:
    '<path d="M4 11a8 8 0 0 1 16 0H4Zm-3 1.7 11 2.5 11-2.5v2.6l-11 2.6-11-2.6Z"/><path opacity=".74" d="M1 17l11 2.5L23 17v2.2l-11 2.6-11-2.6Z"/>',
  more: '<circle cx="4.8" cy="12" r="1.55"/><circle cx="12" cy="12" r="1.55"/><circle cx="19.2" cy="12" r="1.55"/>',
  play: '<path stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M7 5.5 18 12 7 18.5Z"/>',
  pause:
    '<rect x="5" y="5" width="5" height="14" rx="1.2"/><rect x="14" y="5" width="5" height="14" rx="1.2"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  claude:
    '<path fill="#e99879" d="m8.9 1.6 2 .1 1 7.6L14.8.6l1.8.5-.3 1.9-2.6 6.8 5.8-6.6 1.8 1.3-6.5 6.6 7.8-2.5.9 2-8.2 2.1 7.5 1.6-.7 2.1-8-2.2 5.8 5.3-1.7 1.4-5.3-6.2 1.6 8.3-2.1.4-.6-8.6-2.6 8-2.4-1.1 3.4-7.4-6.6 5.4-1.2-1.8 6.9-5-8.4 1.2-.5-2.3 9-.5L1.1 8l1.1-1.9 7.6 4.1-5.4-7L6 2l4.5 7.4Z"/>',
};
function ico(id) {
  if (id === 'coderabbit')
    return '<svg aria-hidden="true" focusable="false" class="ico" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="6.4" fill="#fc6839"/><path d="M5.4 11.6l4.2 4.2L18 7.4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (id === 'codex') return '<img alt="" draggable="false" class="ico cloud" src="assets/codex.svg">';
  const content =
    fills[id] ||
    '<path d="' +
      (strokes[id] || strokes.box) +
      '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';
  return (
    '<svg aria-hidden="true" focusable="false" class="ico" viewBox="0 0 24 24" fill="currentColor">' +
    content +
    '</svg>'
  );
}
function heroIcon(id) {
  if (id === 'claude')
    return '<svg class="hero-icon pixel" viewBox="0 0 20 14" aria-hidden="true" shape-rendering="crispEdges"><path fill="#f29978" d="M2 1h16v4h2v2h-2v3h-2v3h-1v-3h-1v3h-1v-3H7v3H6v-3H5v3H4v-3H2V7H0V5h2Z"/><path fill="#30222b" d="M5 4h1v2H5zM14 4h1v2h-1z"/></svg>';
  if (id === 'codex') return '<img class="hero-icon" alt="" draggable="false" src="assets/codex.svg">';
  return ico(id);
}
// Escaping is only for text nodes / quoted attributes. User content is never evaluated.
function esc(x) {
  return String(x).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}
const palettes = ['studio', 'audio', 'chart', 'layers', 'box', 'target', 'code', 'page'];
function chip(i) {
  return '<span class="chip hue' + i + '">' + ico(palettes[i]) + '</span>';
}
function iconbtn(id, label, cls = '') {
  return (
    '<button type="button" class="iconbutton ' +
    cls +
    '" aria-label="' +
    esc(label) +
    '" title="' +
    esc(label) +
    '">' +
    ico(id) +
    '</button>'
  );
}

Object.assign(strokes, {
  market: 'M4 18v2m5-5v5m6-6v6m5-10v10M3 13l6-6 5 2 7-6',
  creator:
    'M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5Zm4 5.3v6.4l5.2-3.2Z',
  pulls:
    'M6 7v10m12 0V9a3 3 0 0 0-3-3h-3m2-2-2 2 2 2M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  atom: 'M13.2 12a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 1 1 2.4 0ZM4.5 4.5a10.6 5 45 1 1 15 15 10.6 5 45 0 1-15-15Zm15 0a10.6 5-45 1 1-15 15 10.6 5-45 0 1 15-15Z',
  pulse: 'M2 12h5l3.5-9 4 18 3-9H22',
  activity:
    'M12 1.8a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 1 1 0-6.4ZM5 15a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 1 1 5 15Zm14 0a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 1 1 0-6.4ZM12 8.2V12H5v3m7-3h7v3',
  floor:
    'M8 3.5h8A1.5 1.5 0 0 1 17.5 5v4.5h-11V5A1.5 1.5 0 0 1 8 3.5ZM12 9.5V12M2.5 12h19M5 12v8.5m14-8.5v8.5M9 17h6',
  bolt: 'M14.5 2 4 14h7l-1.5 8L20 10h-7z',
  trail: 'M3 18h10a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7m2 2.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 1 0 0 4.5Z',
  weights: 'M9 4 4 9 2 7l5-5Zm2 2-5 5-2-2 5-5Zm2 12 5-5 2 2-5 5Zm2 2 5-5 2 2-5 5ZM8.5 8.5l7 7',
  fire: 'M15 8c-2-1-3-4-3-6-2 2-7.5 8-7.5 13a7.5 7.5 0 0 0 15 0c0-3-1-6-4-9L15 8ZM12 21.5c-3 0-4-3.7 0-8 4.4 4.3 3 8 0 8Z',
  step: 'M8 16H4c0-4-1.7-8 1.5-10.3 2.4-1.2 4.3 1.7 4.4 3.7.1 2.2-1.9 3.3-1.9 6.6Zm-4 2h4v1a2 2 0 1 1-4 0Zm12-6h4c0-4 1.7-8-1.5-10.3-2.4-1.2-4.3 1.7-4.4 3.7-.1 2.2 1.9 3.3 1.9 6.6Zm0 2h4v1a2 2 0 0 1-4 0Z',
  calendar: 'M3.5 5.5h17v15h-17zM7 3v5m10-5v5M3.5 10h17M8 14h1m4 0h1',
  grid: 'M3 3h7.5v7.5H3zm10.5 0H21v7.5h-7.5zM3 13.5h7.5V21H3zm10.5 0H21V21h-7.5z',
  prev: 'M15 6l-6 6 6 6',
  volume: 'M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m-5 0 5-5',
  phone: 'M7.5 2h9Q18 2 18 3.5v17q0 1.5-1.5 1.5h-9Q6 22 6 20.5v-17Q6 2 7.5 2ZM10 5h4m-3 14h2',
  connection:
    'M9.2 14.8c2 2 4.8 1.3 6.4-.2l4.6-4.6a4.3 4.3 0 0 0-6.1-6.1l-2.2 2.2m2.9 3.1c-2-2-4.8-1.3-6.4.2L3.8 14a4.3 4.3 0 0 0 6.1 6.1l2.2-2.2',
  receipt: 'M6 3H3v18h3m12-18h3v18h-3M8 8h8m-8 4h8m-8 4h5',
  swap: 'M4 8h16l-4-4M20 16H4l4 4',
  keys: 'M2 5h20v14H2zM6 9h.5m3.5 0h.5m3.5 0h.5m3 0h.5M9 15h6',
  chat: 'M3 20V6q0-2 2-2h14q2 0 2 2v10q0 2-2 2H8z M8 10h8',
  lock: 'M5 11h14v10H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
});
strokes.aux = strokes.shell;
