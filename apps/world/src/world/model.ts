import { KINDS, K } from './kinds';
import { bbox, type BBox } from './geom';
import { forEachCellInRings, forEachCellOnPolyline } from './raster';
import { BucketIndex } from './spatial';
import { decodeTerrainRuns, emptyEdits, encodeTerrainRuns, type EditsFile } from './edits';
import type { Building, Place, Road, RoofStyle, Waterway, WorldData, WorldMeta } from './types';

/** Màu cho nhà minh hoạ (ít biến thể để dùng chung sprite). */
const DECOR_ROOFS = ['#e0603c', '#ef7b3f', '#c84d3a', '#4e8fd0'];
const DECOR_WALLS = ['#fff3dc', '#fde6c2', '#ffe9a8', '#e8f3ff'];

/** Kiểu cây. */
export const TreeV = { Round: 0, Acacia: 1, Pine: 2, Palm: 3, Banana: 4, Bush: 5, Fruit: 6 } as const;
export type TreeV = (typeof TreeV)[keyof typeof TreeV];
export const TREE_VARIANTS = 7;
export const TREE_NAMES = ['Cây tán tròn', 'Keo', 'Thông', 'Cau, dừa', 'Chuối', 'Bụi cây', 'Cây ăn quả'];

export interface Tree {
  id: string;
  x: number;
  y: number;
  v: TreeV;
  /** Hệ số kích thước 0,7–1,3. */
  s: number;
}

export type ChangeKind = 'terrain' | 'roads' | 'buildings' | 'trees' | 'places';
export interface Change {
  kind: ChangeKind;
  rect: BBox;
}

interface Layer {
  terrain: Uint8Array;
  roads: Map<string, Road>;
  buildings: Map<string, Building>;
  places: Map<string, Place>;
  treeAdds: Map<string, Tree>;
  treeClear: Set<number>;
}

/** Băm số nguyên → [0, 1), cố định theo ô để cây không nhảy chỗ mỗi lần tải. */
export function hash01(a: number, b: number, seed = 0): number {
  let h = (a * 374761393 + b * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function cloneLayer(l: Layer): Layer {
  return {
    terrain: l.terrain.slice(),
    roads: new Map(l.roads),
    buildings: new Map(l.buildings),
    places: new Map(l.places),
    treeAdds: new Map(l.treeAdds),
    treeClear: new Set(l.treeClear),
  };
}

function applyEdits(l: Layer, e: EditsFile, cols: number, rows: number) {
  for (const [idx, kind] of decodeTerrainRuns(e.terrain, cols, rows)) if (kind < KINDS.length) l.terrain[idx] = kind;
  const apply = <T extends { id: string }>(m: Map<string, T>, s: { add: T[]; remove: string[]; update: Record<string, Partial<T>> }) => {
    for (const id of s.remove) m.delete(id);
    for (const [id, u] of Object.entries(s.update)) {
      const o = m.get(id);
      if (o) m.set(id, { ...o, ...u, id });
    }
    for (const o of s.add) m.set(o.id, o);
  };
  apply(l.roads, e.roads);
  apply(l.buildings, e.buildings);
  apply(l.places, e.places);
  for (const [x, y, v] of e.trees.add) {
    const id = `t${Math.round(x * 10)},${Math.round(y * 10)}`;
    l.treeAdds.set(id, { id, x, y, v: v as TreeV, s: 1 });
  }
  for (const c of e.trees.clear) l.treeClear.add(c);
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Mô hình thế giới đang chạy: dữ liệu OSM (base) + edits của repo (under) +
 * bản nháp của người đang sửa (effective). Mọi thay đổi đi qua các hàm
 * set/put/delete ở đây để chỉ mục, mặt nạ và bộ đệm vẽ cập nhật đúng.
 */
export class WorldModel {
  readonly meta: WorldMeta;
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  readonly width: number;
  readonly height: number;
  readonly water: Waterway[];

  private base: Layer;
  private under: Layer;
  private repoEdits?: EditsFile;
  private cur: Layer;

  readonly roadIndex = new BucketIndex<Road>(100);
  readonly buildingIndex = new BucketIndex<Building>(60);
  readonly placeIndex = new BucketIndex<Place>(200);
  readonly waterIndex = new BucketIndex<Waterway>(200);
  /** Số đường phủ lên mỗi ô (để cây không mọc giữa đường). */
  readonly roadMask: Uint8Array;
  /** Số toà nhà phủ lên mỗi ô. */
  readonly buildingMask: Uint8Array;
  /** Ô sát mép đảo (khu cắt ra): không mọc cây, không có nhà minh hoạ. */
  readonly rimMask: Uint8Array | null = null;
  /** Ô gốc trong bản đồ cha: cây và nhà minh hoạ mọc giống hệt bản đồ cha. */
  private hc = 0;
  private hr = 0;
  private treeAddsByCell = new Map<number, Tree[]>();
  private decorCache = new Map<number, { rev: number; b: Building | null }>();
  private listeners: ((c: Change[]) => void)[] = [];
  revision = 0;

  constructor(data: WorldData, repoEdits?: EditsFile) {
    this.meta = data.meta;
    this.cols = data.meta.cols;
    this.rows = data.meta.rows;
    this.cell = data.meta.cellSize;
    this.width = this.cols * this.cell;
    this.height = this.rows * this.cell;
    this.water = data.water;
    this.base = {
      terrain: data.terrain,
      roads: new Map(data.roads.map((r) => [r.id, r])),
      buildings: new Map(data.buildings.map((b) => [b.id, b])),
      places: new Map(data.places.map((p) => [p.id, p])),
      treeAdds: new Map(),
      treeClear: new Set(),
    };
    this.repoEdits = repoEdits;
    this.under = cloneLayer(this.base);
    if (repoEdits) applyEdits(this.under, repoEdits, this.cols, this.rows);
    this.cur = cloneLayer(this.under);
    this.roadMask = new Uint8Array(this.cols * this.rows);
    this.buildingMask = new Uint8Array(this.cols * this.rows);
    const off = data.meta.parent?.offset;
    if (off) {
      this.hc = Math.round(off.x / this.cell);
      this.hr = Math.round(off.y / this.cell);
    }
    if (data.meta.island && data.meta.island.length >= 6) this.rimMask = rimCells(data.meta.island, this.cols, this.rows, this.cell);
    this.reindex();
  }

  private reindex() {
    this.roadMask.fill(0);
    this.buildingMask.fill(0);
    this.roadIndex.clear();
    this.buildingIndex.clear();
    this.placeIndex.clear();
    this.waterIndex.clear();
    for (const r of this.cur.roads.values()) this.indexRoad(r, 1);
    for (const b of this.cur.buildings.values()) this.indexBuilding(b, 1);
    for (const p of this.cur.places.values()) this.placeIndex.insert(p.id, p, { x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    for (const w of this.water) this.waterIndex.insert(w.id, w, pad(bbox(w.p), w.w));
    this.treeAddsByCell.clear();
    for (const t of this.cur.treeAdds.values()) this.indexTree(t, 1);
  }

  private indexRoad(r: Road, d: 1 | -1) {
    if (d > 0) this.roadIndex.insert(r.id, r, pad(bbox(r.p), r.w / 2 + 1));
    else this.roadIndex.remove(r.id);
    if (r.c === 'path' || r.c === 'footway' || r.c === 'steps') return;
    forEachCellOnPolyline(this.cols, this.rows, this.cell, r.p, r.w + 1.5, (i) => {
      this.roadMask[i] = Math.max(0, this.roadMask[i] + d);
    });
  }

  private indexBuilding(b: Building, d: 1 | -1) {
    if (d > 0) this.buildingIndex.insert(b.id, b, bbox(b.p));
    else this.buildingIndex.remove(b.id);
    forEachCellInRings(this.cols, this.rows, this.cell, [b.p], (i) => {
      this.buildingMask[i] = Math.max(0, this.buildingMask[i] + d);
    });
    // Ô nhỏ hơn nhà: đánh dấu cả ô chứa tâm và các đỉnh.
    for (let i = 0; i < b.p.length; i += 2) {
      const idx = this.cellIndex(b.p[i], b.p[i + 1]);
      if (idx >= 0) this.buildingMask[idx] = Math.max(0, this.buildingMask[idx] + d);
    }
  }

  private indexTree(t: Tree, d: 1 | -1) {
    const idx = this.cellIndex(t.x, t.y);
    if (idx < 0) return;
    const list = this.treeAddsByCell.get(idx) ?? [];
    if (d > 0) list.push(t);
    else {
      const i = list.findIndex((o) => o.id === t.id);
      if (i >= 0) list.splice(i, 1);
    }
    if (list.length) this.treeAddsByCell.set(idx, list);
    else this.treeAddsByCell.delete(idx);
  }

  // ---------- Đọc ----------
  get terrain(): Uint8Array {
    return this.cur.terrain;
  }

  cellIndex(x: number, y: number): number {
    const c = Math.floor(x / this.cell);
    const r = Math.floor(y / this.cell);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return r * this.cols + c;
  }

  kindAt(x: number, y: number): number {
    const i = this.cellIndex(x, y);
    return i < 0 ? K.void : this.cur.terrain[i];
  }

  kindAtCell(col: number, row: number): number {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return K.void;
    return this.cur.terrain[row * this.cols + col];
  }

  roads(): IterableIterator<Road> {
    return this.cur.roads.values();
  }
  buildings(): IterableIterator<Building> {
    return this.cur.buildings.values();
  }
  places(): IterableIterator<Place> {
    return this.cur.places.values();
  }
  getRoad(id: string) {
    return this.cur.roads.get(id);
  }
  getBuilding(id: string): Building | undefined {
    const b = this.cur.buildings.get(id);
    if (b || !WorldModel.isDecor(id)) return b;
    const idx = Number(id.slice(1));
    const c = idx % this.cols;
    return this.decorAt(c, (idx - c) / this.cols) ?? undefined;
  }

  /** Nhà minh hoạ tự sinh có id "d" + chỉ số ô. */
  static isDecor(id: string): boolean {
    return /^d\d+$/.test(id);
  }

  /**
   * Nhà minh hoạ ở một ô làng chưa có nhà trên OSM (như cây: tự sinh, cố định
   * theo ô, không lưu file). Dọn ô bằng công cụ Xoá/Dọn để bỏ; "Biến thành nhà
   * thật" trong trình sửa để đặt tên, sửa và lưu vào edits.json.
   */
  decorAt(col: number, row: number): Building | null {
    if (col < 2 || row < 2 || col >= this.cols - 2 || row >= this.rows - 2) return null;
    const idx = row * this.cols + col;
    const hit = this.decorCache.get(idx);
    if (hit && hit.rev === this.revision) return hit.b;
    const b = this.makeDecor(col, row, idx);
    if (this.decorCache.size > 60000) this.decorCache.clear();
    this.decorCache.set(idx, { rev: this.revision, b });
    return b;
  }

  private makeDecor(col: number, row: number, idx: number): Building | null {
    const dens = KINDS[this.cur.terrain[idx]]?.houses;
    if (!dens || this.cur.treeClear.has(idx) || this.roadMask[idx] || this.buildingMask[idx] || this.rimMask?.[idx]) return null;
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++) for (let dc = -2; dc <= 2 && !near; dc++) if (this.roadMask[idx + dr * this.cols + dc]) near = true;
    if (hash01(col + this.hc, row + this.hr, 77) >= (near ? dens : dens * 0.33)) return null;
    const cell = this.cell;
    const w = 3.4 + Math.floor(hash01(col + this.hc, row + this.hr, 78) * 3) * 0.5;
    const d = 3.6 + Math.floor(hash01(col + this.hc, row + this.hr, 79) * 3) * 0.5;
    const x0 = Math.round((col * cell + (cell - w) / 2) * 10) / 10;
    const y0 = Math.round((row * cell + (cell - d) / 2) * 10) / 10;
    const hf = hash01(col + this.hc, row + this.hr, 80);
    const l = hf < 0.35 ? 1 : hf < 0.75 ? 2 : hf < 0.95 ? 3 : 4;
    const hr = hash01(col + this.hc, row + this.hr, 81);
    const r: RoofStyle = l <= 2 && hr < 0.5 ? 'gable' : l <= 2 && hr < 0.62 ? 'hip' : 'flat';
    return {
      id: `d${idx}`,
      t: 'house',
      l,
      h: Math.round((l * 3.3 + 0.8) * 10) / 10,
      r,
      roof: DECOR_ROOFS[Math.floor(hash01(col + this.hc, row + this.hr, 82) * DECOR_ROOFS.length)],
      wall: DECOR_WALLS[Math.floor(hash01(col + this.hc, row + this.hr, 83) * DECOR_WALLS.length)],
      p: [x0, y0, x0 + w, y0, x0 + w, y0 + d, x0, y0 + d],
    };
  }
  getPlace(id: string) {
    return this.cur.places.get(id);
  }
  /** Đối tượng có phải của OSM gốc (không phải team thêm)? */
  isFromOsm(id: string): boolean {
    return this.base.roads.has(id) || this.base.buildings.has(id) || this.base.places.has(id);
  }

  /** Cây trong một ô: cây tự mọc theo loại đất + cây team trồng thêm. */
  treesInCell(col: number, row: number, out: Tree[] = []): Tree[] {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return out;
    const idx = row * this.cols + col;
    const added = this.treeAddsByCell.get(idx);
    if (added) out.push(...added);
    if (this.cur.treeClear.has(idx) || this.roadMask[idx] || this.buildingMask[idx] || this.rimMask?.[idx]) return out;
    const kind = this.cur.terrain[idx];
    const density = KINDS[kind]?.trees ?? 0;
    if (!density) return out;
    const h = hash01(col + this.hc, row + this.hr, 1);
    if (h >= density) return out;
    if (KINDS[kind]?.houses && this.decorAt(col, row)) return out;
    const n = density > 0.9 && hash01(col + this.hc, row + this.hr, 7) < 0.3 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const jx = hash01(col + this.hc, row + this.hr, 11 + i);
      const jy = hash01(col + this.hc, row + this.hr, 23 + i);
      const x = (col + 0.18 + jx * 0.64) * this.cell;
      const y = (row + 0.18 + jy * 0.64) * this.cell;
      out.push({ id: `c${idx}.${i}`, x, y, v: variantFor(kind, hash01(col + this.hc, row + this.hr, 31 + i)), s: (0.78 + hash01(col + this.hc, row + this.hr, 41 + i) * 0.45) * (i ? 0.75 : 1) });
    }
    return out;
  }

  // ---------- Ghi (mọi chỉnh sửa đi qua đây) ----------
  onChange(fn: (c: Change[]) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((f) => f !== fn);
    };
  }

  private emit(c: Change[]) {
    if (!c.length) return;
    this.revision++;
    for (const fn of this.listeners) fn(c);
  }

  /** Đặt loại đất cho các ô; trả về danh sách [ô, loại cũ] để hoàn tác. */
  setCells(list: [number, number][]): [number, number][] {
    const old: [number, number][] = [];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [idx, kind] of list) {
      if (idx < 0 || idx >= this.cur.terrain.length) continue;
      const prev = this.cur.terrain[idx];
      if (prev === kind) continue;
      old.push([idx, prev]);
      this.cur.terrain[idx] = kind;
      const c = idx % this.cols;
      const r = (idx - c) / this.cols;
      x0 = Math.min(x0, c);
      x1 = Math.max(x1, c + 1);
      y0 = Math.min(y0, r);
      y1 = Math.max(y1, r + 1);
    }
    if (old.length) this.emit([{ kind: 'terrain', rect: { x0: x0 * this.cell, y0: y0 * this.cell, x1: x1 * this.cell, y1: y1 * this.cell } }]);
    return old;
  }

  /** Thêm hoặc thay một con đường; trả về bản cũ (nếu có) để hoàn tác. */
  putRoad(r: Road): Road | undefined {
    const old = this.cur.roads.get(r.id);
    if (old) this.indexRoad(old, -1);
    this.cur.roads.set(r.id, r);
    this.indexRoad(r, 1);
    this.emit([{ kind: 'roads', rect: union(old && pad(bbox(old.p), old.w + 3), pad(bbox(r.p), r.w + 3)) }]);
    return old;
  }

  deleteRoad(id: string): Road | undefined {
    const old = this.cur.roads.get(id);
    if (!old) return;
    this.indexRoad(old, -1);
    this.cur.roads.delete(id);
    this.emit([{ kind: 'roads', rect: pad(bbox(old.p), old.w + 3) }]);
    return old;
  }

  putBuilding(b: Building): Building | undefined {
    const old = this.cur.buildings.get(b.id);
    if (old) this.indexBuilding(old, -1);
    this.cur.buildings.set(b.id, b);
    this.indexBuilding(b, 1);
    this.emit([{ kind: 'buildings', rect: union(old && pad(bbox(old.p), old.h + 4), pad(bbox(b.p), b.h + 4)) }]);
    return old;
  }

  deleteBuilding(id: string): Building | undefined {
    const old = this.cur.buildings.get(id);
    if (!old) return;
    this.indexBuilding(old, -1);
    this.cur.buildings.delete(id);
    this.emit([{ kind: 'buildings', rect: pad(bbox(old.p), old.h + 4) }]);
    return old;
  }

  putPlace(p: Place): Place | undefined {
    const old = this.cur.places.get(p.id);
    this.cur.places.set(p.id, p);
    this.placeIndex.insert(p.id, p, { x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    this.emit([{ kind: 'places', rect: { x0: p.x - 50, y0: p.y - 50, x1: p.x + 50, y1: p.y + 50 } }]);
    return old;
  }

  deletePlace(id: string): Place | undefined {
    const old = this.cur.places.get(id);
    if (!old) return;
    this.cur.places.delete(id);
    this.placeIndex.remove(id);
    this.emit([{ kind: 'places', rect: { x0: old.x - 50, y0: old.y - 50, x1: old.x + 50, y1: old.y + 50 } }]);
    return old;
  }

  addTree(t: Tree) {
    this.cur.treeAdds.set(t.id, t);
    this.indexTree(t, 1);
    this.emit([{ kind: 'trees', rect: { x0: t.x - 8, y0: t.y - 8, x1: t.x + 8, y1: t.y + 8 } }]);
  }

  removeTree(id: string): Tree | undefined {
    const t = this.cur.treeAdds.get(id);
    if (!t) return;
    this.cur.treeAdds.delete(id);
    this.indexTree(t, -1);
    this.emit([{ kind: 'trees', rect: { x0: t.x - 8, y0: t.y - 8, x1: t.x + 8, y1: t.y + 8 } }]);
    return t;
  }

  /** Bật/tắt cây tự mọc ở một ô; trả về trạng thái cũ. */
  setTreeCleared(idx: number, cleared: boolean): boolean {
    const was = this.cur.treeClear.has(idx);
    if (was === cleared) return was;
    if (cleared) this.cur.treeClear.add(idx);
    else this.cur.treeClear.delete(idx);
    const c = idx % this.cols;
    const r = (idx - c) / this.cols;
    this.emit([{ kind: 'trees', rect: { x0: c * this.cell - 8, y0: r * this.cell - 8, x1: (c + 1) * this.cell + 8, y1: (r + 1) * this.cell + 8 } }]);
    return was;
  }

  // ---------- Xuất chỉnh sửa ----------
  /** Khác biệt giữa thế giới hiện tại và một lớp tham chiếu. */
  private diff(ref: Layer): EditsFile {
    const e = emptyEdits(this.meta.id);
    const cells = new Map<number, number>();
    const a = ref.terrain;
    const b = this.cur.terrain;
    for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) cells.set(i, b[i]);
    e.terrain = encodeTerrainRuns(cells, this.cols);
    const d = <T extends { id: string }>(r: Map<string, T>, c: Map<string, T>, out: { add: T[]; remove: string[]; update: Record<string, Partial<T>> }) => {
      for (const [id, o] of c) {
        const old = r.get(id);
        if (!old) out.add.push(o);
        else if (!same(old, o)) {
          const patch: Record<string, unknown> = {};
          for (const k of new Set([...Object.keys(old), ...Object.keys(o)])) {
            const ov = (o as Record<string, unknown>)[k];
            if (!same((old as Record<string, unknown>)[k], ov)) patch[k] = ov ?? null;
          }
          out.update[id] = patch as Partial<T>;
        }
      }
      for (const id of r.keys()) if (!c.has(id)) out.remove.push(id);
    };
    d(ref.roads, this.cur.roads, e.roads);
    d(ref.buildings, this.cur.buildings, e.buildings);
    d(ref.places, this.cur.places, e.places);
    for (const t of this.cur.treeAdds.values()) if (!ref.treeAdds.has(t.id)) e.trees.add.push([Math.round(t.x * 10) / 10, Math.round(t.y * 10) / 10, t.v]);
    for (const c of this.cur.treeClear) if (!ref.treeClear.has(c)) e.trees.clear.push(c);
    e.trees.clear.sort((x, y) => x - y);
    return e;
  }

  /** Toàn bộ chỉnh sửa so với OSM (để ghi vào edits.json của repo). */
  exportAll(): EditsFile {
    return this.diff(this.base);
  }

  /** Bản nháp: chỉnh sửa của người đang dùng so với edits.json của repo. */
  exportDraft(): EditsFile {
    return this.diff(this.under);
  }

  /** Nạp bản nháp (từ localStorage hoặc file) lên trên dữ liệu repo. */
  loadDraft(e: EditsFile) {
    this.cur = cloneLayer(this.under);
    applyEdits(this.cur, e, this.cols, this.rows);
    this.reindex();
    this.emit([{ kind: 'terrain', rect: { x0: 0, y0: 0, x1: this.width, y1: this.height } }]);
  }

  /**
   * Đặt lớp chỉnh sửa chung của team (bản nháp của những người khác) nằm giữa
   * edits.json của repo và bản nháp của mình. Bản nháp của mình được giữ nguyên.
   */
  setShared(shared: EditsFile | null) {
    const mine = this.exportDraft();
    this.under = cloneLayer(this.base);
    if (this.repoEdits) applyEdits(this.under, this.repoEdits, this.cols, this.rows);
    if (shared) applyEdits(this.under, shared, this.cols, this.rows);
    this.loadDraft(mine);
  }

  /** Bỏ bản nháp, quay về dữ liệu repo. */
  resetDraft() {
    this.loadDraft(emptyEdits(this.meta.id));
  }

  /** Thay toàn bộ lớp chỉnh sửa (ví dụ nhập edits.json đầy đủ). */
  loadAll(e: EditsFile) {
    this.cur = cloneLayer(this.base);
    applyEdits(this.cur, e, this.cols, this.rows);
    this.reindex();
    this.emit([{ kind: 'terrain', rect: { x0: 0, y0: 0, x1: this.width, y1: this.height } }]);
  }
}

function pad(b: BBox, d: number): BBox {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

function union(a: BBox | undefined, b: BBox): BBox {
  if (!a) return b;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

function variantFor(kind: number, h: number): TreeV {
  switch (kind) {
    case K.forest:
      return h < 0.62 ? TreeV.Acacia : h < 0.82 ? TreeV.Round : TreeV.Pine;
    case K.orchard:
      return h < 0.75 ? TreeV.Fruit : TreeV.Banana;
    case K.residential:
    case K.commercial:
      return h < 0.4 ? TreeV.Round : h < 0.7 ? TreeV.Banana : TreeV.Palm;
    case K.campus:
    case K.park:
      return h < 0.55 ? TreeV.Round : h < 0.8 ? TreeV.Palm : TreeV.Pine;
    case K.scrub:
    case K.wetland:
      return h < 0.75 ? TreeV.Bush : TreeV.Round;
    case K.cemetery:
      return h < 0.5 ? TreeV.Pine : TreeV.Round;
    case K.restricted:
      return h < 0.7 ? TreeV.Acacia : TreeV.Bush;
    default:
      return h < 0.6 ? TreeV.Round : h < 0.8 ? TreeV.Bush : TreeV.Palm;
  }
}

/** Đánh dấu ô có phần nằm sát mép đảo (trong vòng 4 m quanh viền). */
function rimCells(island: number[], cols: number, rows: number, cell: number): Uint8Array {
  const m = new Uint8Array(cols * rows);
  const n = island.length;
  const pad = 4;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ax = island[j];
    const ay = island[j + 1];
    const bx = island[i];
    const by = island[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
    for (let k = 0; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / steps;
      const y = ay + ((by - ay) * k) / steps;
      const c0 = Math.max(0, Math.floor((x - pad) / cell));
      const c1 = Math.min(cols - 1, Math.floor((x + pad) / cell));
      const r0 = Math.max(0, Math.floor((y - pad) / cell));
      const r1 = Math.min(rows - 1, Math.floor((y + pad) / cell));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) m[r * cols + c] = 1;
    }
  }
  return m;
}
