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

/**
 * Dáng toà Alpha theo bản vẽ mặt đứng: 33 mô-đun vuông dọc chiều dài (mỗi ô ≈ 1 tầng).
 * Đuôi (x âm) bậc thang từ 1 lên 7 tầng; đầu (x dương, phía hồ) cao 7 tầng đua ra.
 */
function alphaParts(L: number, D: number): Partial<Part>[] {
  const M = L / 33;
  const FH = M; // ô vuông: cao tầng bằng bề rộng ô
  const white = '#f2f2ee';
  const rail = '#d9dcdc';
  const base: Partial<Part> = { facade: 'checker', roof: 'garden', wall: white, trim: rail, roofColor: '#cfd3d6' };
  const glass: Partial<Part> = { facade: 'glass', roof: 'flat', wall: '#e4e7e9', trim: rail, roofColor: '#cfd3d6' };
  const seg = (name: string, m0: number, m1: number, floors: number, z = 0, extra: Partial<Part> = {}): Partial<Part> => ({
    ...base,
    name,
    x: -L / 2 + ((m0 + m1) / 2) * M,
    y: 0,
    w: (m1 - m0) * M + 0.02,
    d: D,
    z: z * FH,
    floors,
    // Khối kính chân nhà cao đúng bằng số tầng để khối trên đặt khít lên; khối có mái thì cộng lan can.
    h: floors * FH + (extra.facade === 'glass' ? 0 : z + floors === 7 ? 0.9 : 0.6),
    ...extra,
  });
  return [
    // Đuôi bậc thang (phía tây nam).
    seg('Bậc 1 tầng', 0, 1, 1),
    seg('Bậc 2 tầng', 1, 2, 2),
    seg('Bậc 3 tầng', 2, 3.5, 3),
    seg('Bậc 4 tầng', 3.5, 5, 4),
    seg('Bậc 5 tầng', 5, 6.5, 5),
    seg('Bậc 6 tầng', 6.5, 8.6, 6),
    // Đỉnh 7 tầng, tầng trệt kính.
    seg('Sảnh kính tây', 8.6, 13.7, 1, 0, glass),
    seg('Đỉnh 7 tầng', 8.6, 13.7, 6, 1),
    // Cổng xuyên qua nhà: 2 tầng dưới để trống.
    seg('Cổng vào trường (trên cổng)', 13.7, 18.7, 5, 2),
    // Hạ dần xuống "cổ" chuồn chuồn.
    seg('Sảnh kính đông', 18.7, 23.7, 1, 0, glass),
    seg('Bậc 6 tầng (đông)', 18.7, 21.3, 5, 1),
    seg('Bậc 5 tầng (đông)', 21.3, 23.7, 4, 1),
    seg('Eo 4 tầng', 23.7, 28, 4),
    // Đầu phía hồ: chân kính 2 tầng, khối 5 tầng phía trên đua ra.
    seg('Chân kính đầu hồi', 28, 31, 2, 0, glass),
    seg('Đầu 7 tầng đua ra', 28, 33, 5, 2),
    // Chữ "FPT UNIVERSITY" dựng trên bồn cỏ trước nhà (như ảnh từ đường vào).
    { name: 'Chữ FPT UNIVERSITY', x: L * 0.16, y: D / 2 + 16, w: 34, d: 1, z: 0, floors: 1, h: 1.6, facade: 'plain', roof: 'flat', wall: '#f2f2ee', trim: '#f2f2ee', roofColor: '#e8e8e4', sign: 'FPT UNIVERSITY', signColor: '#f26f21' },
  ];
}

const designs: Record<string, { id: string; name: string; make: Design; note?: string; refs?: string[] }> = {
  Alpha: {
    id: 'fpt-alpha',
    name: 'Toà Alpha',
    // Toà hành chính ĐH FPT (VTN Architects, KTS Võ Trọng Nghĩa, 2017): bê tông trắng, mặt ô cờ đặc–rỗng,
    // mỗi ô rỗng là cửa sổ lùi vào có một cây; dáng "chuồn chuồn" bậc thang lên 7 tầng, mái vườn bậc,
    // cổng xuyên qua giữa nhà, đầu phía hồ cao 7 tầng có phần đua ra. Mặt cắt theo bản vẽ đứng đăng trên ArchDaily.
    make: (L, D) => alphaParts(L, D),
    note: 'Dựng theo thiết kế thật của VTN Architects (2017, 7 tầng): bê tông trắng, mặt ô cờ đặc–rỗng có cây trong từng ô cửa, mái vườn bậc thang, cổng xuyên giữa nhà, đầu phía hồ đua ra trên chân kính. Chữ FPT UNIVERSITY màu cam đặt ở bồn cỏ trước nhà, không gắn lên toà. Số mô-đun theo bản vẽ mặt đứng; cần ảnh gần để chỉnh đúng vị trí cổng.',
    refs: ['https://www.archdaily.com/882225/fpt-university-administrative-building-vtn-architects', 'https://www.dezeen.com/2017/10/20/vo-trong-nghia-trees-chequerboard-facade-fpt-university-hanoi/'],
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
    for (const k of ['x', 'y', 'w', 'd', 'h', 'z'] as const) p[k] = Math.round(p[k] * 10) / 10;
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
    ...(spec.refs ? { refs: spec.refs } : {}),
    note: spec.note ?? 'Bản phác từ chân đế OpenStreetMap và ảnh trên không của bản đồ trường. Cần đối chiếu ảnh 4 góc (HV-13): số tầng, màu, hình khối.',
  });
}
landmarks.push(...vnuLandmarks(buildings));
landmarks.sort((a, b) => a.id.localeCompare(b.id));
const file: LandmarksFile = { version: 1, world: 'hoalac', layer: 'landmarks', landmarks };
mkdirSync(join(worldDir, 'layers'), { recursive: true });
writeFileSync(join(worldDir, 'layers/landmarks.json'), JSON.stringify(file, null, 1) + '\n');
console.log(`Đã phác ${landmarks.length} công trình: ${landmarks.map((l) => l.name).join(', ')}`);
