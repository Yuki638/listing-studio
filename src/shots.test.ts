import { describe, expect, it } from 'vitest';
import { buildBrief, briefToText, cameraAt, cameraRect, layersAt, moveItem, totalSeconds, tourOrder, type Shot } from './shots';

const shot = (id: string, room: Shot['room']): Shot => ({ id, name: `${id}.jpg`, room, move: 'push-in', caption: id });
const t = { shotSeconds: 4, fadeSeconds: 1 };

describe('ordering', () => {
  it('moves an item and clamps the target', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b', 'c'], 1, 99)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });

  it('sorts into tour order, stable within a room', () => {
    const s = [shot('bath', 'bathroom'), shot('liv1', 'living'), shot('ext', 'exterior'), shot('liv2', 'living')];
    expect(tourOrder(s).map((x) => x.id)).toEqual(['ext', 'liv1', 'liv2', 'bath']);
  });
});

describe('timeline', () => {
  it('overlaps shots by the fade length', () => {
    expect(totalSeconds(6, t)).toBe(19);
    expect(totalSeconds(0, t)).toBe(0);
  });

  it('crossfades two layers mid-transition and fades from black', () => {
    expect(layersAt(0, 3, t)[0].alpha).toBe(0);
    const mid = layersAt(3.5, 3, t); // shot 1 starts at 3s
    expect(mid.map((l) => l.index)).toEqual([0, 1]);
    expect(mid[1].alpha).toBeCloseTo(0.5);
    expect(layersAt(10, 3, t).at(-1)!.alpha).toBe(0); // end of video is black
  });

  it('crops a 16:9 window that stays inside the photo', () => {
    for (const move of ['push-in', 'pull-out', 'pan-left', 'pan-right', 'rise'] as const) {
      for (const p of [0, 0.5, 1]) {
        const r = cameraRect(move, p, 3 / 2);
        expect(r.x).toBeGreaterThanOrEqual(-1e-9);
        expect(r.y).toBeGreaterThanOrEqual(-1e-9);
        expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
        expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
        expect((r.w * 3) / 2 / r.h).toBeCloseTo(16 / 9); // window keeps the frame's shape
      }
    }
    expect(cameraRect('pan-right', 0, 3 / 2).x).toBeLessThan(cameraRect('pan-right', 1, 3 / 2).x);
    expect(cameraRect('rise', 0, 3 / 2).y).toBeGreaterThan(cameraRect('rise', 1, 3 / 2).y);
  });

  it('eases camera moves between their end points', () => {
    expect(cameraAt('pan-right', 0).x).toBeCloseTo(-1);
    expect(cameraAt('pan-right', 1).x).toBeCloseTo(1);
    expect(cameraAt('push-in', 1).zoom).toBeGreaterThan(cameraAt('push-in', 0).zoom);
  });
});

describe('brief', () => {
  it('describes each shot in order with its camera move', () => {
    const b = buildBrief('  ', [shot('ext', 'exterior'), shot('kit', 'kitchen')], t);
    expect(b.title).toBe('Untitled listing');
    expect(b.totalSeconds).toBe(7);
    expect(b.shots.map((s) => [s.order, s.room])).toEqual([[1, 'Exterior'], [2, 'Kitchen']]);
    expect(b.shots[0].prompt).toContain('ext.jpg');
    expect(b.shots[0].cameraMove).toMatch(/push-in/);
    expect(briefToText(b)).toContain('SHOT 2 — Kitchen (4s)');
  });
});
