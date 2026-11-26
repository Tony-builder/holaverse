import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkBBox, minRect, partCorners, toLocal, toWorld } from '../src/landmarks/geometry';
import { defaultPart, parseLandmark, parseLandmarksFile, type Landmark } from '../src/landmarks/types';

const base: Landmark = { id: 't', name: 'T', cluster: 'fpt', replaces: [], origin: { x: 100, y: 200 }, rot: 30, status: 'draft', parts: [defaultPart({ id: 'p', w: 20, d: 10 })] };

describe('Lớp công trình: hình học', () => {
  it('đổi trục công trình ↔ bản đồ khớp hai chiều', () => {
    const [wx, wy] = toWorld(base, 12, -7);
    const [lx, ly] = toLocal(base, wx, wy);
    expect(lx).toBeCloseTo(12, 6);
    expect(ly).toBeCloseTo(-7, 6);
  });

  it('khối 20×10 có 4 góc cách tâm đúng nửa đường chéo', () => {
    const c = partCorners(base, base.parts[0]);
    expect(c).toHaveLength(4);
    for (const [x, y] of c) expect(Math.hypot(x - 100, y - 200)).toBeCloseTo(Math.hypot(10, 5), 6);
    const bb = landmarkBBox(base);
    expect(bb.x1 - bb.x0).toBeGreaterThan(20);
  });

  it('dựng lại hình chữ nhật xoay từ chân đế', () => {
    const lm = { ...base, rot: -37.7 };
    const poly = partCorners(lm, base.parts[0]).flat();
    const r = minRect(poly);
    expect(r.w).toBeCloseTo(20, 4);
    expect(r.d).toBeCloseTo(10, 4);
    expect(r.cx).toBeCloseTo(100, 4);
    expect(r.cy).toBeCloseTo(200, 4);
    expect(((r.deg - -37.7) % 180 + 180) % 180).toBeCloseTo(0, 3);
  });
});

describe('Lớp công trình: đọc dữ liệu ngoài', () => {
  it('bỏ link ảnh không an toàn, kẹp số, sửa màu sai', () => {
    const lm = parseLandmark({
      id: 'x', name: 'X', origin: { x: 1, y: 2 }, rot: 0,
      refs: ['javascript:alert(1)', 'http://a.b/c.png', 'https://a.b/c.png', '/_blob/abc'],
      parts: [{ id: 'p', w: 99999, d: -5, floors: 3.6, wall: 'red', facade: 'lạ', roof: 'hip' }],
    })!;
    expect(lm.refs).toEqual(['https://a.b/c.png', '/_blob/abc']);
    const p = lm.parts[0];
    expect(p.w).toBe(500);
    expect(p.d).toBe(0.5);
    expect(p.floors).toBe(4);
    expect(p.wall).toBe('#fdf4e3');
    expect(p.facade).toBe('windows');
    expect(p.roof).toBe('hip');
  });

  it('từ chối file của thế giới khác', () => {
    expect(() => parseLandmarksFile({ world: 'khac', landmarks: [] }, 'hoalac')).toThrow();
  });

  it('bản phác FPT trong repo đọc được và đủ 15 toà', () => {
    const raw = JSON.parse(readFileSync(new URL('../public/worlds/hoalac/layers/landmarks.json', import.meta.url), 'utf8'));
    const f = parseLandmarksFile(raw, 'hoalac');
    expect(f.landmarks).toHaveLength(15);
    const ids = new Set(f.landmarks.map((l) => l.id));
    for (const id of ['fpt-alpha', 'fpt-beta', 'fpt-gamma', 'fpt-delta', 'fpt-epsilon', 'fpt-dom-a', 'fpt-dom-h']) expect(ids.has(id)).toBe(true);
    for (const l of f.landmarks) {
      expect(l.replaces.length).toBeGreaterThan(0);
      expect(l.parts.length).toBeGreaterThan(0);
    }
  });

  it('thế giới chính chưa đọc lớp công trình', () => {
    const src = ['../src/main.ts', '../src/world/load.ts', '../src/ui/app.ts'].map((p) => readFileSync(new URL(p, import.meta.url), 'utf8')).join('\n');
    expect(src).not.toMatch(/landmarks/);
  });
});
