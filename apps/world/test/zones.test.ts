import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { smoothLoop } from '../src/engine/contour';
import { area, bbox, pointInPolygon } from '../src/world/geom';
import { clipPolygonRect, clipPolyline, islandOutline } from '../src/world/island';
import { WorldModel, type Tree } from '../src/world/model';
import type { Building, Place, Road, WorldMeta, ZoneIndex } from '../src/world/types';

const worlds = new URL('../public/worlds/', import.meta.url);
const json = <T>(p: string): T => JSON.parse(readFileSync(new URL(p, worlds), 'utf8')) as T;

describe('hình đảo', () => {
  it('viền đảo nằm trong khung, khép kín, bo góc và lượn nhẹ', () => {
    const p = islandOutline(1500, 1000, 150, 3);
    const b = bbox(p);
    expect(b.x0).toBeGreaterThanOrEqual(-0.1);
    expect(b.y0).toBeGreaterThanOrEqual(-0.1);
    expect(b.x1).toBeLessThanOrEqual(1500.1);
    expect(b.y1).toBeLessThanOrEqual(1000.1);
    // Góc khung bị bo, tâm thì ở trong.
    expect(pointInPolygon(3, 3, p)).toBe(false);
    expect(pointInPolygon(750, 500, p)).toBe(true);
    // Diện tích gần hình chữ nhật trừ góc bo và phần mép lượn.
    expect(area(p) / (1500 * 1000)).toBeGreaterThan(0.9);
    expect(area(p) / (1500 * 1000)).toBeLessThan(0.99);
  });

  it('cắt đường gấp khúc theo đa giác', () => {
    const sq = [0, 0, 100, 0, 100, 100, 0, 100];
    const parts = clipPolyline([-50, 50, 150, 50], sq);
    expect(parts).toHaveLength(1);
    expect(parts[0][0]).toBeCloseTo(0);
    expect(parts[0][2]).toBeCloseTo(100);
    // Đi ra rồi vào lại: hai đoạn.
    expect(clipPolyline([10, 10, 10, 200, 90, 200, 90, 10], sq)).toHaveLength(2);
    expect(clipPolyline([200, 200, 300, 300], sq)).toHaveLength(0);
  });

  it('cắt đa giác theo hình chữ nhật', () => {
    const a = clipPolygonRect([-10, -10, 50, -10, 50, 50, -10, 50], 0, 0, 100, 100);
    expect(area(a)).toBeCloseTo(2500);
  });
});

describe('viền vùng đất mượt', () => {
  it('bậc thang răng cưa thành đường chéo', () => {
    // Bậc thang 1 ô theo đường chéo, khép lại bằng hai cạnh dài.
    const loop: number[] = [0, 0];
    for (let i = 0; i < 10; i++) loop.push(i + 1, i, i + 1, i + 1);
    loop.push(0, 10);
    const s = smoothLoop(loop);
    // Các điểm ở giữa bậc thang nằm sát đường chéo y = x − 0,5.
    let worst = 0;
    for (let i = 0; i < s.length; i += 2) {
      const x = s[i];
      const y = s[i + 1];
      if (x > 2 && x < 8 && y > 1 && y < 8) worst = Math.max(worst, Math.abs(y - (x - 0.5)) / Math.SQRT2);
    }
    expect(worst).toBeLessThan(0.2);
  });

  it('hình chữ nhật lớn giữ cạnh thẳng, chỉ bo góc', () => {
    const s = smoothLoop([0, 0, 20, 0, 20, 10, 0, 10]);
    expect(area(s)).toBeGreaterThan(200 - 6);
    expect(area(s)).toBeLessThan(200);
  });
});

describe('các khu trường đại học', () => {
  const index = json<ZoneIndex>('index.json');
  const parent = json<WorldMeta>('hoalac/world.json');

  it('danh sách khu có khu ĐH FPT và ĐHQGHN, mặc định là FPT', () => {
    expect(index.zones.map((z) => z.id)).toEqual(['fpt', 'vnu']);
    expect(index.default).toBe('fpt');
  });

  for (const z of index.zones) {
    describe(z.name, () => {
      const meta = json<WorldMeta>(`${z.path}world.json`);
      const W = meta.cols * meta.cellSize;
      const H = meta.rows * meta.cellSize;
      const island = meta.island!;

      it('nhỏ hơn hẳn bản đồ Hòa Lạc và khớp toạ độ với bản đồ gốc', () => {
        expect(W * H).toBeLessThan(parent.cols * parent.rows * parent.cellSize ** 2 * 0.06);
        expect(meta.parent?.id).toBe('hoalac');
        const { x, y } = meta.parent!.offset;
        // Gốc khu = điểm (x, y) của bản đồ gốc.
        expect(meta.origin.lon).toBeCloseTo(parent.origin.lon + x / parent.metersPerDegLon, 6);
        expect(meta.origin.lat).toBeCloseTo(parent.origin.lat - y / parent.metersPerDegLat, 6);
      });

      it('ảnh đất đúng kích thước, ngoài đảo là "ngoài bản đồ"', () => {
        const png = PNG.sync.read(readFileSync(new URL(`${z.path}terrain.png`, worlds)));
        expect([png.width, png.height]).toEqual([meta.cols, meta.rows]);
        const at = (c: number, r: number) => png.data.subarray((r * png.width + c) * 4, (r * png.width + c) * 4 + 3);
        expect([...at(0, 0)]).toEqual([0, 0, 0]);
        expect([...at(Math.floor(meta.cols / 2), Math.floor(meta.rows / 2))]).not.toEqual([0, 0, 0]);
      });

      it('nhà, đường, địa danh đều nằm trên đảo', () => {
        const bs = json<Building[]>(`${z.path}buildings.json`);
        expect(bs.length).toBe(z.buildings);
        expect(bs.length).toBeGreaterThan(10);
        for (const b of bs) for (let i = 0; i < b.p.length; i += 2) expect(pointInPolygon(b.p[i], b.p[i + 1], island)).toBe(true);
        const rs = json<Road[]>(`${z.path}roads.json`);
        expect(rs.length).toBeGreaterThan(20);
        for (const r of rs) {
          for (let i = 0; i < r.p.length; i += 2) {
            expect(r.p[i]).toBeGreaterThanOrEqual(-0.2);
            expect(r.p[i + 1]).toBeGreaterThanOrEqual(-0.2);
            expect(r.p[i]).toBeLessThanOrEqual(W + 0.2);
            expect(r.p[i + 1]).toBeLessThanOrEqual(H + 0.2);
          }
        }
        for (const p of json<Place[]>(`${z.path}places.json`)) expect(pointInPolygon(p.x, p.y, island)).toBe(true);
        expect(pointInPolygon(meta.start.x, meta.start.y, island)).toBe(true);
      });
    });
  }
});

describe('cây trong khu mọc giống bản đồ gốc', () => {
  const meta = (id: string, cols: number, rows: number, extra: Partial<WorldMeta> = {}): WorldMeta => ({
    id, name: id, version: 1, origin: { lat: 21, lon: 105 }, metersPerDegLat: 110000, metersPerDegLon: 104000,
    cellSize: 5, cols, rows, start: { x: 0, y: 0, zoom: 1 }, attribution: '', source: { name: '', fetchedAt: '', bbox: [0, 0, 0, 0] },
    files: { terrain: '', roads: '', buildings: '', places: '', water: '', edits: '' }, ...extra,
  });
  const forest = (n: number) => new Uint8Array(n).fill(4);

  it('cùng ô thì cùng cây (chỉ dịch toạ độ), mép đảo không có cây', () => {
    const big = new WorldModel({ meta: meta('hoalac', 60, 60), terrain: forest(3600), roads: [], buildings: [], places: [], water: [] });
    const island = [10, 10, 90, 10, 90, 90, 10, 90];
    const small = new WorldModel({ meta: meta('khu', 20, 20, { parent: { id: 'hoalac', offset: { x: 100, y: 150 } }, island }), terrain: forest(400), roads: [], buildings: [], places: [], water: [] });
    let total = 0;
    for (let r = 4; r < 16; r++) {
      for (let c = 4; c < 16; c++) {
        const a: Tree[] = big.treesInCell(20 + c, 30 + r);
        const b: Tree[] = small.treesInCell(c, r);
        expect(b.length).toBe(a.length);
        b.forEach((t, i) => {
          expect(t.x + 100).toBeCloseTo(a[i].x);
          expect(t.y + 150).toBeCloseTo(a[i].y);
          expect(t.v).toBe(a[i].v);
        });
        total += b.length;
      }
    }
    expect(total).toBeGreaterThan(100);
    // Ô (2, 2) nằm ngay mép đảo (x = 10 m).
    expect(small.treesInCell(2, 5)).toHaveLength(0);
  });
});
