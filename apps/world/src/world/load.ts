import { makeColorToKind } from './kinds';
import { parseEdits, type EditsFile } from './edits';
import type { Building, Place, Road, Waterway, WorldData, WorldMeta } from './types';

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
