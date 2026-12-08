import './style.css';
import { drawFrame, recordVideo, sceneSeconds, type Scene } from './render';
import {
  buildBrief, briefToText, defaultMove, moveItem, MOVE_KEYS, MOVES, ROOM_KEYS, ROOMS, tourOrder,
  type Move, type Room, type Shot,
} from './shots';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const MAX_SHOTS = 12;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SAMPLES = [1, 2, 3, 4, 5, 6].map((n) => `listing-0${n}.jpg`);

type Tag = { by: 'ai'; score: number } | { by: 'you' } | null;
interface Media { url: string; bitmap: ImageBitmap; tag: Tag }

let shots: Shot[] = [];
const media = new Map<string, Media>();
const images = new Map<string, ImageBitmap>();
let previewTime = 0;
let playing = false;
let renderAbort: AbortController | null = null;
let resultUrl = '';

const list = $<HTMLOListElement>('list');
const canvas = $<HTMLCanvasElement>('preview');
const ctx = canvas.getContext('2d')!;
const scrub = $<HTMLInputElement>('scrub');
const title = $<HTMLInputElement>('title');
const pace = $<HTMLSelectElement>('pace');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const scene = (): Scene => ({
  title: title.value.trim(),
  shots,
  images,
  timing: { shotSeconds: Number(pace.value), fadeSeconds: 0.8 },
});

const announce = (msg: string) => { $('live').textContent = msg; };
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- Adding photos ---------------------------------------------------------

async function addFiles(files: File[]) {
  const ok = files.filter((f) => TYPES.includes(f.type));
  const room = MAX_SHOTS - shots.length;
  const take = ok.slice(0, Math.max(0, room));
  const skipped = files.length - take.length;
  for (const file of take) {
    try {
      let bitmap = await createImageBitmap(file);
      if (bitmap.width > 1920) {
        const resized = await createImageBitmap(bitmap, { resizeWidth: 1920, resizeHeight: Math.round((bitmap.height * 1920) / bitmap.width), resizeQuality: 'high' });
        bitmap.close();
        bitmap = resized;
      }
      const id = crypto.randomUUID();
      media.set(id, { url: URL.createObjectURL(file), bitmap, tag: null });
      images.set(id, bitmap);
      shots.push({ id, name: file.name, room: 'other', move: defaultMove('other'), caption: '' });
    } catch {
      announce(`Could not read ${file.name}.`);
    }
  }
  if (previewTime === 0) previewTime = 1.5; // poster frame past the fade-in
  if (skipped > 0) announce(`${skipped} file${skipped > 1 ? 's' : ''} skipped: only JPG, PNG or WebP, up to ${MAX_SHOTS} photos.`);
  else announce(`${take.length} photo${take.length === 1 ? '' : 's'} added.`);
  changed();
}

async function loadSamples() {
  const btn = $<HTMLButtonElement>('samples');
  btn.disabled = true;
  try {
    const files = await Promise.all(SAMPLES.map(async (name) => {
      const res = await fetch(`./samples/${name}`);
      if (!res.ok) throw new Error(name);
      return new File([await res.blob()], name, { type: 'image/jpeg' });
    }));
    clearAll();
    await addFiles(files);
  } catch {
    announce('Could not load the sample photos. Check your connection and try again.');
  } finally {
    btn.disabled = false;
  }
}

function clearAll() {
  for (const m of media.values()) { URL.revokeObjectURL(m.url); m.bitmap.close(); }
  media.clear();
  images.clear();
  shots = [];
}

const drop = $('drop');
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = '';
});
drop.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  addFiles([...(e.dataTransfer?.files ?? [])]);
});
$('samples').addEventListener('click', loadSamples);

// ---- Shot list -------------------------------------------------------------

function tagBadge(tag: Tag) {
  if (!tag) return '<span class="badge">Not tagged</span>';
  if (tag.by === 'you') return '<span class="badge">Set by you</span>';
  return `<span class="badge badge-ai">AI · ${Math.round(tag.score * 100)}%</span>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const options = <K extends string>(keys: readonly K[], label: (k: K) => string, selected: K) =>
  keys.map((k) => `<option value="${k}"${k === selected ? ' selected' : ''}>${label(k)}</option>`).join('');

function renderList(focus?: { id: string; part: string }) {
  const n = shots.length;
  list.innerHTML = shots.map((s, i) => `
    <li class="card" draggable="true" data-id="${s.id}">
      <button type="button" class="handle" data-act="handle" aria-label="Shot ${i + 1} of ${n}: ${esc(s.name)}. Press up or down arrow to move." aria-describedby="reorder-help">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9 5h2v2H9zm4 0h2v2h-2zM9 11h2v2H9zm4 0h2v2h-2zm-4 6h2v2H9zm4 0h2v2h-2z"/></svg>
        <span class="num">${i + 1}</span>
      </button>
      <img src="${media.get(s.id)!.url}" alt="" width="160" height="107" draggable="false" />
      <div class="fields">
        <div class="meta"><span class="name">${esc(s.name)}</span>${tagBadge(media.get(s.id)!.tag)}</div>
        <div class="pair">
          <label class="field"><span>Room</span>
            <select data-act="room">${options(ROOM_KEYS, (k) => ROOMS[k].label, s.room)}</select></label>
          <label class="field"><span>Camera move</span>
            <select data-act="move">${options(MOVE_KEYS, (k) => MOVES[k].label, s.move)}</select></label>
        </div>
        <label class="field"><span>Caption</span>
          <input type="text" data-act="caption" maxlength="48" value="${esc(s.caption)}" placeholder="${esc(ROOMS[s.room].caption)}" /></label>
      </div>
      <div class="tools">
        <button type="button" class="btn btn-icon" data-act="up" aria-label="Move shot ${i + 1} up"${i === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="btn btn-icon" data-act="down" aria-label="Move shot ${i + 1} down"${i === n - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="btn btn-icon" data-act="remove" aria-label="Remove shot ${i + 1}">✕</button>
      </div>
    </li>`).join('');
  if (focus) list.querySelector<HTMLElement>(`[data-id="${focus.id}"] [data-act="${focus.part}"]`)?.focus();
}

const indexOf = (el: Element) => shots.findIndex((s) => s.id === el.closest<HTMLElement>('.card')?.dataset.id);

function reorder(from: number, to: number, part = 'handle') {
  if (to < 0 || to >= shots.length || from === to) return;
  const id = shots[from].id;
  shots = moveItem(shots, from, to);
  changed({ id, part });
  announce(`${shots[to].name} moved to position ${to + 1} of ${shots.length}.`);
}

list.addEventListener('click', (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
  if (!btn) return;
  const i = indexOf(btn);
  const act = btn.dataset.act;
  if (act === 'up') reorder(i, i - 1, i - 1 === 0 ? 'down' : 'up');
  if (act === 'down') reorder(i, i + 1, i + 1 === shots.length - 1 ? 'up' : 'down');
  if (act === 'remove') {
    const [gone] = shots.splice(i, 1);
    const m = media.get(gone.id)!;
    URL.revokeObjectURL(m.url);
    m.bitmap.close();
    media.delete(gone.id);
    images.delete(gone.id);
    const next = shots[Math.min(i, shots.length - 1)];
    changed(next ? { id: next.id, part: 'remove' } : undefined);
    if (!next) $('shots-heading').focus();
    announce(`${gone.name} removed.`);
  }
});

list.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (el.dataset.act !== 'handle' || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const i = indexOf(el);
  reorder(i, e.key === 'ArrowUp' ? i - 1 : i + 1);
});

list.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  const shot = shots[indexOf(el)];
  if (!shot) return;
  if (el.dataset.act === 'room') {
    const wasDefault = !shot.caption || shot.caption === ROOMS[shot.room].caption;
    shot.room = el.value as Room;
    shot.move = defaultMove(shot.room);
    if (wasDefault) shot.caption = ROOMS[shot.room].caption;
    media.get(shot.id)!.tag = { by: 'you' };
    changed({ id: shot.id, part: 'room' });
  }
  if (el.dataset.act === 'move') { shot.move = el.value as Move; refreshOutputs(); }
});

list.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.act !== 'caption') return;
  shots[indexOf(el)].caption = el.value;
  refreshOutputs();
});

// Pointer drag-and-drop reordering (keyboard and ↑/↓ buttons cover touch and keyboard users).
let dragFrom = -1;
list.addEventListener('dragstart', (e) => {
  const card = (e.target as Element).closest<HTMLElement>('.card');
  if (!card || (e.target as Element).matches('input, select')) return;
  dragFrom = indexOf(card);
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', card.dataset.id!);
  card.classList.add('dragging');
});
list.addEventListener('dragover', (e) => {
  if (dragFrom < 0) return;
  e.preventDefault();
  const card = (e.target as Element).closest<HTMLElement>('.card');
  list.querySelectorAll('.drop-before, .drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
});
list.addEventListener('drop', (e) => {
  if (dragFrom < 0) return;
  e.preventDefault();
  const card = (e.target as Element).closest<HTMLElement>('.card');
  if (card) {
    let to = indexOf(card) + (card.classList.contains('drop-after') ? 1 : 0);
    if (to > dragFrom) to -= 1;
    reorder(dragFrom, to);
  }
});
list.addEventListener('dragend', () => {
  dragFrom = -1;
  list.querySelectorAll('.dragging, .drop-before, .drop-after').forEach((c) => c.classList.remove('dragging', 'drop-before', 'drop-after'));
});

$('tour').addEventListener('click', () => {
  shots = tourOrder(shots);
  changed();
  announce('Shots sorted into tour order.');
});

// ---- AI tagging ------------------------------------------------------------

$('tag').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('tag');
  const status = $('tag-status');
  const bar = $<HTMLProgressElement>('tag-progress');
  const text = $('tag-text');
  btn.disabled = true;
  status.hidden = false;
  bar.value = 0;
  text.textContent = 'Loading the AI model (about 90 MB, first time only)…';
  try {
    const { loadTagger, tagImage } = await import('./tagger');
    await loadTagger((f) => {
      bar.value = f;
      text.textContent = `Downloading the AI model… ${Math.round(f * 100)}% (first time only)`;
    });
    const batch = shots.slice();
    for (const [i, shot] of batch.entries()) {
      text.textContent = `Tagging photo ${i + 1} of ${batch.length}…`;
      bar.value = i / batch.length;
      const m = media.get(shot.id);
      if (!m || m.tag?.by === 'you') continue; // never overwrite a manual choice
      const { room, score } = await tagImage(m.url);
      const wasDefault = !shot.caption || shot.caption === ROOMS[shot.room].caption;
      shot.room = room;
      shot.move = defaultMove(room);
      if (wasDefault) shot.caption = ROOMS[room].caption;
      m.tag = { by: 'ai', score };
    }
    bar.value = 1;
    text.textContent = `Tagged ${batch.length} photo${batch.length === 1 ? '' : 's'}. Check each room and change any that look wrong.`;
    announce(text.textContent);
    changed();
  } catch (err) {
    console.warn(err);
    text.textContent = 'The AI model could not load (are you offline?). You can still set each room by hand, or try again.';
    announce(text.textContent);
  } finally {
    btn.disabled = shots.length === 0;
  }
});

// ---- Preview ---------------------------------------------------------------

function drawPreview() {
  const total = sceneSeconds(scene());
  previewTime = Math.min(previewTime, total);
  drawFrame(ctx, scene(), previewTime);
  scrub.max = String(total);
  scrub.value = String(previewTime);
  $('time').textContent = `${fmt(previewTime)} / ${fmt(total)}`;
}

function setPlaying(on: boolean) {
  playing = on;
  $('play').setAttribute('aria-label', on ? 'Pause preview' : 'Play preview');
  $('play-icon').setAttribute('d', on ? 'M7 5h4v14H7zm6 0h4v14h-4z' : 'M8 5v14l11-7z');
  if (!on) return;
  const total = sceneSeconds(scene());
  if (previewTime >= total - 0.05) previewTime = 0;
  let last = performance.now();
  const tick = (now: number) => {
    if (!playing) return;
    previewTime += (now - last) / 1000;
    last = now;
    if (previewTime >= sceneSeconds(scene())) { previewTime = sceneSeconds(scene()); drawPreview(); setPlaying(false); return; }
    drawPreview();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

$('play').addEventListener('click', () => setPlaying(!playing));
scrub.addEventListener('input', () => { previewTime = Number(scrub.value); drawPreview(); });
pace.addEventListener('change', refreshOutputs);
title.addEventListener('input', refreshOutputs);

// ---- Render ----------------------------------------------------------------

$('render').addEventListener('click', async () => {
  setPlaying(false);
  const status = $('render-status');
  const bar = $<HTMLProgressElement>('render-progress');
  const text = $('render-text');
  const total = sceneSeconds(scene());
  renderAbort = new AbortController();
  status.hidden = false;
  $('result').hidden = true;
  $('cancel').hidden = false;
  setBusy(true);
  try {
    const blob = await recordVideo(scene(), (f) => {
      bar.value = f;
      previewTime = f * total;
      drawPreview(); // mirror the render on the visible preview
      text.textContent = `Rendering in real time… ${fmt(f * total)} of ${fmt(total)}. Keep this tab open.`;
    }, renderAbort.signal);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    const video = $<HTMLVideoElement>('result-video');
    video.src = resultUrl;
    const a = $<HTMLAnchorElement>('download');
    a.href = resultUrl;
    a.download = `${slug(title.value) || 'listing'}-tour.webm`;
    $('result').hidden = false;
    text.textContent = `Done: ${fmt(total)} at 1280×720, ${(blob.size / 1e6).toFixed(1)} MB.`;
    previewTime = Math.min(1.5, total); // back to the poster frame
    drawPreview();
    a.focus();
  } catch (err) {
    text.textContent = (err as Error).name === 'AbortError' ? 'Render cancelled.' : (err as Error).message;
  } finally {
    announce(text.textContent ?? '');
    $('cancel').hidden = true;
    renderAbort = null;
    setBusy(false);
  }
});
$('cancel').addEventListener('click', () => renderAbort?.abort());

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function setBusy(busy: boolean) {
  for (const id of ['render', 'samples', 'tag', 'tour', 'play']) $<HTMLButtonElement>(id).disabled = busy || (id !== 'samples' && !shots.length);
  $<HTMLInputElement>('file').disabled = busy;
  list.inert = busy;
}

// ---- Brief -----------------------------------------------------------------

const brief = () => buildBrief(title.value, shots, scene().timing);

function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('brief-json').addEventListener('click', () => save(`${slug(title.value) || 'listing'}-shot-brief.json`, 'application/json', JSON.stringify(brief(), null, 2)));
$('brief-txt').addEventListener('click', () => save(`${slug(title.value) || 'listing'}-shot-brief.txt`, 'text/plain', briefToText(brief())));
$('brief-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(briefToText(brief()));
    announce('Shot brief copied to the clipboard.');
    $('brief-copy').textContent = 'Copied';
    setTimeout(() => { $('brief-copy').textContent = 'Copy text'; }, 1500);
  } catch {
    announce('Copy failed. Use Download .txt instead.');
  }
});

// ---- Sync ------------------------------------------------------------------

function refreshOutputs() {
  drawPreview();
  $('brief-text').textContent = shots.length ? briefToText(brief()) : 'Add photos to build the brief.';
}

function changed(focus?: { id: string; part: string }) {
  renderList(focus);
  const n = shots.length;
  $('count').textContent = n ? `(${n})` : '';
  $('empty').hidden = n > 0;
  $('reorder-help').hidden = n < 2;
  for (const id of ['tag', 'tour', 'play', 'render', 'brief-json', 'brief-txt', 'brief-copy']) $<HTMLButtonElement>(id).disabled = !n;
  scrub.disabled = !n;
  if (!n) setPlaying(false);
  refreshOutputs();
}

reducedMotion.addEventListener('change', () => reducedMotion.matches && setPlaying(false));
changed();
