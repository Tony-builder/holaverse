import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkBBox, minRect, partCorners, partOutline, rectParts, ROUND_SIDES, toLocal, toWorld } from '../src/landmarks/geometry';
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

describe('Lớp công trình: khối trụ và tách chân đế', () => {
  it('khối trụ có 24 cạnh, mọi đỉnh cách tâm đúng bán kính', () => {
    const p = defaultPart({ id: 'r', shape: 'round', x: 5, y: -3, w: 40, d: 40 });
    const lm = { ...base, parts: [p] };
    const o = partOutline(lm, p);
    expect(o).toHaveLength(ROUND_SIDES);
    const [cx, cy] = toWorld(lm, 5, -3);
    for (const [x, y] of o) expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(20, 6);
    // Khối hộp vẫn là 4 góc.
    expect(partOutline(base, base.parts[0])).toHaveLength(4);
  });

  it('tách chân đế chữ L thành hai hình chữ nhật đúng diện tích', () => {
    // Chữ L: 30×10 nằm ngang + 10×20 thêm phía dưới bên trái, xoay 25°.
    const local: [number, number][] = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
    const deg = 25;
    const a = (deg * Math.PI) / 180;
    const poly = local.flatMap(([x, y]) => [100 + x * Math.cos(a) - y * Math.sin(a), 200 + x * Math.sin(a) + y * Math.cos(a)]);
    const rects = rectParts(poly, 100, 200, deg);
    expect(rects).toHaveLength(2);
    const area = rects.reduce((s, r) => s + r.w * r.d, 0);
    expect(area).toBeCloseTo(30 * 10 + 10 * 20, 3);
  });
});

describe('Lớp công trình: đọc dữ liệu ngoài', () => {
  it('chỉ nhận hình khối biết trước', () => {
    expect(parseLandmark({ id: 'x', parts: [{ id: 'a', shape: 'round' }, { id: 'b', shape: 'sphere' }] })!.parts.map((p) => p.shape)).toEqual(['round', undefined]);
  });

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

  it('bản phác trong repo đọc được: 15 toà FPT, 12 công trình ĐHQGHN', () => {
    const raw = JSON.parse(readFileSync(new URL('../public/worlds/hoalac/layers/landmarks.json', import.meta.url), 'utf8'));
    const f = parseLandmarksFile(raw, 'hoalac');
    const fpt = f.landmarks.filter((l) => l.cluster === 'fpt');
    const vnu = f.landmarks.filter((l) => l.cluster === 'vnu');
    expect(fpt).toHaveLength(15);
    expect(vnu).toHaveLength(12);
    const ids = new Set(f.landmarks.map((l) => l.id));
    for (const id of ['fpt-alpha', 'fpt-beta', 'fpt-gamma', 'fpt-delta', 'fpt-epsilon', 'fpt-dom-a', 'fpt-dom-h', 'vnu-nha-dieu-hanh', 'vnu-uet', 'vnu-ht3', 'vnu-ktx-b2']) expect(ids.has(id)).toBe(true);
    for (const l of fpt) expect(l.replaces.length).toBeGreaterThan(0);
    for (const l of f.landmarks) {
      expect(l.parts.length).toBeGreaterThan(0);
      // Mã khối cố định và không trùng trong một công trình.
      expect(new Set(l.parts.map((p) => p.id)).size).toBe(l.parts.length);
    }
    expect(f.landmarks.find((l) => l.id === 'vnu-uet')!.parts.some((p) => p.shape === 'round')).toBe(true);
  });

  it('toà Alpha theo thiết kế VTN: trắng, ô cờ có cây, cao 7 tầng, có cổng xuyên', () => {
    const raw = JSON.parse(readFileSync(new URL('../public/worlds/hoalac/layers/landmarks.json', import.meta.url), 'utf8'));
    const a = parseLandmarksFile(raw, 'hoalac').landmarks.find((l) => l.id === 'fpt-alpha')!;
    const body = a.parts.filter((p) => p.facade === 'checker');
    expect(body.length).toBeGreaterThan(8);
    // Không còn viền cam trên thân nhà; cam chỉ ở chữ FPT UNIVERSITY dưới đất.
    for (const p of a.parts.filter((q) => !q.sign)) expect(p.trim.toLowerCase()).not.toBe('#ff7a1a');
    // Cổng: khối nổi 2 tầng trên mặt đất, bên dưới không có khối nào chạm đất.
    const gate = a.parts.find((p) => p.name?.startsWith('Cổng'))!;
    expect(gate.z).toBeGreaterThan(5);
    // Đỉnh cao nhất là 7 tầng.
    const fh = gate.z / 2;
    expect(Math.max(...body.map((p) => Math.round(p.z / fh) + p.floors))).toBe(7);
    const under = a.parts.filter((p) => p !== gate && p.z === 0 && Math.abs(p.x - gate.x) < (p.w + gate.w) / 2 - 0.5 && Math.abs(p.y - gate.y) < (p.d + gate.d) / 2);
    expect(under).toHaveLength(0);
    expect(a.refs?.[0]).toMatch(/^https:\/\/www\.archdaily\.com\//);
  });

  it('thế giới chính chưa đọc lớp công trình', () => {
    const src = ['../src/main.ts', '../src/world/load.ts', '../src/ui/app.ts'].map((p) => readFileSync(new URL(p, import.meta.url), 'utf8')).join('\n');
    expect(src).not.toMatch(/landmarks/);
  });
});
