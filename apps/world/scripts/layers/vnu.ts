/**
 * Bản phác các công trình mới của ĐHQGHN tại Hòa Lạc (cụm "vnu").
 *
 * Nguồn:
 * - Hình khối, màu: ảnh trên không đăng ngày 18/6/2026 trên CafeBiz
 *   (bài "Khám phá đại học rộng nhất Việt Nam tại Hoà Lạc…"), số tầng, diện tích
 *   sàn theo tin của ĐHQGHN và báo chí năm 2025–2026.
 * - Vị trí, chân đế: OpenStreetMap (dữ liệu 11/2026). Khu nào OSM mới chỉ có ranh
 *   giới (Trường ĐH Công nghệ, Zone 3) thì khối được xếp theo ảnh, vị trí từng
 *   khối là phỏng đoán, team chỉnh lại trong Xưởng.
 */
import type { Building } from '../../src/world/types';
import { minRect, rectParts, toLocal } from '../../src/landmarks/geometry';
import { defaultPart, type Landmark, type Part } from '../../src/landmarks/types';

const FLOOR = 3.6;
const SRC = 'https://cafebiz.vn/kham-pha-dai-hoc-rong-nhat-viet-nam-tai-hoa-lac-gap-doi-ho-tay-lien-tuc-xay-cong-trinh-moi-sap-don-nhieu-sinh-vien-hon-harvard-oxford-176260619064512032.chn';
const NOTE_PHOTO = 'Dựng theo ảnh trên không ngày 18/6/2026 (CafeBiz) và tin ĐHQGHN';

/** Khung GPS của thế giới hoalac (world.json). */
const LON0 = 105.465;
const LAT0 = 21.05;
const MLON = 103965.204;
const MLAT = 110717.113;
const ll = (pts: [number, number][]): number[] => pts.flatMap(([lon, lat]) => [(lon - LON0) * MLON, (LAT0 - lat) * MLAT]);

/** Ranh giới khu đất trên OSM (way 1582893822: Trường ĐH Công nghệ; way 1582893778: Zone 3 Trường ĐH KHTN). */
const UET_AREA = ll([
  [105.498988, 20.995309], [105.499038, 20.996256], [105.498962, 20.997248], [105.498869, 20.997712], [105.498658, 20.997829],
  [105.498378, 20.998066], [105.4983, 20.998089], [105.497518, 20.997921], [105.49715, 20.997865], [105.49632, 20.997821],
  [105.496269, 20.997541], [105.496613, 20.997258], [105.496744, 20.99698], [105.496927, 20.99698], [105.497299, 20.996331],
  [105.497042, 20.996208], [105.497082, 20.995725], [105.497278, 20.995663], [105.497549, 20.995086], [105.498048, 20.995039],
  [105.498911, 20.994829],
]);
const ZONE3_AREA = ll([
  [105.504461, 20.999206], [105.504541, 20.999541], [105.504769, 20.999664], [105.505357, 20.999814], [105.505993, 21.000072],
  [105.506478, 21.00036], [105.506709, 21.000543], [105.507205, 21.000157], [105.506835, 20.999879], [105.506676, 20.999451],
  [105.50665, 20.99894], [105.506542, 20.998575], [105.506569, 20.998204], [105.506424, 20.997979], [105.506022, 20.997813],
  [105.505625, 20.997503], [105.505593, 20.99722], [105.505099, 20.997088], [105.505021, 20.997159], [105.504481, 20.999028],
]);

const autoH = (floors: number) => Math.round((floors * FLOOR + 0.8) * 10) / 10;

/** Chuẩn hoá góc về (−180, 180]. */
const norm = (deg: number) => Math.round(((((deg + 180) % 360) + 360) % 360) - 180);

/** Hướng sao cho mặt trước (y dương của công trình) quay về phía người xem (đông nam). */
function facing(deg: number): number {
  const a = (deg * Math.PI) / 180;
  return norm(-Math.sin(a) + Math.cos(a) < 0 ? deg + 180 : deg);
}

type Spec = Partial<Part> & { floors: number };

function finish(lm: Omit<Landmark, 'parts'>, raw: Spec[]): Landmark {
  const parts = raw.map((o, i) => {
    const p = defaultPart({ ...o, id: `${lm.id}-${i + 1}` });
    if (o.h === undefined) p.h = autoH(p.floors);
    for (const k of ['x', 'y', 'w', 'd', 'h', 'z'] as const) p[k] = Math.round(p[k] * 10) / 10;
    p.r = Math.round(p.r);
    return p;
  });
  return { ...lm, origin: { x: Math.round(lm.origin.x * 10) / 10, y: Math.round(lm.origin.y * 10) / 10 }, parts };
}

/** Chia khối dài thành [đầu hồi, thân, đầu hồi] để tô màu riêng hai đầu. */
function endCaps(r: { x: number; y: number; w: number; d: number }, cap: number, body: Spec, capStyle: Partial<Part>, name: string): Spec[] {
  if (r.w < cap * 4) return [{ ...body, ...r, name }];
  return [
    { ...body, ...capStyle, name: `${name} · đầu hồi trái`, x: r.x - r.w / 2 + cap / 2, y: r.y, w: cap, d: r.d, sign: undefined },
    { ...body, name, x: r.x, y: r.y, w: r.w - cap * 2, d: r.d },
    { ...body, ...capStyle, name: `${name} · đầu hồi phải`, x: r.x + r.w / 2 - cap / 2, y: r.y, w: cap, d: r.d, sign: undefined },
  ];
}

export function vnuLandmarks(buildings: Building[]): Landmark[] {
  const byId = new Map(buildings.map((b) => [b.id, b]));
  const need = (id: string) => {
    const b = byId.get(id);
    if (!b) throw new Error(`Không thấy toà ${id} trong buildings.json`);
    return b;
  };
  const out: Landmark[] = [];

  // ---------- Tòa nhà Trung tâm điều hành ĐHQGHN ----------
  // 12 tầng, cao hơn 52 m, 4 khối nối bằng hành lang cầu, ~13.200 m² sàn.
  // OSM (đang xây) có 3 chân đế thẳng hàng: tháp 48×26 ở giữa, hai khối thấp ở hai đầu.
  {
    const tower = need('w1433296654');
    const ends = [need('w1433296652'), need('w1433296653')];
    const rt = minRect(tower.p);
    const base = { id: 'vnu-nha-dieu-hanh', origin: { x: rt.cx, y: rt.cy }, rot: facing(rt.deg) };
    const white = '#eef1f4';
    const teal = '#1aa3a6';
    const parts: Spec[] = [
      { name: 'Tháp điều hành 12 tầng', x: 0, y: 0, w: rt.w, d: rt.d, floors: 12, h: 52.4, facade: 'grid', wall: '#f3f5f7', trim: '#c2cbd3', roof: 'parapet', roofColor: '#cfd6db', sign: 'VNU', signColor: '#1a5fa8' },
      { name: 'Sảnh kính chân tháp', x: 0, y: rt.d / 2 + 2, w: rt.w * 0.6, d: 4, floors: 2, h: 8, facade: 'glass', wall: white, trim: teal, roof: 'flat', roofColor: '#e6ecef' },
    ];
    ends.forEach((b, i) => {
      const r = minRect(b.p);
      const [lx, ly] = toLocal({ ...base, name: '', cluster: '', replaces: [], parts: [], status: 'draft' }, r.cx, r.cy);
      parts.push({ name: i === 0 ? 'Khối hội trường' : 'Khối làm việc', x: lx, y: ly, w: r.w, d: r.d, r: norm(r.deg - base.rot), floors: 2, h: 9.5, facade: 'windows', wall: white, trim: teal, roof: 'parapet', roofColor: '#dfe5e8' });
      // Hành lang cầu nối về tháp ở tầng 2.
      const gap = Math.abs(lx) - rt.w / 2 - r.w / 2;
      if (gap > 0.5) parts.push({ name: 'Hành lang cầu', x: Math.sign(lx) * (rt.w / 2 + gap / 2), y: ly * 0.5, w: gap + 1, d: 6, z: 4.2, h: 4, floors: 1, facade: 'glass', wall: white, trim: teal, roof: 'flat', roofColor: '#e6ecef' });
    });
    // Khối thứ tư (OSM chưa vẽ): khối thấp có dải xanh ngọc phía trước tháp.
    parts.push(
      { name: 'Khối phía trước', x: 0, y: rt.d / 2 + 26, w: 40, d: 26, floors: 3, facade: 'windows', wall: white, trim: teal, roof: 'parapet', roofColor: '#dfe5e8', sign: 'ĐẠI HỌC QUỐC GIA HÀ NỘI', signColor: '#1a5fa8' },
      { name: 'Hành lang cầu trước', x: 0, y: rt.d / 2 + 8.5, w: 8, d: 9, z: 4.2, h: 4, floors: 1, facade: 'glass', wall: white, trim: teal, roof: 'flat', roofColor: '#e6ecef' },
    );
    out.push(
      finish(
        { ...base, name: 'Tòa nhà Trung tâm điều hành ĐHQGHN', cluster: 'vnu', replaces: [tower.id, ...ends.map((b) => b.id)], status: 'draft', refs: [SRC],
          note: `${NOTE_PHOTO}: 12 tầng, cao hơn 52 m, 4 khối nối bằng hành lang cầu, ~13.200 m² sàn, dự kiến dùng từ quý II/2026. Ba chân đế lấy từ OSM; khối thứ tư (phía trước) đặt theo ảnh, cần kiểm tra vị trí.` },
        parts,
      ),
    );
  }

  // ---------- Tổ hợp giảng đường HT1, HT2, HT2A (Zone 4, Trường ĐH KHTN) ----------
  // Đưa vào dùng từ 2022, 35.000 m² sàn; tường đỏ đất nung xen trắng, mái pin mặt trời.
  const terra = '#c4643f';
  const cream = '#eeece6';
  const zone4: [string, string, string, number, Partial<Part>, Partial<Part>][] = [
    ['r14349726', 'vnu-ht1', 'Giảng đường HT1', 5, { facade: 'grid', wall: cream, trim: terra, roof: 'solar', roofColor: '#cfd3d6', sign: 'HT1' }, { wall: terra, trim: cream, facade: 'windows' }],
    ['r14349727', 'vnu-ht2', 'Giảng đường HT2 · Thư viện', 6, { facade: 'grid', wall: cream, trim: terra, roof: 'solar', roofColor: '#cfd3d6', sign: 'HT2' }, { wall: terra, trim: cream, facade: 'windows' }],
    ['w1582893825', 'vnu-ht2a', 'Giảng đường HT2A', 5, { facade: 'grid', wall: terra, trim: cream, roof: 'parapet', roofColor: '#cfd3d6', sign: 'HT2A' }, { wall: cream, trim: '#3fae7a', facade: 'windows' }],
  ];
  for (const [osm, id, name, floors, body, cap] of zone4) {
    const b = need(osm);
    const r = minRect(b.p);
    const rot = facing(r.deg);
    const rects = rectParts(b.p, r.cx, r.cy, rot, 2);
    const parts: Spec[] = [];
    rects
      .sort((a, c) => c.w * c.d - a.w * a.d)
      .forEach((q, i) => {
        // Khối lớn nhất mang biển tên; dải nối ở giữa thấp hơn một tầng.
        const isLink = q.d < 10 && rects.length > 2 && Math.abs(q.y) < 3;
        const style: Spec = { ...body, floors: isLink ? floors - 1 : floors, sign: i === 0 ? body.sign : undefined };
        if (isLink) parts.push({ ...style, ...q, name: 'Dãy nối', facade: 'glass' });
        else parts.push(...endCaps(q, 7, style, cap, i === 0 ? 'Dãy chính' : `Dãy ${i + 1}`));
      });
    out.push(
      finish(
        { id, name, cluster: 'vnu', origin: { x: r.cx, y: r.cy }, rot, replaces: [b.id], status: 'draft', refs: [SRC],
          note: `${NOTE_PHOTO}. Chân đế tách từ OSM (${floors} tầng); màu đỏ đất nung + trắng theo ảnh khu Zone 4, cần ảnh gần để chỉnh mặt đứng.` },
        parts,
      ),
    );
  }

  // ---------- Tổ hợp HT3, HT4 (Zone 3, Trường ĐH KHTN) ----------
  // ~43.000 m² sàn, hai khối 8 tầng: thân trắng, đầu hồi cam đất, mái pin mặt trời. OSM mới có ranh giới công trường.
  {
    const area = minRect(ZONE3_AREA);
    const ht1 = minRect(need('r14349726').p);
    const rot = facing(ht1.deg); // cùng lưới với HT1, HT2
    const a = (rot * Math.PI) / 180;
    const at = (dy: number) => ({ x: area.cx - Math.sin(a) * dy, y: area.cy + Math.cos(a) * dy });
    const orange = '#cf6a3c';
    const white = '#f2f1ec';
    const body: Spec = { floors: 8, facade: 'windows', wall: white, trim: orange, roof: 'solar', roofColor: '#cdd2d6' };
    const cap: Partial<Part> = { wall: orange, trim: white, roof: 'parapet' };
    const ht3: Spec[] = [
      ...endCaps({ x: 0, y: 0, w: 120, d: 18 }, 8, { ...body, sign: 'HT3' }, cap, 'Thân nhà'),
      { ...body, name: 'Cánh trái', x: -48, y: 20, w: 16, d: 22 },
      { ...body, name: 'Cánh phải', x: 48, y: 20, w: 16, d: 22 },
      { ...body, ...cap, name: 'Khối thấp đầu hồi', x: -70, y: 14, w: 16, d: 30, floors: 4 },
    ];
    const ht4: Spec[] = [
      ...endCaps({ x: 0, y: 0, w: 110, d: 18 }, 8, { ...body, sign: 'HT4' }, cap, 'Thân nhà'),
      { ...body, name: 'Cánh sau', x: 0, y: -21, w: 22, d: 24 },
    ];
    const note = `${NOTE_PHOTO}: tổ hợp HT3, HT4 ~43.000 m² sàn, phục vụ ~900 sinh viên KHTN từ năm học 2026–2027. OSM mới có ranh giới công trường Zone 3; vị trí, hướng hai khối là phỏng đoán theo ảnh.`;
    out.push(
      finish({ id: 'vnu-ht3', name: 'Giảng đường HT3 (Zone 3)', cluster: 'vnu', origin: at(18), rot, replaces: [], status: 'draft', refs: [SRC], note }, ht3),
      finish({ id: 'vnu-ht4', name: 'Giảng đường HT4 (Zone 3)', cluster: 'vnu', origin: at(-62), rot, replaces: [], status: 'draft', refs: [SRC], note }, ht4),
    );
  }

  // ---------- Trường Đại học Công nghệ, giai đoạn 1 ----------
  // 5,87 ha, 5 khối 2–5 tầng, >35.000 m² sàn: nhà làm việc kính, 2 khối phòng học, 2 khối thực hành,
  // nhà đa năng hình trống (vòng xám đậm, mái xám nhạt gấp nếp), nhà xưởng. Khai giảng 9/2026.
  {
    const area = minRect(UET_AREA);
    const rot = facing(area.deg - 90); // trục x gần hướng đông, mặt trước nhìn về phía nam
    const grey = '#e3e6e9';
    const frame = '#8f99a3';
    const blk: Spec = { floors: 5, facade: 'grid', wall: grey, trim: frame, roof: 'parapet', roofColor: '#cdd2d6' };
    const parts: Spec[] = [
      { name: 'Nhà đa năng', shape: 'round', x: 0, y: 66, w: 46, d: 46, floors: 2, h: 12, facade: 'louver', wall: '#4d545d', trim: '#9aa4ae', roof: 'hip', roofColor: '#d9dde1' },
      { ...blk, name: 'Nhà làm việc', x: 0, y: 12, w: 64, d: 24, facade: 'glass', wall: '#c9ced3', sign: 'TRƯỜNG ĐẠI HỌC CÔNG NGHỆ', signColor: '#ffffff' },
      { ...blk, name: 'Khối phòng học 1', x: -72, y: 30, w: 20, d: 56 },
      { ...blk, name: 'Khối phòng học 2', x: -52, y: -22, w: 48, d: 20 },
      { ...blk, name: 'Khối thực hành 1', x: 60, y: 24, w: 22, d: 46, facade: 'windows' },
      { ...blk, name: 'Khối thực hành 2', x: 92, y: -10, w: 22, d: 46, facade: 'windows', floors: 6 },
      { ...blk, name: 'Cầu nối', x: 76, y: 6, w: 12, d: 6, z: 11, h: 4, floors: 1, facade: 'glass' },
      { name: 'Nhà xưởng 1', x: 98, y: 78, w: 16, d: 46, floors: 2, h: 8, facade: 'shed', wall: '#f1f2f3', trim: frame, roof: 'gable', roofColor: '#9aa3ad' },
      { name: 'Nhà xưởng 2', x: 120, y: 78, w: 16, d: 46, floors: 2, h: 8, facade: 'shed', wall: '#f1f2f3', trim: frame, roof: 'gable', roofColor: '#9aa3ad' },
    ];
    out.push(
      finish(
        { id: 'vnu-uet', name: 'Trường Đại học Công nghệ (GĐ1)', cluster: 'vnu', origin: { x: area.cx, y: area.cy }, rot, replaces: [], status: 'draft', refs: [SRC],
          note: `${NOTE_PHOTO}: 5,87 ha, 5 khối 2–5 tầng, hơn 35.000 m² sàn, đón hơn 4.000 sinh viên từ 9/2026. OSM mới có ranh giới trường; cách xếp các khối là phỏng đoán theo ảnh.` },
        parts,
      ),
    );
  }

  // ---------- Khu ký túc xá B–C ----------
  // Hơn 2.300 chỗ, hoạt động từ 2025. B2 cao 11 tầng; B1, C1 5 tầng; nhà ăn B4, C4. Tường trắng, khung xám, mái đỏ hồng.
  const salmon = '#d98c78';
  const ktx: [string, string, string, Spec][] = [
    ['r19776854', 'vnu-ktx-b2', 'Ký túc xá B2', { floors: 11, facade: 'grid', wall: '#f4f4f1', trim: '#8c949b', roof: 'parapet', roofColor: salmon, sign: 'KTX B2', signColor: '#1a5fa8' }],
    ['w1446456737', 'vnu-ktx-b1', 'Ký túc xá B1', { floors: 5, facade: 'windows', wall: '#f6f5f1', trim: salmon, roof: 'parapet', roofColor: salmon, sign: 'B1', signColor: '#1a5fa8' }],
    ['w1446456736', 'vnu-ktx-c1', 'Ký túc xá C1', { floors: 5, facade: 'windows', wall: '#f6f5f1', trim: salmon, roof: 'parapet', roofColor: salmon, sign: 'C1', signColor: '#1a5fa8' }],
    ['w1433296649', 'vnu-nha-an-b4', 'Nhà ăn B4', { floors: 2, h: 9, facade: 'shop', wall: '#fbf7ef', trim: salmon, roof: 'hip', roofColor: '#c8553d', sign: 'NHÀ ĂN B4' }],
    ['w1433296648', 'vnu-nha-an-c4', 'Nhà ăn C4', { floors: 2, h: 9, facade: 'shop', wall: '#fbf7ef', trim: salmon, roof: 'hip', roofColor: '#c8553d', sign: 'NHÀ ĂN C4' }],
  ];
  for (const [osm, id, name, style] of ktx) {
    const b = need(osm);
    const r = minRect(b.p);
    const rot = facing(r.deg);
    const rects = b.p.length > 8 ? rectParts(b.p, r.cx, r.cy, rot, 2) : [{ x: 0, y: 0, w: r.w, d: r.d }];
    rects.sort((a, c) => c.w * c.d - a.w * a.d);
    out.push(
      finish(
        { id, name, cluster: 'vnu', origin: { x: r.cx, y: r.cy }, rot, replaces: [b.id], status: 'draft', refs: [SRC],
          note: `${NOTE_PHOTO}. Chân đế, số tầng lấy từ OSM; màu theo ảnh khu ký túc xá B–C.` },
        rects.map((q, i) => ({ ...style, ...q, name: i === 0 ? 'Khối chính' : `Khối ${i + 1}`, sign: i === 0 ? style.sign : undefined })),
      ),
    );
  }
  return out;
}
