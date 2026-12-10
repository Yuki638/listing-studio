// Pure, DOM-free logic: rooms, camera moves, ordering, timeline and the AI shot brief.

export const ROOMS = {
  exterior: { label: 'Exterior', prompt: 'the outside facade of a building', caption: 'Welcome home' },
  living: { label: 'Living room', prompt: 'a living room with a sofa', caption: 'Light-filled living room' },
  kitchen: { label: 'Kitchen', prompt: 'a kitchen with cabinets and counters', caption: 'Open kitchen with island' },
  dining: { label: 'Dining', prompt: 'a dining room with a table and chairs', caption: 'Dining for six' },
  bedroom: { label: 'Bedroom', prompt: 'a bedroom with a bed', caption: 'Calm main bedroom' },
  bathroom: { label: 'Bathroom', prompt: 'a bathroom with a shower or bathtub', caption: 'Bright bathroom' },
  balcony: { label: 'Balcony / outdoor', prompt: 'a balcony, terrace or garden outdoors', caption: 'Private outdoor space' },
  other: { label: 'Other room', prompt: 'a hallway or other room', caption: 'Thoughtful details' },
} as const;

export type Room = keyof typeof ROOMS;
export const ROOM_KEYS = Object.keys(ROOMS) as Room[];

export const MOVES = {
  'push-in': { label: 'Slow push-in', brief: 'slow dolly push-in toward the focal point' },
  'pull-out': { label: 'Slow pull-out', brief: 'slow dolly pull-out revealing the whole space' },
  'pan-right': { label: 'Pan left → right', brief: 'smooth lateral truck from left to right' },
  'pan-left': { label: 'Pan right → left', brief: 'smooth lateral truck from right to left' },
  'rise': { label: 'Rise / tilt up', brief: 'gentle pedestal rise from low to eye level, revealing the full height' },
} as const;

export type Move = keyof typeof MOVES;
export const MOVE_KEYS = Object.keys(MOVES) as Move[];

const DEFAULT_MOVE: Record<Room, Move> = {
  exterior: 'rise', living: 'pan-right', kitchen: 'push-in', dining: 'pan-left',
  bedroom: 'pan-left', bathroom: 'push-in', balcony: 'pull-out', other: 'push-in',
};

/** Typical walkthrough order a buyer expects: arrive, live, cook, eat, sleep, wash, step outside. */
const TOUR_ORDER: Room[] = ['exterior', 'living', 'kitchen', 'dining', 'bedroom', 'bathroom', 'balcony', 'other'];

export interface Shot {
  id: string;
  name: string;
  room: Room;
  move: Move;
  caption: string;
}

export const defaultMove = (room: Room): Move => DEFAULT_MOVE[room];

/** Returns a new array with the item at `from` moved to `to` (clamped). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice();
  if (from < 0 || from >= out.length) return out;
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}

/** Stable sort into tour order; shots of the same room keep their relative order. */
export function tourOrder(shots: readonly Shot[]): Shot[] {
  return shots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => TOUR_ORDER.indexOf(a.s.room) - TOUR_ORDER.indexOf(b.s.room) || a.i - b.i)
    .map((x) => x.s);
}

// ---- Timeline -------------------------------------------------------------

export interface Timing { shotSeconds: number; fadeSeconds: number }
export const totalSeconds = (n: number, t: Timing) => (n ? n * t.shotSeconds - (n - 1) * t.fadeSeconds : 0);

export interface Layer { index: number; progress: number; alpha: number }

/** Which shots are visible at time `time`, bottom layer first, each with Ken-Burns progress 0..1 and opacity. */
export function layersAt(time: number, n: number, t: Timing): Layer[] {
  const total = totalSeconds(n, t);
  const step = t.shotSeconds - t.fadeSeconds;
  const edge = Math.min(0.5, t.fadeSeconds); // fade from / to black at the very start and end
  const out: Layer[] = [];
  for (let i = 0; i < n; i++) {
    const local = time - i * step;
    if (local < 0 || local > t.shotSeconds) continue;
    let alpha = i > 0 ? Math.min(1, local / t.fadeSeconds) : 1;
    if (i === 0) alpha = Math.min(alpha, time / edge);
    if (i === n - 1) alpha = Math.min(alpha, (total - time) / edge);
    out.push({ index: i, progress: local / t.shotSeconds, alpha: Math.max(0, Math.min(1, alpha)) });
  }
  return out;
}

/** Ken-Burns transform at progress p: zoom (>=1 over "cover" fit) and pan position x/y in -1..1 of the spare image. */
export function cameraAt(move: Move, p: number): { zoom: number; x: number; y: number } {
  const e = 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, p))) / 2; // ease in-out
  const lerp = (a: number, b: number) => a + (b - a) * e;
  switch (move) {
    case 'push-in': return { zoom: lerp(1.02, 1.18), x: 0, y: 0 };
    case 'pull-out': return { zoom: lerp(1.18, 1.02), x: 0, y: 0 };
    case 'pan-right': return { zoom: 1.14, x: lerp(-1, 1), y: 0 };
    case 'pan-left': return { zoom: 1.14, x: lerp(1, -1), y: 0 };
    case 'rise': return { zoom: 1.14, x: 0, y: lerp(1, -1) };
  }
}

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * The part of the photo the camera sees at progress p, in 0..1 image units.
 * Shared by the renderer (as the source crop) and the drawn camera path on the print.
 */
export function cameraRect(move: Move, p: number, imageAspect: number, frameAspect = 16 / 9): Rect {
  const cam = cameraAt(move, p);
  // Cover fit: the frame spans the whole image on the tighter axis.
  const w = Math.min(1, frameAspect / imageAspect) / cam.zoom;
  const h = Math.min(1, imageAspect / frameAspect) / cam.zoom;
  return { x: ((1 - w) * (cam.x + 1)) / 2, y: ((1 - h) * (cam.y + 1)) / 2, w, h };
}

// ---- AI video shot brief ---------------------------------------------------

export interface Brief {
  format: 'listing-studio/shot-brief@1';
  title: string;
  aspectRatio: '16:9';
  totalSeconds: number;
  style: string;
  negative: string;
  shots: {
    order: number; file: string; room: string; caption: string;
    seconds: number; cameraMove: string; prompt: string;
  }[];
}

const STYLE = 'Photorealistic real-estate walkthrough, natural daylight, steady gimbal camera, 24 fps, true-to-life colours.';
const NEGATIVE = 'No people, no added furniture or decor, no changes to architecture, layout or finishes, no text, no logos, no warping.';

export function buildBrief(title: string, shots: readonly Shot[], t: Timing): Brief {
  const name = title.trim() || 'Untitled listing';
  return {
    format: 'listing-studio/shot-brief@1',
    title: name,
    aspectRatio: '16:9',
    totalSeconds: Math.round(totalSeconds(shots.length, t) * 10) / 10,
    style: STYLE,
    negative: NEGATIVE,
    shots: shots.map((s, i) => ({
      order: i + 1,
      file: s.name,
      room: ROOMS[s.room].label,
      caption: s.caption || ROOMS[s.room].caption, // same fallback the video draws
      seconds: t.shotSeconds,
      cameraMove: MOVES[s.move].brief,
      prompt:
        `Use "${s.name}" as the first frame. ${ROOMS[s.room].label} of "${name}". ` +
        `Camera: ${MOVES[s.move].brief}, ${t.shotSeconds} seconds, 16:9. ` +
        `Keep every surface, fixture and piece of furniture exactly as in the photo. ${STYLE}`,
    })),
  };
}

export function briefToText(b: Brief): string {
  const lines = [
    `AI VIDEO SHOT BRIEF — ${b.title}`,
    `${b.shots.length} shots · ~${b.totalSeconds}s · ${b.aspectRatio}`,
    '',
    `Style: ${b.style}`,
    `Avoid: ${b.negative}`,
    '',
  ];
  for (const s of b.shots) {
    lines.push(
      `SHOT ${s.order} — ${s.room} (${s.seconds}s)`,
      `  Image:   ${s.file}`,
      `  Caption: ${s.caption || '—'}`,
      `  Camera:  ${s.cameraMove}`,
      `  Prompt:  ${s.prompt}`,
      '',
    );
  }
  return lines.join('\n');
}
