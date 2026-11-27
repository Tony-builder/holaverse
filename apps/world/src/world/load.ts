import { makeColorToKind } from './kinds';
import { parseEdits, type EditsFile } from './edits';
import type { Building, Place, Road, Waterway, WorldData, WorldMeta, ZoneEntry, ZoneIndex } from './types';

/** Đọc danh sách khu (worlds/index.json); không có thì null (dùng bản đồ Hòa Lạc đầy đủ). */
export async function loadZoneIndex(base: string): Promise<ZoneIndex | null> {
  const idx = await getJson<ZoneIndex | null>(new URL('index.json', new URL(base, document.baseURI)).toString(), null);
  return idx && Array.isArray(idx.zones) && idx.zones.length ? idx : null;
}

const ZONE_KEY = 'holaverse:zone';

/** Chọn khu: theo #khu=… hoặc ?khu=… trên địa chỉ, rồi khu mở lần trước, rồi khu mặc định. */
export function pickZone(idx: ZoneIndex | null, loc: { hash: string; search: string }): ZoneEntry | null {
  if (!idx) return null;
  let last: string | null = null;
  try {
    last = localStorage.getItem(ZONE_KEY);
  } catch {
    /* trình duyệt chặn bộ nhớ */
  }
  const want = new URLSearchParams(loc.hash.replace(/^#/, '')).get('khu') ?? new URLSearchParams(loc.search).get('khu') ?? last ?? idx.default;
  const z = idx.zones.find((q) => q.id === want) ?? idx.zones.find((q) => q.id === idx.default) ?? idx.zones[0];
  rememberZone(z.id);
  return z;
}

/** Nhớ khu đang xem cho lần mở sau (bỏ qua nếu trình duyệt chặn bộ nhớ). */
export function rememberZone(id: string) {
  try {
    localStorage.setItem(ZONE_KEY, id);
  } catch {
    /* bỏ qua */
  }
}

/** Tải một thế giới từ thư mục `base` (ví dụ "worlds/hoalac/"). */
export async function loadWorld(base: string, onProgress?: (msg: string) => void): Promise<{ data: WorldData; edits: EditsFile }> {
  const url = (f: string) => new URL(f, new URL(base, document.baseURI)).toString();
  onProgress?.('Đang tải bản đồ…');
  const meta = (await (await fetch(url('world.json'))).json()) as WorldMeta;
  const [terrain, roads, buildings, places, water, editsRaw] = await Promise.all([
    loadTerrain(url(meta.files.terrain), meta.cols, meta.rows),
    getJson<Road[]>(url(meta.files.roads), []),
    getJson<Building[]>(url(meta.files.buildings), []),
    getJson<Place[]>(url(meta.files.places), []),
    getJson<Waterway[]>(url(meta.files.water), []),
    getJson<unknown>(url(meta.files.edits), null),
  ]);
  onProgress?.('Đang dựng thế giới…');
  return {
    data: { meta, terrain, roads, buildings, places, water },
    edits: parseEdits(editsRaw, meta.id),
  };
}

async function getJson<T>(u: string, fallback: T): Promise<T> {
  try {
    const r = await fetch(u);
    if (!r.ok) return fallback;
    return (await r.json()) as T;
  } catch {
    return fallback;
  }
}

/** Đọc terrain.png thành mảng loại đất. */
export async function loadTerrain(u: string, cols: number, rows: number): Promise<Uint8Array> {
  // Tải bằng fetch rồi giải mã: chạy được cả nơi chính sách bảo mật chặn <img> từ file riêng.
  const blob = await (await fetch(u)).blob();
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    return decodeTerrainImage(bmp, cols, rows);
  }
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return decodeTerrainImage(img, cols, rows);
}

export function decodeTerrainImage(img: CanvasImageSource, cols: number, rows: number): Uint8Array {
  const cvs = document.createElement('canvas');
  cvs.width = cols;
  cvs.height = rows;
  const ctx = cvs.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, cols, rows);
  const d = ctx.getImageData(0, 0, cols, rows).data;
  const toKind = makeColorToKind();
  const out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = toKind(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  return out;
}
