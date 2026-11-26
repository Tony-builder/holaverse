import { describe, expect, it } from 'vitest';
import { traceLoops } from '../src/engine/contour';
import { decodeTerrainRuns, encodeTerrainRuns, emptyEdits, mergeEdits, parseEdits, countEdits } from '../src/world/edits';
import { frameForBBox, lonLatToXY, xyToLonLat } from '../src/world/geo';
import { area, simplify, simplifyRing } from '../src/world/geom';
import { fillRings, forEachCellOnPolyline } from '../src/world/raster';
import { KINDS, makeColorToKind, hexToRgb } from '../src/world/kinds';
import { depthOrder, type DepthItem } from '../src/engine/depth';
import { isoToWorld, isoX, isoY } from '../src/engine/iso';
import { pickLevel, LEVELS } from '../src/engine/levels';

describe('toạ độ', () => {
  it('đổi GPS ↔ mét khứ hồi sai số dưới 1 cm', () => {
    const f = frameForBBox(20.965, 105.465, 21.05, 105.59);
    const [x, y] = lonLatToXY(f, 105.5253, 21.0133);
    const [lon, lat] = xyToLonLat(f, x, y);
    expect(Math.abs(lon - 105.5253)).toBeLessThan(1e-7);
    expect(Math.abs(lat - 21.0133)).toBeLessThan(1e-7);
    // Vùng Hòa Lạc khoảng 13 × 9,4 km.
    expect(f.width / 1000).toBeCloseTo(13.0, 0);
    expect(f.height / 1000).toBeCloseTo(9.4, 0);
  });

  it('chiếu isometric và chiếu ngược', () => {
    const [x, y] = isoToWorld(isoX(120, 45), isoY(120, 45));
    expect(x).toBeCloseTo(120);
    expect(y).toBeCloseTo(45);
  });
});

describe('hình học và lưới', () => {
  it('tô hình vuông 20 × 20 m lên lưới 5 m được 16 ô', () => {
    const g = new Uint8Array(100);
    const n = fillRings(g, 10, 10, 5, [[10, 10, 30, 10, 30, 30, 10, 30]], 7);
    expect(n).toBe(16);
    expect(g[2 * 10 + 2]).toBe(7);
    expect(g[0]).toBe(0);
  });

  it('lỗ trong đa giác không bị tô (luật chẵn lẻ)', () => {
    const g = new Uint8Array(100);
    fillRings(g, 10, 10, 5, [[0, 0, 50, 0, 50, 50, 0, 50], [20, 20, 30, 20, 30, 30, 20, 30]], 1);
    expect(g[4 * 10 + 4]).toBe(0);
    expect(g[1 * 10 + 1]).toBe(1);
  });

  it('dải quanh đường gấp khúc', () => {
    const cells: number[] = [];
    forEachCellOnPolyline(10, 10, 5, [2.5, 2.5, 47.5, 2.5], 4, (i) => cells.push(i));
    expect(cells.length).toBe(10);
  });

  it('rút gọn giữ điểm đầu, cuối và góc', () => {
    expect(simplify([0, 0, 5, 0.1, 10, 0, 10, 10], 0.5)).toEqual([0, 0, 10, 0, 10, 10]);
    const ring = simplifyRing([0, 0, 5, 0, 10, 0, 10, 10, 0, 10, 0, 0], 0.1);
    expect(area(ring)).toBeCloseTo(100);
  });
});

describe('dò viền vùng đất', () => {
  it('một ô cho một vòng 4 đỉnh', () => {
    const loops = traceLoops(new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 0]), 3, 3);
    expect(loops).toHaveLength(1);
    expect(loops[0].length).toBe(8);
  });

  it('hai ô chéo nhau thành hai vòng riêng', () => {
    const loops = traceLoops(new Uint8Array([1, 0, 0, 1]), 2, 2);
    expect(loops).toHaveLength(2);
  });

  it('vành khuyên có vòng ngoài và vòng lỗ', () => {
    const m = new Uint8Array(25);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) m[r * 5 + c] = r === 0 || c === 0 || r === 4 || c === 4 ? 1 : 0;
    const loops = traceLoops(m, 5, 5);
    expect(loops).toHaveLength(2);
    const areas = loops.map((l) => area(l)).sort((a, b) => a - b);
    expect(areas).toEqual([9, 25]);
  });
});

describe('lớp chỉnh sửa', () => {
  it('nén và giải nén các đoạn ô', () => {
    const m = new Map<number, number>([[5, 2], [6, 2], [7, 3], [12, 2], [13, 2]]);
    const runs = encodeTerrainRuns(m, 10);
    expect(runs).toEqual([[0, 5, 2, 2], [0, 7, 1, 3], [1, 2, 2, 2]]);
    expect(decodeTerrainRuns(runs, 10, 10)).toEqual(m);
  });

  it('gộp bản nháp vào edits của repo: lớp sau đè lớp trước', () => {
    const a = emptyEdits('hoalac');
    a.terrain = [[0, 0, 3, 2]];
    a.buildings.add.push({ id: 'e-1', t: 'house', l: 2, h: 7.6, p: [0, 0, 5, 0, 5, 5] });
    a.roads.remove.push('w9');
    const b = emptyEdits('hoalac');
    b.terrain = [[0, 1, 1, 4]];
    b.buildings.update['e-1'] = { l: 3 };
    b.buildings.remove.push('w5');
    const m = mergeEdits(a, b, 10, 10);
    expect(m.terrain).toEqual([[0, 0, 1, 2], [0, 1, 1, 4], [0, 2, 1, 2]]);
    expect(m.buildings.add[0].l).toBe(3);
    expect(m.buildings.remove).toEqual(['w5']);
    expect(m.roads.remove).toEqual(['w9']);
    expect(countEdits(m)).toBe(3 + 1 + 1 + 1);
  });

  it('từ chối file của thế giới khác', () => {
    expect(() => parseEdits({ world: 'khac' }, 'hoalac')).toThrow();
    expect(parseEdits({ terrain: [[1, 2, 3, 4], ['x']] }, 'hoalac').terrain).toEqual([[1, 2, 3, 4]]);
  });
});

describe('loại đất', () => {
  it('màu khoá đọc đúng, màu lệch lấy màu gần nhất', () => {
    const toKind = makeColorToKind();
    for (const k of KINDS) expect(toKind(...hexToRgb(k.keyColor))).toBe(k.id);
    const [r, g, b] = hexToRgb(KINDS[14].keyColor);
    expect(toKind(r + 3, g - 2, b + 1)).toBe(14);
  });

  it('màu khoá không trùng nhau', () => {
    expect(new Set(KINDS.map((k) => k.keyColor)).size).toBe(KINDS.length);
  });
});

describe('thứ tự vẽ', () => {
  const item = (x0: number, y0: number, x1: number, y1: number, big = false): DepthItem => ({ x0, y0, x1, y1, sx0: 0, sy0: 0, sx1: 100, sy1: 100, big });

  it('cây trước nhà dài vẽ sau nhà', () => {
    // Nhà dài theo x từ 0–100, cây phía nam đầu tây (gần người xem hơn).
    const items = [item(4, 14, 6, 16), item(0, 0, 100, 10, true)];
    const order = depthOrder(items);
    expect(order.indexOf(1)).toBeLessThan(order.indexOf(0));
  });

  it('cây sau nhà (phía bắc) vẽ trước nhà', () => {
    const items = [item(0, 0, 100, 10, true), item(89, -6, 91, -4)];
    const order = depthOrder(items);
    expect(order.indexOf(1)).toBeLessThan(order.indexOf(0));
  });
});

describe('mức chi tiết', () => {
  it('chọn mức tăng dần theo mật độ màn hình', () => {
    expect(pickLevel(0.1)).toBe(0);
    expect(pickLevel(100)).toBe(LEVELS.length - 1);
    let last = 0;
    for (const d of [0.2, 0.5, 1, 2, 5, 10, 20]) {
      const l = pickLevel(d);
      expect(l).toBeGreaterThanOrEqual(last);
      last = l;
    }
  });
});

describe('mô hình thế giới', async () => {
  const { WorldModel } = await import('../src/world/model');
  const mk = () =>
    new WorldModel({
      meta: {
        id: 'hoalac', name: 'T', version: 1, origin: { lat: 21, lon: 105 }, metersPerDegLat: 110000, metersPerDegLon: 104000,
        cellSize: 5, cols: 20, rows: 20, start: { x: 0, y: 0, zoom: 1 }, attribution: '', source: { name: '', fetchedAt: '', bbox: [0, 0, 0, 0] },
        files: { terrain: '', roads: '', buildings: '', places: '', water: '', edits: '' },
      },
      terrain: new Uint8Array(400).fill(1),
      roads: [{ id: 'w1', c: 'residential', w: 5, p: [0, 50, 100, 50] }],
      buildings: [{ id: 'w2', t: 'house', l: 2, h: 7.6, p: [10, 10, 20, 10, 20, 20, 10, 20] }],
      places: [],
      water: [],
    });

  it('bản nháp: thêm, sửa, xoá rồi bỏ nháp thì sạch chỉ mục', () => {
    const w = mk();
    w.putBuilding({ id: 'e-1', t: 'house', l: 3, h: 10.9, p: [40, 40, 50, 40, 50, 50, 40, 50] });
    w.deleteRoad('w1');
    w.setCells([[0, 14]]);
    const d = w.exportDraft();
    expect(d.buildings.add.map((b) => b.id)).toEqual(['e-1']);
    expect(d.roads.remove).toEqual(['w1']);
    expect(d.terrain).toEqual([[0, 0, 1, 14]]);
    w.resetDraft();
    expect(w.buildingIndex.query({ x0: 0, y0: 0, x1: 100, y1: 100 }).map((b) => b.id)).toEqual(['w2']);
    expect(w.roadIndex.query({ x0: 0, y0: 0, x1: 100, y1: 100 }).length).toBe(1);
    expect(w.exportDraft().terrain).toEqual([]);
  });

  it('lớp chung của team nằm dưới bản nháp của mình', () => {
    const w = mk();
    w.setCells([[1, 4]]);
    const shared = emptyEdits('hoalac');
    shared.terrain = [[0, 0, 1, 14]];
    w.setShared(shared);
    expect(w.terrain[0]).toBe(14);
    expect(w.terrain[1]).toBe(4);
    // Bản nháp của mình chỉ còn phần của mình; xuất tổng có cả phần của team.
    expect(w.exportDraft().terrain).toEqual([[0, 1, 1, 4]]);
    expect(w.exportAll().terrain).toEqual([[0, 0, 1, 14], [0, 1, 1, 4]]);
  });

  it('cây không mọc trên đường và trong nhà', () => {
    const w = mk();
    const t = w.treesInCell(2, 10);
    expect(t.length).toBe(0);
  });
});
