/**
 * Đọc lớp phủ mặt đất ESA WorldCover 10 m (ảnh vệ tinh Sentinel, giấy phép CC BY 4.0)
 * rồi đổi sang lưới 5 m của HolaVerse. Dùng để lấp chỗ OpenStreetMap chưa vẽ
 * ruộng, rừng, làng (Hòa Lạc gần như chưa có landuse trên OSM).
 *
 *   1. Tải ô ảnh chứa vùng bản đồ vào apps/world/data/landcover/, ví dụ:
 *      https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E105_Map.tif
 *      https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N18E105_Map.tif
 *   2. npm run landcover -w @holaverse/world
 *   3. npm run osm:build -w @holaverse/world   (tự dùng kết quả nếu có)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromArrayBuffer } from 'geotiff';
import { K } from '../../src/world/kinds';
import { frameForBBox, xyToLonLat } from '../../src/world/geo';
import { HOALAC } from '../osm/region';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '../../data/landcover');
const CELL = 5;

/** Lớp WorldCover → loại đất HolaVerse. */
const MAP: Record<number, number> = {
  10: K.forest, // Tree cover
  20: K.scrub, // Shrubland
  30: K.grass, // Grassland
  40: K.paddy, // Cropland (ở Hòa Lạc chủ yếu là lúa)
  50: K.residential, // Built-up
  60: K.bare, // Bare / sparse vegetation
  80: K.water, // Permanent water bodies
  90: K.wetland, // Herbaceous wetland
  95: K.wetland, // Mangroves
  100: K.grass, // Moss and lichen
};

const [S, W, N, E] = HOALAC.bbox;
const frame = frameForBBox(S, W, N, E);
const cols = Math.ceil(frame.width / CELL);
const rows = Math.ceil(frame.height / CELL);
const out = new Uint8Array(cols * rows);

const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.tif+$/i.test(f)) : [];
if (!files.length) {
  console.error(`Không có file .tif trong ${dir}`);
  process.exit(1);
}

for (const f of files) {
  const buf = readFileSync(join(dir, f));
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const img = await tiff.getImage();
  const [ox, oy] = img.getOrigin();
  const [rx, ry] = img.getResolution();
  const iw = img.getWidth();
  const ih = img.getHeight();
  // Cửa sổ pixel của ảnh phủ vùng bản đồ.
  const px0 = Math.max(0, Math.floor((W - ox) / rx) - 1);
  const px1 = Math.min(iw, Math.ceil((E - ox) / rx) + 1);
  const py0 = Math.max(0, Math.floor((N - oy) / ry) - 1);
  const py1 = Math.min(ih, Math.ceil((S - oy) / ry) + 1);
  if (px1 <= px0 || py1 <= py0) {
    console.log(`${f}: không giao vùng bản đồ, bỏ qua`);
    continue;
  }
  const [band] = (await img.readRasters({ window: [px0, py0, px1, py1] })) as unknown as Uint8Array[];
  const ww = px1 - px0;
  let n = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const [lon, lat] = xyToLonLat(frame, (col + 0.5) * CELL, (row + 0.5) * CELL);
      const px = Math.floor((lon - ox) / rx) - px0;
      const py = Math.floor((lat - oy) / ry) - py0;
      if (px < 0 || py < 0 || px >= ww || py >= py1 - py0) continue;
      const v = MAP[band[py * ww + px]];
      if (v !== undefined) {
        out[row * cols + col] = v;
        n++;
      }
    }
  }
  console.log(`${f}: lấy ${n} ô`);
}

/** Lọc đa số 3×3 để bỏ chấm lẻ, cho mảng đất tròn trịa hơn. */
function majority(src: Uint8Array): Uint8Array {
  const dst: Uint8Array = new Uint8Array(src.length);
  const cnt = new Uint8Array(32);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cnt.fill(0);
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= cols) continue;
          cnt[src[rr * cols + cc]]++;
        }
      }
      const self = src[r * cols + c];
      let best = self;
      let bestN = cnt[self];
      for (let k = 0; k < cnt.length; k++) {
        if (cnt[k] > bestN) {
          best = k;
          bestN = cnt[k];
        }
      }
      dst[r * cols + c] = bestN >= 5 ? best : self;
    }
  }
  return dst;
}

let grid = out as Uint8Array;
for (let i = 0; i < 3; i++) grid = majority(grid);

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${HOALAC.id}.bin`), grid);
writeFileSync(
  join(dir, `${HOALAC.id}.json`),
  JSON.stringify({ cols, rows, cell: CELL, bbox: HOALAC.bbox, source: 'ESA WorldCover 10m 2021 v200 (CC BY 4.0)' }, null, 2),
);
const filled = grid.reduce((s, v) => s + (v ? 1 : 0), 0);
console.log(`Ghi ${HOALAC.id}.bin: ${cols} × ${rows}, có dữ liệu ${((filled / grid.length) * 100).toFixed(1)}%`);
