import type { Building, Place, Road } from './types';

/**
 * Lớp chỉnh tay của team, nằm đè lên dữ liệu OSM.
 *
 * OSM được tải lại định kỳ (npm run osm:build) và không bao giờ ghi đè lớp này.
 * Đối tượng thêm mới có id bắt đầu bằng "e-"; đối tượng OSM giữ id gốc
 * ("w123" = way 123) nên vẫn sửa, xoá được sau mỗi lần cập nhật OSM.
 */
export interface EditsFile {
  version: 1;
  world: string;
  /** Các đoạn ô đã tô lại: [hàng, cột bắt đầu, số ô, mã loại đất]. */
  terrain: [number, number, number, number][];
  roads: { add: Road[]; remove: string[]; update: Record<string, Partial<Road>> };
  buildings: { add: Building[]; remove: string[]; update: Record<string, Partial<Building>> };
  /** Cây trồng thêm [x, y, kiểu], và các ô bỏ cây tự mọc (chỉ số ô). */
  trees: { add: [number, number, number][]; clear: number[] };
  places: { add: Place[]; remove: string[]; update: Record<string, Partial<Place>> };
}

export function emptyEdits(world: string): EditsFile {
  return {
    version: 1,
    world,
    terrain: [],
    roads: { add: [], remove: [], update: {} },
    buildings: { add: [], remove: [], update: {} },
    trees: { add: [], clear: [] },
    places: { add: [], remove: [], update: {} },
  };
}

/** Kiểm tra và chuẩn hoá file edits đọc từ đĩa hoặc người dùng nhập. */
export function parseEdits(raw: unknown, world: string): EditsFile {
  const e = emptyEdits(world);
  if (!raw || typeof raw !== 'object') return e;
  const r = raw as Partial<EditsFile>;
  if (r.world && r.world !== world) throw new Error(`File chỉnh sửa thuộc thế giới "${r.world}", không phải "${world}"`);
  if (Array.isArray(r.terrain)) e.terrain = r.terrain.filter((t) => Array.isArray(t) && t.length === 4 && t.every(Number.isFinite)) as EditsFile['terrain'];
  for (const k of ['roads', 'buildings', 'places'] as const) {
    const s = r[k] as { add?: unknown[]; remove?: unknown[]; update?: Record<string, unknown> } | undefined;
    if (!s) continue;
    if (Array.isArray(s.add)) (e[k].add as unknown[]) = s.add.filter((o) => o && typeof o === 'object' && typeof (o as { id?: unknown }).id === 'string');
    if (Array.isArray(s.remove)) e[k].remove = s.remove.filter((x): x is string => typeof x === 'string');
    if (s.update && typeof s.update === 'object') (e[k].update as Record<string, unknown>) = { ...s.update };
  }
  if (r.trees) {
    if (Array.isArray(r.trees.add)) e.trees.add = r.trees.add.filter((t) => Array.isArray(t) && t.length === 3 && t.every(Number.isFinite));
    if (Array.isArray(r.trees.clear)) e.trees.clear = r.trees.clear.filter(Number.isFinite);
  }
  return e;
}

/** Nén bản đồ ô → loại đất thành các đoạn liên tiếp theo hàng. */
export function encodeTerrainRuns(cells: Map<number, number>, cols: number): EditsFile['terrain'] {
  const idx = [...cells.keys()].sort((a, b) => a - b);
  const runs: EditsFile['terrain'] = [];
  for (let i = 0; i < idx.length; ) {
    const start = idx[i];
    const kind = cells.get(start)!;
    const row = Math.floor(start / cols);
    let len = 1;
    while (
      i + len < idx.length &&
      idx[i + len] === start + len &&
      cells.get(idx[i + len]) === kind &&
      Math.floor(idx[i + len] / cols) === row
    )
      len++;
    runs.push([row, start - row * cols, len, kind]);
    i += len;
  }
  return runs;
}

export function decodeTerrainRuns(runs: EditsFile['terrain'], cols: number, rows: number): Map<number, number> {
  const m = new Map<number, number>();
  for (const [row, col, len, kind] of runs) {
    if (row < 0 || row >= rows) continue;
    for (let c = Math.max(0, col); c < Math.min(cols, col + len); c++) m.set(row * cols + c, kind);
  }
  return m;
}

/**
 * Gộp hai lớp chỉnh sửa (lớp sau đè lớp trước). Dùng để gộp bản nháp của
 * một người vào edits.json chung của repo trước khi xuất file.
 */
export function mergeEdits(a: EditsFile, b: EditsFile, cols: number, rows: number): EditsFile {
  const out = emptyEdits(a.world);
  const cells = decodeTerrainRuns(a.terrain, cols, rows);
  for (const [k, v] of decodeTerrainRuns(b.terrain, cols, rows)) cells.set(k, v);
  out.terrain = encodeTerrainRuns(cells, cols);
  for (const k of ['roads', 'buildings', 'places'] as const) {
    const add = new Map<string, unknown>();
    for (const o of a[k].add) add.set(o.id, o);
    const remove = new Set(a[k].remove);
    const update: Record<string, Record<string, unknown>> = { ...(a[k].update as Record<string, Record<string, unknown>>) };
    for (const id of b[k].remove) {
      if (add.has(id)) add.delete(id);
      else remove.add(id);
      delete update[id];
    }
    for (const o of b[k].add) add.set(o.id, o);
    for (const [id, u] of Object.entries(b[k].update as Record<string, Record<string, unknown>>)) {
      if (add.has(id)) add.set(id, { ...(add.get(id) as object), ...u });
      else update[id] = { ...(update[id] ?? {}), ...u };
    }
    (out[k].add as unknown[]) = [...add.values()];
    out[k].remove = [...remove];
    (out[k].update as Record<string, unknown>) = update;
  }
  const trees = new Map<string, [number, number, number]>();
  for (const t of a.trees.add.concat(b.trees.add)) trees.set(`${t[0]},${t[1]}`, t);
  out.trees.add = [...trees.values()];
  out.trees.clear = [...new Set(a.trees.clear.concat(b.trees.clear))].sort((x, y) => x - y);
  return out;
}

export function countEdits(e: EditsFile): number {
  let n = e.terrain.reduce((s, r) => s + r[2], 0);
  for (const k of ['roads', 'buildings', 'places'] as const) n += e[k].add.length + e[k].remove.length + Object.keys(e[k].update).length;
  return n + e.trees.add.length + e.trees.clear.length;
}

let seq = 0;
export function newId(): string {
  seq = (seq + 1) % 1296;
  return `e-${Date.now().toString(36)}${seq.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
}
