import { cameraRect, layersAt, ROOMS, totalSeconds, type Shot, type Timing } from './shots';

export const W = 1280;
export const H = 720;

export interface Scene {
  title: string;
  shots: Shot[];
  images: Map<string, ImageBitmap>;
  timing: Timing;
}

const SERIF = '"Bodoni Moda Variable", "Bodoni Moda", Didot, Georgia, serif';
const MONO = '"Martian Mono Variable", "Martian Mono", ui-monospace, monospace';

/** Canvas text only uses web fonts that have already loaded. */
export const fontsReady = () =>
  Promise.all([`italic 500 44px ${SERIF}`, `600 46px ${SERIF}`, `500 15px ${MONO}`].map((f) => document.fonts.load(f))).catch(() => []);

const vignettes = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();

export function drawFrame(ctx: CanvasRenderingContext2D, scene: Scene, time: number) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(0, 0, W, H);
  for (const layer of layersAt(time, scene.shots.length, scene.timing)) {
    const shot = scene.shots[layer.index];
    const img = scene.images.get(shot.id);
    if (!img || layer.alpha <= 0) continue;
    ctx.globalAlpha = layer.alpha;
    const r = cameraRect(shot.move, layer.progress, img.width / img.height, W / H);
    ctx.drawImage(img, r.x * img.width, r.y * img.height, r.w * img.width, r.h * img.height, 0, 0, W, H);
    drawCaption(ctx, shot, layer.index, layer.progress, layer.index === 0 ? scene.title : '');
  }
  ctx.globalAlpha = 1;
  let vignette = vignettes.get(ctx);
  if (!vignette) {
    vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05);
    vignette.addColorStop(0, 'rgba(12,10,9,0)');
    vignette.addColorStop(1, 'rgba(12,10,9,0.55)');
    vignettes.set(ctx, vignette);
  }
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}

function drawCaption(ctx: CanvasRenderingContext2D, shot: Shot, index: number, p: number, title: string) {
  const a = ctx.globalAlpha * Math.min(1, Math.max(0, (p - 0.08) / 0.14)); // caption lands just after the cut
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, H - 280, 0, H);
  g.addColorStop(0, 'rgba(12,10,9,0)');
  g.addColorStop(1, 'rgba(12,10,9,0.78)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H - 280, W, 280);

  const x = 76;
  const rise = (1 - a) * 12;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e8a25a';
  ctx.font = `500 15px ${MONO}`;
  ctx.letterSpacing = '3px';
  ctx.fillText(`${String(index + 1).padStart(2, '0')}  ${ROOMS[shot.room].label.toUpperCase()}`, x, H - 118 + rise);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#e2304a';
  ctx.fillRect(x, H - 102 + rise, 44, 2);
  ctx.fillStyle = '#f4efe6';
  ctx.font = `italic 500 44px ${SERIF}`;
  ctx.fillText(fit(ctx, shot.caption || ROOMS[shot.room].caption, W - x * 2), x, H - 52 + rise);

  if (title) {
    ctx.font = `600 46px ${SERIF}`;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 20;
    ctx.fillText(fit(ctx, title, W - x * 2), x, 108 - rise);
  }
  ctx.restore();
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

export const sceneSeconds = (s: Scene) => totalSeconds(s.shots.length, s.timing);

export function pickMime(): string {
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? '';
}

/**
 * Plays the scene in real time on an off-screen canvas and records it.
 * shortcut: real-time capture (no frame-exact encoder), so a busy or throttled tab drops frames; upgrade to WebCodecs + a muxer if that matters.
 */
export async function recordVideo(scene: Scene, onProgress: (f: number) => void, signal: AbortSignal): Promise<Blob> {
  const mime = pickMime();
  if (!mime) throw new Error('This browser cannot record video (MediaRecorder is missing).');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  drawFrame(ctx, scene, 0);
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((resolve, reject) => {
    rec.onstop = () => resolve();
    rec.onerror = () => reject(new Error('Recording failed.'));
  });
  const total = sceneSeconds(scene);
  // A hidden tab stops painting, so pause the recording and the clock until it is visible again.
  let last = performance.now();
  const onVisibility = () => {
    if (document.hidden && rec.state === 'recording') rec.pause();
    if (!document.hidden && rec.state === 'paused') { rec.resume(); last = performance.now(); }
  };
  document.addEventListener('visibilitychange', onVisibility);
  rec.start(250);
  let t = 0;
  // Timer rather than requestAnimationFrame: rAF stops entirely in some hidden or embedded views.
  await new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      const now = performance.now();
      if (rec.state === 'paused') { last = now; return; }
      t += (now - last) / 1000;
      last = now;
      drawFrame(ctx, scene, Math.min(t, total));
      onProgress(Math.min(1, t / total));
      if (t >= total || signal.aborted) { clearInterval(timer); resolve(); }
    }, 1000 / 30);
  });
  document.removeEventListener('visibilitychange', onVisibility);
  rec.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  await done;
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  return new Blob(chunks, { type: mime.split(';')[0] });
}
