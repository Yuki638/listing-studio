import '@fontsource-variable/bodoni-moda/wght.css';
import '@fontsource-variable/bodoni-moda/wght-italic.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource-variable/martian-mono/wght.css';
import './style.css';
import { drawFrame, fontsReady, H, recordVideo, sceneSeconds, W, type Scene } from './render';
import {
  buildBrief, briefToText, cameraRect, defaultMove, moveItem, MOVE_KEYS, MOVES, ROOM_KEYS, ROOMS, tourOrder,
  type Move, type Room, type Shot,
} from './shots';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const MAX_SHOTS = 12;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SAMPLES = [1, 2, 3, 4, 5, 6].map((n) => `listing-0${n}.jpg`);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

type Tag = { by: 'ai'; score: number } | { by: 'you' } | null;
interface Media { url: string; bitmap: ImageBitmap; tag: Tag }

let shots: Shot[] = [];
const media = new Map<string, Media>();
const images = new Map<string, ImageBitmap>();
let selected = '';
let mode: 'print' | 'film' = 'print';
let previewTime = 0;
let playing = false;
let renderAbort: AbortController | null = null;
let resultUrl = '';
const fresh = new Set<string>(); // frames still developing

const list = $<HTMLOListElement>('list');
const canvas = $<HTMLCanvasElement>('preview');
const ctx = canvas.getContext('2d')!;
const pathSvg = document.getElementById('path') as unknown as SVGSVGElement;
const scrub = $<HTMLInputElement>('scrub');
const title = $<HTMLInputElement>('title');

const pace = () => Number(document.querySelector<HTMLInputElement>('input[name=pace]:checked')!.value);
const scene = (): Scene => ({ title: title.value.trim(), shots, images, timing: { shotSeconds: pace(), fadeSeconds: 0.8 } });
const total = () => sceneSeconds(scene());
const announce = (msg: string) => { $('live').textContent = msg; };
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pad = (n: number) => String(n).padStart(2, '0');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const current = () => shots.find((s) => s.id === selected);
const motionOK = () => !reducedMotion.matches;

// ---- Camera-move glyphs: the start and end crop drawn on a tiny 3:2 print ----

function moveGlyph(move: Move, w = 54, h = 36) {
  const r0 = cameraRect(move, 0, 3 / 2);
  const r1 = cameraRect(move, 1, 3 / 2);
  const box = (r: typeof r0, cls: string) =>
    `<rect class="${cls}" x="${(r.x * w).toFixed(1)}" y="${(r.y * h).toFixed(1)}" width="${(r.w * w).toFixed(1)}" height="${(r.h * h).toFixed(1)}" />`;
  const c0 = [(r0.x + r0.w / 2) * w, (r0.y + r0.h / 2) * h];
  const c1 = [(r1.x + r1.w / 2) * w, (r1.y + r1.h / 2) * h];
  const arrow = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 2
    ? `<path class="g-arrow" d="M${c0[0].toFixed(1)} ${c0[1].toFixed(1)} L${c1[0].toFixed(1)} ${c1[1].toFixed(1)}" />`
    : '';
  return `<svg class="glyph" viewBox="-1 -1 ${w + 2} ${h + 2}" width="${w}" height="${h}" aria-hidden="true"><rect class="g-paper" x="0" y="0" width="${w}" height="${h}" />${box(r0, 'g-start')}${box(r1, 'g-end')}${arrow}</svg>`;
}

// ---- Adding prints -----------------------------------------------------------

async function addFiles(files: File[]) {
  const ok = files.filter((f) => TYPES.includes(f.type));
  const take = ok.slice(0, Math.max(0, MAX_SHOTS - shots.length));
  const skipped = files.length - take.length;
  const added: string[] = [];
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
      added.push(id);
      if (motionOK()) fresh.add(id);
    } catch {
      announce(`Could not read ${file.name}.`);
    }
  }
  if (added.length) {
    if (!selected) selected = added[0];
    mode = 'print';
    previewTime = Math.min(1.5, total());
    document.body.classList.add('has-roll');
    $('bench').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
    $('bench').focus({ preventScroll: true });
    if (motionOK()) $('screen').classList.add('developing');
    setTimeout(() => { added.forEach((id) => fresh.delete(id)); $('screen').classList.remove('developing'); }, 2600);
  }
  announce(skipped > 0
    ? `${added.length} added. ${skipped} skipped: only JPG, PNG or WebP, up to ${MAX_SHOTS} photos.`
    : `${added.length} print${added.length === 1 ? '' : 's'} developed. Next: read the rooms with AI.`);
  changed({ animatePath: true });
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
    announce('Could not load the sample roll. Check your connection and try again.');
  } finally {
    btn.disabled = false;
  }
}

function clearAll() {
  for (const m of media.values()) { URL.revokeObjectURL(m.url); m.bitmap.close(); }
  media.clear();
  images.clear();
  shots = [];
  selected = '';
}

const drop = $('drop');
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = '';
});
for (const zone of [drop, $('bench')]) {
  zone.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    drop.classList.add('over');
  });
  zone.addEventListener('dragleave', () => drop.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    drop.classList.remove('over');
    addFiles([...e.dataTransfer.files]);
  });
}
$('samples').addEventListener('click', loadSamples);

// ---- The strip ---------------------------------------------------------------

const RING = '<svg class="ring" viewBox="0 0 200 140" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M104 7C52 5 9 22 7 66c-2 44 44 66 97 66 52 0 90-20 89-63C192 27 152 6 92 10"/></svg>';

function edge(s: Shot, i: number) {
  const tag = media.get(s.id)?.tag;
  const read = tag?.by === 'ai' ? `CLIP ${Math.round(tag.score * 100)}` : tag?.by === 'you' ? 'MARKED' : 'UNREAD';
  return { top: `LS-01 ▸ ${pad(i + 1)}  ${ROOMS[s.room].label.toUpperCase()}`, bottom: `${pace().toFixed(1)}S  ${read}` };
}

function renderStrip(focusId?: string) {
  const n = shots.length;
  list.innerHTML = shots.map((s, i) => {
    const e = edge(s, i);
    const sel = s.id === selected;
    return `<li class="frame-li" draggable="true" data-id="${s.id}">
      <button type="button" class="frame${sel ? ' is-selected' : ''}${fresh.has(s.id) ? ' developing' : ''}" style="--i:${i}"
        aria-current="${sel}" aria-label="Shot ${i + 1} of ${n}: ${esc(ROOMS[s.room].label)}, ${esc(s.caption || ROOMS[s.room].caption)}" aria-describedby="reorder-help">
        <span class="edge edge-top" aria-hidden="true">${esc(e.top)}</span>
        <img src="${media.get(s.id)!.url}" alt="" width="180" height="120" draggable="false" />
        <span class="edge edge-bottom" aria-hidden="true">${esc(e.bottom)}</span>
        ${sel ? RING : ''}
      </button></li>`;
  }).join('');
  if (focusId) list.querySelector<HTMLElement>(`[data-id="${focusId}"] .frame`)?.focus({ preventScroll: true });
  // Bring the selected frame into view along the strip only; the page itself never jumps.
  const sel = list.querySelector('.is-selected');
  const strip = list.parentElement!;
  if (sel) {
    const r = sel.getBoundingClientRect();
    const c = strip.getBoundingClientRect();
    if (r.left < c.left) strip.scrollLeft += r.left - c.left - 16;
    else if (r.right > c.right) strip.scrollLeft += r.right - c.right + 16;
  }
}

const indexOf = (el: Element) => shots.findIndex((s) => s.id === el.closest<HTMLElement>('[data-id]')?.dataset.id);

function select(id: string, focus = false) {
  if (!id) return;
  selected = id;
  setPlaying(false);
  mode = 'print';
  renderStrip(focus ? id : undefined);
  renderCard();
  drawScreen(true);
}

function reorder(from: number, to: number, focus = true) {
  if (to < 0 || to >= shots.length || from === to) return;
  const id = shots[from].id;
  shots = moveItem(shots, from, to);
  selected = id;
  changed({ focusId: focus ? id : undefined });
  announce(`Shot moved to position ${to + 1} of ${shots.length}.`);
}

list.addEventListener('click', (e) => {
  const li = (e.target as Element).closest<HTMLElement>('[data-id]');
  if (li) select(li.dataset.id!, true);
});

list.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (!el.classList.contains('frame') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  const i = indexOf(el);
  const to = e.key === 'ArrowLeft' ? i - 1 : i + 1;
  if (e.altKey) reorder(i, to);
  else if (shots[to]) select(shots[to].id, true);
});

// Mouse drag-and-drop along the strip; buttons and Alt+arrows cover keyboard and touch.
let dragFrom = -1;
const clearMarks = () => list.querySelectorAll('.drop-before, .drop-after, .dragging').forEach((c) => c.classList.remove('drop-before', 'drop-after', 'dragging'));
list.addEventListener('dragstart', (e) => {
  const li = (e.target as Element).closest<HTMLElement>('[data-id]');
  if (!li) return;
  dragFrom = indexOf(li);
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', li.dataset.id!);
  li.classList.add('dragging');
});
list.addEventListener('dragover', (e) => {
  if (dragFrom < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const li = (e.target as Element).closest<HTMLElement>('[data-id]');
  list.querySelectorAll('.drop-before, .drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
  if (!li) return;
  const r = li.getBoundingClientRect();
  li.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-before' : 'drop-after');
});
list.addEventListener('drop', (e) => {
  if (dragFrom < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const li = (e.target as Element).closest<HTMLElement>('[data-id]');
  if (li) {
    let to = indexOf(li) + (li.classList.contains('drop-after') ? 1 : 0);
    if (to > dragFrom) to -= 1;
    reorder(dragFrom, to, false);
  }
});
list.addEventListener('dragend', () => { dragFrom = -1; clearMarks(); });

$('tour').addEventListener('click', () => {
  shots = tourOrder(shots);
  changed();
  announce('Cut into tour order: outside first, then living spaces, bedrooms, bathrooms and outdoor space.');
});

// ---- Shot card ----------------------------------------------------------------

const roomSelect = $<HTMLSelectElement>('card-room');
roomSelect.innerHTML = ROOM_KEYS.map((k) => `<option value="${k}">${ROOMS[k].label}</option>`).join('');
$('card-moves').innerHTML = MOVE_KEYS.map((k) => `
  <label class="move"><input type="radio" name="move" value="${k}" />
    <span class="move-face">${moveGlyph(k)}<span>${MOVES[k].label}</span></span></label>`).join('');
const caption = $<HTMLInputElement>('card-caption');

function renderCard() {
  const s = current();
  const i = shots.findIndex((x) => x.id === selected);
  $('card').classList.toggle('is-empty', !s);
  for (const el of $('card-fields').querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')) el.disabled = !s;
  if (!s) {
    $('card-num').textContent = 'No print selected';
    $('card-title').textContent = 'The shot card';
    $('card-ai').textContent = 'Select a frame on the strip to mark its room, camera move and caption.';
    return;
  }
  $('card-num').textContent = `Shot ${pad(i + 1)} of ${pad(shots.length)} · ${s.name}`;
  $('card-title').textContent = ROOMS[s.room].label;
  const tag = media.get(s.id)!.tag;
  $('card-ai').innerHTML = !tag
    ? 'Not read yet. Use <em>Read rooms with AI</em>, or pick the room.'
    : tag.by === 'you'
      ? 'Marked by you.'
      : `CLIP read it as ${esc(ROOMS[s.room].label.toLowerCase())}, ${Math.round(tag.score * 100)}% sure. <span class="meter" style="--v:${tag.score}" aria-hidden="true"></span>`;
  roomSelect.value = s.room;
  document.querySelector<HTMLInputElement>(`input[name=move][value="${s.move}"]`)!.checked = true;
  if (document.activeElement !== caption) caption.value = s.caption;
  caption.placeholder = ROOMS[s.room].caption;
  ($('earlier') as HTMLButtonElement).disabled = i === 0;
  ($('later') as HTMLButtonElement).disabled = i === shots.length - 1;
}

roomSelect.addEventListener('change', () => {
  const s = current();
  if (!s) return;
  const wasDefault = !s.caption || s.caption === ROOMS[s.room].caption;
  s.room = roomSelect.value as Room;
  s.move = defaultMove(s.room);
  if (wasDefault) s.caption = ROOMS[s.room].caption;
  media.get(s.id)!.tag = { by: 'you' };
  changed({ animatePath: true });
});
$('card-moves').addEventListener('change', (e) => {
  const s = current();
  if (!s) return;
  s.move = (e.target as HTMLInputElement).value as Move;
  mode = 'print';
  changed({ animatePath: true, keepStrip: true });
});
caption.addEventListener('input', () => {
  const s = current();
  if (!s) return;
  s.caption = caption.value;
  changed({ keepStrip: true });
});
$('earlier').addEventListener('click', () => { const i = shots.findIndex((s) => s.id === selected); reorder(i, i - 1, false); });
$('later').addEventListener('click', () => { const i = shots.findIndex((s) => s.id === selected); reorder(i, i + 1, false); });
$('remove').addEventListener('click', () => {
  const i = shots.findIndex((s) => s.id === selected);
  if (i < 0) return;
  const [gone] = shots.splice(i, 1);
  const m = media.get(gone.id)!;
  URL.revokeObjectURL(m.url);
  m.bitmap.close();
  media.delete(gone.id);
  images.delete(gone.id);
  selected = shots[Math.min(i, shots.length - 1)]?.id ?? '';
  changed({ focusId: selected || undefined });
  if (!selected) { document.body.classList.remove('has-roll'); $('samples').focus(); }
  announce(`${gone.name} removed.`);
});

// ---- AI room reading ------------------------------------------------------------

$('tag').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('tag');
  const status = $('tag-status');
  const bar = $<HTMLProgressElement>('tag-progress');
  const text = $('tag-text');
  btn.disabled = true;
  status.hidden = false;
  bar.value = 0;
  text.textContent = 'Fetching the AI model (about 90 MB, first time only)…';
  try {
    const { loadTagger, tagImage } = await import('./tagger');
    await loadTagger((f) => {
      bar.value = f;
      text.textContent = `Fetching the AI model… ${Math.round(f * 100)}% (first time only)`;
    });
    const batch = shots.slice();
    for (const [i, shot] of batch.entries()) {
      text.textContent = `Reading print ${i + 1} of ${batch.length}…`;
      bar.value = i / batch.length;
      const m = media.get(shot.id);
      if (!m || m.tag?.by === 'you') continue; // never overwrite a manual choice
      const { room, score } = await tagImage(m.url);
      const wasDefault = !shot.caption || shot.caption === ROOMS[shot.room].caption;
      shot.room = room;
      shot.move = defaultMove(room);
      if (wasDefault) shot.caption = ROOMS[room].caption;
      m.tag = { by: 'ai', score };
      changed({ keepFocus: true });
    }
    bar.value = 1;
    text.textContent = `Read ${batch.length} print${batch.length === 1 ? '' : 's'}. Check each room on the card and change any that look wrong.`;
    announce(text.textContent);
    changed({ animatePath: true });
  } catch (err) {
    console.warn(err);
    text.textContent = 'The AI model could not load (offline?). You can still mark each room by hand, or try again.';
    announce(text.textContent);
  } finally {
    btn.disabled = shots.length === 0;
  }
});

// ---- The screen -------------------------------------------------------------------

/** Print mode shows the whole selected photo with its camera move drawn on it; film mode projects the cut. */
function drawScreen(animatePath = false) {
  const t = total();
  previewTime = Math.min(previewTime, t);
  scrub.max = String(t || 1);
  scrub.value = String(previewTime);
  $('time').textContent = `${mmss(previewTime)} / ${mmss(t)}`;
  const s = current();
  const screen = $('screen');
  screen.classList.toggle('is-print', mode === 'print' && !!s);
  screen.classList.toggle('is-film', mode === 'film');
  $('screen-empty').hidden = shots.length > 0;
  if (!shots.length) {
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(0, 0, W, H);
    pathSvg.innerHTML = '';
    $('mode').textContent = 'Screen dark';
    return;
  }
  if (mode === 'film' || !s) {
    drawFrame(ctx, scene(), previewTime);
    pathSvg.innerHTML = '';
    $('mode').textContent = renderAbort ? 'Printing · 1280 × 720' : 'Projection';
    return;
  }
  const img = images.get(s.id)!;
  const a = img.width / img.height;
  const fw = Math.min(W - 120, (H - 96) * a);
  const fh = fw / a;
  const fx = (W - fw) / 2;
  const fy = (H - fh) / 2;
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, fx, fy, fw, fh);
  const i = shots.indexOf(s);
  $('mode').textContent = `Print ${pad(i + 1)} · ${MOVES[s.move].label}`;
  drawPath(s.move, a, fx, fy, fw, fh, animatePath && motionOK());
}

function drawPath(move: Move, aspect: number, fx: number, fy: number, fw: number, fh: number, animate: boolean) {
  const r0 = cameraRect(move, 0, aspect);
  const r1 = cameraRect(move, 1, aspect);
  const map = (r: typeof r0) => ({ x: fx + r.x * fw, y: fy + r.y * fh, w: r.w * fw, h: r.h * fh });
  const a = map(r0);
  const b = map(r1);
  const corners = (r: typeof a) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const ca = corners(a);
  const cb = corners(b);
  const c0 = [a.x + a.w / 2, a.y + a.h / 2];
  const c1 = [b.x + b.w / 2, b.y + b.h / 2];
  const travel = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 4;
  // A gentle hand-drawn bow between the two crop centres.
  const mx = (c0[0] + c1[0]) / 2 + (c1[1] - c0[1]) * 0.12;
  const my = (c0[1] + c1[1]) / 2 - (c1[0] - c0[0]) * 0.12 - (travel ? 10 : 0);
  // Arrowhead from the curve's end tangent (control point -> end).
  const ang = Math.atan2(c1[1] - my, c1[0] - mx);
  const hd = (da: number) => `${(c1[0] - 22 * Math.cos(ang + da)).toFixed(1)} ${(c1[1] - 22 * Math.sin(ang + da)).toFixed(1)}`;
  const rect = (r: typeof a, cls: string) => `<rect class="${cls}" x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}" pathLength="1" />`;
  pathSvg.innerHTML = `
    ${rect(a, 'p-start')}
    ${ca.map((p, k) => `<line class="p-tie" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${cb[k][0].toFixed(1)}" y2="${cb[k][1].toFixed(1)}" pathLength="1" />`).join('')}
    ${rect(b, 'p-end')}
    ${travel ? `<path class="p-arrow" d="M${c0[0].toFixed(1)} ${c0[1].toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}" pathLength="1" /><path class="p-head" d="M${hd(0.45)} L${c1[0].toFixed(1)} ${c1[1].toFixed(1)} L${hd(-0.45)}" />` : ''}
    <text class="p-label" x="${(a.x + 10).toFixed(1)}" y="${(a.y + 26).toFixed(1)}">A · START</text>
    <text class="p-label p-label-end" x="${(b.x + b.w - 10).toFixed(1)}" y="${(b.y + b.h - 14).toFixed(1)}" text-anchor="end">B · END</text>`;
  pathSvg.classList.remove('draw');
  if (animate) { void pathSvg.getBoundingClientRect(); pathSvg.classList.add('draw'); }
}

function setPlaying(on: boolean) {
  if (on === playing) return;
  playing = on;
  $('play').setAttribute('aria-label', on ? 'Pause the projection' : 'Project the film');
  $('play-icon').setAttribute('d', on ? 'M7 5h4v14H7zm6 0h4v14h-4z' : 'M8 5v14l11-7z');
  if (!on) return;
  mode = 'film';
  if (previewTime >= total() - 0.05) previewTime = 0;
  projectorReveal();
  let last = performance.now();
  const tick = (now: number) => {
    if (!playing) return;
    previewTime += (now - last) / 1000;
    last = now;
    if (previewTime >= total()) { previewTime = total(); drawScreen(); setPlaying(false); return; }
    drawScreen();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function projectorReveal() {
  if (!motionOK()) return;
  const screen = $('screen');
  screen.classList.remove('reveal');
  void screen.offsetWidth;
  screen.classList.add('reveal');
}

$('play').addEventListener('click', () => setPlaying(!playing));
scrub.addEventListener('input', () => { setPlaying(false); mode = 'film'; previewTime = Number(scrub.value); drawScreen(); });
document.querySelectorAll('input[name=pace]').forEach((r) => r.addEventListener('change', () => changed({ keepStrip: false })));
title.addEventListener('input', () => { mode = 'film'; previewTime = Math.min(previewTime || 1.5, total()); changed({ keepStrip: true }); });

// ---- Printing the film ---------------------------------------------------------------

$('render').addEventListener('click', async () => {
  setPlaying(false);
  const status = $('render-status');
  const bar = $<HTMLProgressElement>('render-progress');
  const text = $('render-text');
  const t = total();
  renderAbort = new AbortController();
  status.hidden = false;
  $('result').hidden = true;
  $('cancel').hidden = false;
  $('rec').hidden = false;
  setBusy(true);
  mode = 'film';
  projectorReveal();
  try {
    await fontsReady();
    const blob = await recordVideo(scene(), (f) => {
      bar.value = f;
      previewTime = f * t;
      drawScreen(); // the screen mirrors the print as it is made
      list.style.setProperty('--head', String(f));
      text.textContent = `Printing in real time… ${mmss(f * t)} of ${mmss(t)}. Keep this tab open.`;
    }, renderAbort.signal);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $<HTMLVideoElement>('result-video').src = resultUrl;
    const a = $<HTMLAnchorElement>('download');
    a.href = resultUrl;
    a.download = `${slug(title.value) || 'listing'}-film.webm`;
    $('result').hidden = false;
    text.textContent = `Printed: ${mmss(t)} at 1280 × 720, ${(blob.size / 1e6).toFixed(1)} MB.`;
    a.focus();
  } catch (err) {
    text.textContent = (err as Error).name === 'AbortError' ? 'Printing stopped.' : (err as Error).message;
  } finally {
    announce(text.textContent ?? '');
    $('cancel').hidden = true;
    $('rec').hidden = true;
    list.style.removeProperty('--head');
    renderAbort = null;
    setBusy(false);
    drawScreen();
  }
});
$('cancel').addEventListener('click', () => renderAbort?.abort());

function setBusy(busy: boolean) {
  document.body.classList.toggle('is-printing', busy);
  for (const id of ['render', 'samples', 'tag', 'tour', 'play']) $<HTMLButtonElement>(id).disabled = busy || (id !== 'samples' && !shots.length);
  $<HTMLInputElement>('file').disabled = busy;
  for (const id of ['card', 'list']) $(id).inert = busy;
}

// ---- Camera sheet (the AI shot brief) ------------------------------------------------

const brief = () => buildBrief(title.value, shots, scene().timing);

function renderSheet() {
  const n = shots.length;
  $('sheet-meta').textContent = n ? `${n} shots · ${mmss(total())} · 16:9 · ${pace()} s each` : 'No shots yet';
  $('sheet-list').innerHTML = shots.map((s, i) => `
    <li class="sheet-row">
      <span class="sheet-n">${pad(i + 1)}</span>
      <img src="${media.get(s.id)!.url}" alt="" width="120" height="80" loading="lazy" />
      <span class="sheet-room">${esc(ROOMS[s.room].label)}<small>${esc(s.name)}</small></span>
      <span class="sheet-move">${moveGlyph(s.move, 42, 28)}<span>${esc(MOVES[s.move].brief)}</span></span>
      <span class="sheet-cap">“${esc(s.caption || ROOMS[s.room].caption)}”</span>
    </li>`).join('');
  $('brief-text').textContent = n ? briefToText(brief()) : 'Develop a roll to write the brief.';
}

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

// ---- Sync ------------------------------------------------------------------------------

function changed(o: { focusId?: string; animatePath?: boolean; keepStrip?: boolean; keepFocus?: boolean } = {}) {
  const n = shots.length;
  if (!o.keepStrip) renderStrip(o.focusId);
  else list.querySelectorAll<HTMLElement>('.frame').forEach((f, i) => {
    const e = edge(shots[i], i);
    f.querySelector('.edge-top')!.textContent = e.top;
    f.querySelector('.edge-bottom')!.textContent = e.bottom;
  });
  renderCard();
  renderSheet();
  $('roll').textContent = n ? `Roll LS-01 · ${n} frame${n === 1 ? '' : 's'} · ${mmss(total())}` : 'Roll LS-01 · empty';
  $('reorder-help').hidden = n < 2;
  for (const id of ['tag', 'tour', 'play', 'render', 'brief-json', 'brief-txt', 'brief-copy']) $<HTMLButtonElement>(id).disabled = !n || !!renderAbort;
  scrub.disabled = !n;
  if (!n) setPlaying(false);
  if (!playing) drawScreen(o.animatePath);
}

reducedMotion.addEventListener('change', () => reducedMotion.matches && setPlaying(false));
fontsReady().then(() => drawScreen());
changed();
