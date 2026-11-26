/**
 * Phác lớp công trình (layer 2): ĐH FPT và các công trình mới của ĐHQGHN (vnu.ts),
 * từ chân đế OpenStreetMap và ảnh.
 *
 *   npm run layers:seed -w @holaverse/world
 *
 * Mỗi toà lấy vị trí, hướng, kích thước từ OSM (hình chữ nhật nhỏ nhất bao chân đế),
 * rồi ghép khối theo mẫu dưới đây (dựa trên ảnh trên không của bản đồ trường).
 * Đây là BẢN PHÁC: team chỉnh tiếp trong Xưởng công trình với ảnh 4 góc (HV-13).
 * Chạy lại sẽ GHI ĐÈ file layers/landmarks.json; chỉ dùng khi bắt đầu từ đầu.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Building } from '../../src/world/types';
import { minRect } from '../../src/landmarks/geometry';
import { defaultPart, type Landmark, type LandmarksFile, type Part } from '../../src/landmarks/types';
import { vnuLandmarks } from './vnu';

const here = dirname(fileURLToPath(import.meta.url));
const worldDir = resolve(here, '../../public/worlds/hoalac');
const buildings = JSON.parse(readFileSync(join(worldDir, 'buildings.json'), 'utf8')) as Building[];
const FLOOR = 3.6;

type Design = (L: number, D: number) => Partial<Part>[];

const WHITE = '#f6f5ef';
const ORANGE = '#ff7a1a';

const designs: Record<string, { id: string; name: string; make: Design }> = {
  Alpha: {
    id: 'fpt-alpha',
    name: 'Toà Alpha',
    make: (L, D) => {
      const parts: Partial<Part>[] = [];
      const core = Math.max(30, L * 0.36);
      const step = (L - core) / 8;
      const d = Math.min(D, 19);
      parts.push({ name: 'Khối giữa', x: 0, y: 0, w: core, d, floors: 6, facade: 'green', roof: 'garden', wall: WHITE, trim: ORANGE, sign: 'ALPHA', signColor: '#ffffff' });
      [5, 4, 3, 2].forEach((fl, k) => {
        const off = core / 2 + step * (k + 0.5);
        for (const side of [-1, 1]) {
          parts.push({ name: `Bậc ${side < 0 ? 'trái' : 'phải'} ${fl} tầng`, x: side * off, y: 0, w: step + 0.02, d, floors: fl, facade: 'green', roof: 'garden', wall: WHITE, trim: ORANGE });
        }
      });
      parts.push({ name: 'Sảnh chính', x: 0, y: d / 2 + 3.2, w: 18, d: 6.4, floors: 1, h: 5, facade: 'glass', roof: 'flat', wall: WHITE, trim: ORANGE, roofColor: '#f2f2ec', sign: 'ĐẠI HỌC FPT', signColor: '#ff7a1a' });
      return parts;
    },
  },
  Beta: {
    id: 'fpt-beta',
    name: 'Toà Beta',
    make: (L, D) => [
      { name: 'Khối chính', x: 0, y: D * 0.17, w: L * 0.96, d: D * 0.62, floors: 5, facade: 'grid', roof: 'parapet', wall: '#5b6168', trim: '#ff8a3d', roofColor: '#c9ced3', sign: 'BETA' },
      { name: 'Khối sau', x: 0, y: -D * 0.32, w: L * 0.7, d: D * 0.3, floors: 4, facade: 'windows', roof: 'solar', wall: '#6b7178', trim: '#ff8a3d', roofColor: '#c9ced3' },
    ],
  },
  Delta: {
    id: 'fpt-delta',
    name: 'Toà Delta',
    make: (L, D) => [
      { name: 'Khối trước', x: 0, y: D * 0.3, w: L * 0.98, d: D * 0.38, floors: 7, facade: 'louver', roof: 'parapet', wall: WHITE, trim: '#e8574a', roofColor: '#d9dee2', sign: 'DELTA' },
      { name: 'Khối sau', x: 0, y: -D * 0.32, w: L * 0.98, d: D * 0.32, floors: 6, facade: 'windows', roof: 'solar', wall: WHITE, trim: '#e8574a', roofColor: '#d9dee2' },
      { name: 'Cầu nối kính', x: 0, y: -D * 0.02, w: L * 0.22, d: D * 0.3, floors: 6, facade: 'glass', roof: 'flat', wall: WHITE, trim: '#e8574a', roofColor: '#eef1f3' },
    ],
  },
  Epsilon: {
    id: 'fpt-epsilon',
    name: 'Toà Epsilon',
    make: (L, D) => {
      const t = Math.min(13, D * 0.27);
      const blue = '#3f9be0';
      return [
        { name: 'Cánh trước', x: 0, y: D / 2 - t / 2, w: L, d: t, floors: 6, facade: 'grid', roof: 'parapet', wall: WHITE, trim: blue, roofColor: '#d6dde3', sign: 'EPSILON' },
        { name: 'Cánh sau', x: 0, y: -D / 2 + t / 2, w: L, d: t, floors: 6, facade: 'grid', roof: 'parapet', wall: WHITE, trim: blue, roofColor: '#d6dde3' },
        { name: 'Cánh trái', x: -L / 2 + t / 2, y: 0, w: t, d: D - 2 * t, floors: 6, facade: 'windows', roof: 'parapet', wall: WHITE, trim: blue, roofColor: '#d6dde3' },
        { name: 'Cánh phải', x: L / 2 - t / 2, y: 0, w: t, d: D - 2 * t, floors: 6, facade: 'windows', roof: 'parapet', wall: WHITE, trim: blue, roofColor: '#d6dde3' },
      ];
    },
  },
  Gamma: {
    id: 'fpt-gamma',
    name: 'Toà Gamma',
    make: (L, D) => [
      { name: 'Cánh trước', x: 0, y: D * 0.33, w: L, d: D * 0.34, floors: 5, facade: 'windows', roof: 'parapet', wall: WHITE, trim: '#3fae5a', roofColor: '#d6dde3', sign: 'GAMMA' },
      { name: 'Cánh bên', x: -L * 0.32, y: -D * 0.17, w: L * 0.36, d: D * 0.66, floors: 5, facade: 'windows', roof: 'solar', wall: WHITE, trim: '#3fae5a', roofColor: '#d6dde3' },
      { name: 'Sảnh kính', x: L * 0.15, y: -D * 0.05, w: L * 0.3, d: D * 0.3, floors: 2, facade: 'glass', roof: 'garden', wall: WHITE, trim: '#3fae5a', roofColor: '#d6dde3' },
    ],
  },
};

const DOM_TRIM: Record<string, string> = { A: '#ff8a3d', B: '#3fb3a8', C: '#3f9be0', D: '#5fae37', E: '#e8577a', F: '#8a6be0', G: '#f2b705', H: '#d9483b' };
for (const k of Object.keys(DOM_TRIM)) {
  designs[`Dom ${k}`] = {
    id: `fpt-dom-${k.toLowerCase()}`,
    name: `Ký túc xá Dom ${k}`,
    make: (L, D) => [
      { name: 'Khối phòng', x: 0, y: 0, w: L, d: D - 1.5, floors: 6, facade: 'balcony', roof: 'parapet', wall: '#fbf7ee', trim: DOM_TRIM[k], roofColor: '#b9c4cc', sign: `DOM ${k}`, signColor: DOM_TRIM[k] },
      { name: 'Lõi thang', x: -L / 2 + 7, y: D / 2 + 0.6, w: 6, d: 3.2, floors: 6, h: 6 * FLOOR + 1.6, facade: 'plain', roof: 'flat', wall: DOM_TRIM[k], trim: DOM_TRIM[k], roofColor: '#e9e4d8' },
    ],
  };
}
for (const n of ['Căng tin 1', 'Căng tin 2']) {
  designs[n] = {
    id: n === 'Căng tin 1' ? 'fpt-cang-tin-1' : 'fpt-cang-tin-2',
    name: n,
    make: (L, D) => [
      { name: 'Nhà ăn', x: 0, y: 0, w: L * 0.94, d: D * 0.82, floors: 2, h: 9, facade: 'shop', roof: 'hip', wall: '#fff3e0', trim: ORANGE, roofColor: '#7f9bb3', sign: n.toUpperCase() },
    ],
  };
}

const landmarks: Landmark[] = [];
for (const b of buildings) {
  if (!b.n || !designs[b.n]) continue;
  const spec = designs[b.n];
  const r = minRect(b.p);
  // Chọn hướng để mặt trước (phía y dương của công trình) quay về phía người xem
  // (đông nam trên bản đồ), nhờ vậy biển tên thấy được ở góc nhìn mặc định.
  let rot = r.deg;
  const fy = [-Math.sin((rot * Math.PI) / 180), Math.cos((rot * Math.PI) / 180)];
  if (fy[0] + fy[1] < 0) rot += 180;
  rot = Math.round((((rot + 180) % 360) + 360) % 360 - 180);
  const parts = spec.make(r.w, r.d).map((o, i) => {
    // Mã khối cố định để chạy lại không đổi file vô cớ.
    const p = defaultPart({ ...o, id: `${spec.id}-${i + 1}` });
    if (o.h === undefined) p.h = Math.round((p.floors * FLOOR + 0.8) * 10) / 10;
    for (const k of ['x', 'y', 'w', 'd', 'h'] as const) p[k] = Math.round(p[k] * 10) / 10;
    return p;
  });
  landmarks.push({
    id: spec.id,
    name: spec.name,
    cluster: 'fpt',
    replaces: [b.id],
    origin: { x: Math.round(r.cx * 10) / 10, y: Math.round(r.cy * 10) / 10 },
    rot,
    parts,
    status: 'draft',
    note: 'Bản phác từ chân đế OpenStreetMap và ảnh trên không của bản đồ trường. Cần đối chiếu ảnh 4 góc (HV-13): số tầng, màu, hình khối.',
  });
}
landmarks.push(...vnuLandmarks(buildings));
landmarks.sort((a, b) => a.id.localeCompare(b.id));
const file: LandmarksFile = { version: 1, world: 'hoalac', layer: 'landmarks', landmarks };
mkdirSync(join(worldDir, 'layers'), { recursive: true });
writeFileSync(join(worldDir, 'layers/landmarks.json'), JSON.stringify(file, null, 1) + '\n');
console.log(`Đã phác ${landmarks.length} công trình: ${landmarks.map((l) => l.name).join(', ')}`);
