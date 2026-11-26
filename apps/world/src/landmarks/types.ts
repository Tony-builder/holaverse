/**
 * Lớp 2 · Công trình chi tiết (landmark).
 *
 * Mỗi công trình là một mô hình ghép từ nhiều KHỐI hình hộp (có thể xoay,
 * chồng lên nhau), đặt tại một điểm trên bản đồ và thay cho một hay nhiều
 * toà nhà hộp đơn giản của OpenStreetMap (`replaces`).
 *
 * Lớp này được dựng và sửa trong Xưởng công trình (apps/studio). Thế giới
 * chính CHƯA đọc lớp này; khi gộp, thế giới sẽ ẩn các toà OSM trong
 * `replaces` và vẽ công trình thay vào.
 *
 * Toạ độ: mét. `origin` là điểm neo trên bản đồ (hệ x đông, y nam của thế giới).
 * Khối đo theo trục riêng của công trình: x dọc chiều dài, y dọc chiều sâu,
 * gốc ở `origin`; cả công trình xoay `rot` độ quanh `origin`.
 */

export type Facade =
  | 'windows' // cửa sổ thường theo tầng
  | 'glass' // tường kính
  | 'grid' // khung lưới bê tông, ô kính lùi vào
  | 'green' // ô cờ: xen kẽ ô kính và hộp cây
  | 'checker' // ô cờ đặc–rỗng: ô đặc màu tường xen ô cửa lùi sâu có một cây (toà Alpha ĐH FPT)
  | 'louver' // lam đứng che nắng
  | 'balcony' // ban công từng phòng (ký túc xá)
  | 'shop' // tầng trệt cửa hàng, có mái hiên
  | 'shed' // nhà xưởng, mái tôn, cửa cuốn lớn
  | 'plain'; // tường trơn

export type Roof =
  | 'flat' // mái bằng
  | 'parapet' // mái bằng có tường chắn
  | 'garden' // mái vườn, cây xanh
  | 'solar' // mái bằng có pin mặt trời
  | 'gable' // mái dốc hai mái
  | 'hip'; // mái dốc bốn mái

export type Shape =
  | 'box' // hình hộp
  | 'round'; // trụ tròn (bầu dục nếu dài ≠ sâu), ví dụ nhà đa năng hình trống

export interface Part {
  id: string;
  name?: string;
  /** Hình khối; mặc định hộp. */
  shape?: Shape;
  /** Tâm khối theo trục công trình (m). */
  x: number;
  y: number;
  /** Dài (theo x) và sâu (theo y), m. */
  w: number;
  d: number;
  /** Xoay riêng của khối, độ. */
  r: number;
  /** Cao độ chân khối (m), > 0 khi chồng lên khối khác. */
  z: number;
  /** Chiều cao tường (m). */
  h: number;
  /** Số tầng (để chia cửa sổ). */
  floors: number;
  facade: Facade;
  roof: Roof;
  /** Màu tường, màu nhấn (viền, lam, ban công), màu mái. */
  wall: string;
  trim: string;
  roofColor: string;
  /** Chữ biển tên trên mặt trước (mặt y dương) và màu chữ. */
  sign?: string;
  signColor?: string;
}

export type LandmarkStatus = 'draft' | 'review' | 'done';

export interface Landmark {
  id: string;
  name: string;
  /** Cụm (khuôn viên) chứa công trình, ví dụ "fpt". */
  cluster: string;
  /** id toà nhà OSM được thay thế (ví dụ "w550535266"). */
  replaces: string[];
  origin: { x: number; y: number };
  rot: number;
  parts: Part[];
  status: LandmarkStatus;
  /** Ghi chú cho team (nguồn ảnh, việc còn thiếu). */
  note?: string;
  /** Ảnh tham chiếu (đường dẫn ảnh đã tải lên Xưởng). */
  refs?: string[];
  updatedAt?: number;
}

export interface LandmarksFile {
  version: 1;
  world: string;
  layer: 'landmarks';
  landmarks: Landmark[];
}

export const FACADES: { key: Facade; name: string }[] = [
  { key: 'windows', name: 'Cửa sổ theo tầng' },
  { key: 'glass', name: 'Tường kính' },
  { key: 'grid', name: 'Khung lưới' },
  { key: 'checker', name: 'Ô cờ đặc rỗng có cây (Alpha)' },
  { key: 'green', name: 'Ô cờ cây xanh' },
  { key: 'louver', name: 'Lam che nắng' },
  { key: 'balcony', name: 'Ban công' },
  { key: 'shop', name: 'Cửa hàng tầng trệt' },
  { key: 'shed', name: 'Nhà xưởng' },
  { key: 'plain', name: 'Tường trơn' },
];

export const ROOFS: { key: Roof; name: string }[] = [
  { key: 'parapet', name: 'Mái bằng, tường chắn' },
  { key: 'flat', name: 'Mái bằng' },
  { key: 'garden', name: 'Mái vườn' },
  { key: 'solar', name: 'Pin mặt trời' },
  { key: 'gable', name: 'Dốc 2 mái' },
  { key: 'hip', name: 'Dốc 4 mái' },
];

export const SHAPES: { key: Shape; name: string }[] = [
  { key: 'box', name: 'Hộp' },
  { key: 'round', name: 'Trụ tròn' },
];

export const STATUS_NAME: Record<LandmarkStatus, string> = { draft: 'Nháp', review: 'Chờ duyệt', done: 'Đã duyệt' };

let seq = 0;
export function newPartId(): string {
  seq = (seq + 1) % 1296;
  return `p${Date.now().toString(36)}${seq.toString(36)}`;
}

export function defaultPart(over: Partial<Part> = {}): Part {
  return {
    id: newPartId(),
    x: 0,
    y: 0,
    w: 20,
    d: 12,
    r: 0,
    z: 0,
    h: 13.4,
    floors: 4,
    facade: 'windows',
    roof: 'parapet',
    wall: '#fdf4e3',
    trim: '#ff8a3d',
    roofColor: '#dfe4e8',
    ...over,
  };
}

const num = (v: unknown, d: number, lo = -1e5, hi = 1e5) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v.slice(0, 200) : d);
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);

/** Kiểm tra, chuẩn hoá một khối đọc từ file hay kho dữ liệu (dữ liệu ngoài là không tin cậy). */
export function parsePart(raw: unknown): Part | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const facade = FACADES.some((f) => f.key === r.facade) ? (r.facade as Facade) : 'windows';
  const roof = ROOFS.some((f) => f.key === r.roof) ? (r.roof as Roof) : 'parapet';
  const p: Part = {
    id: str(r.id, newPartId()) || newPartId(),
    x: num(r.x, 0),
    y: num(r.y, 0),
    w: num(r.w, 10, 0.5, 500),
    d: num(r.d, 10, 0.5, 500),
    r: num(r.r, 0, -360, 360),
    z: num(r.z, 0, 0, 300),
    h: num(r.h, 4, 0.3, 300),
    floors: Math.round(num(r.floors, 1, 1, 80)),
    facade,
    roof,
    wall: color(r.wall, '#fdf4e3'),
    trim: color(r.trim, '#ff8a3d'),
    roofColor: color(r.roofColor, '#dfe4e8'),
  };
  if (r.shape === 'round') p.shape = 'round';
  if (typeof r.name === 'string' && r.name) p.name = r.name.slice(0, 80);
  if (typeof r.sign === 'string' && r.sign) p.sign = r.sign.slice(0, 40);
  if (r.signColor) p.signColor = color(r.signColor, '#ffffff');
  return p;
}

export function parseLandmark(raw: unknown): Landmark | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  const o = (r.origin ?? {}) as Record<string, unknown>;
  const parts = Array.isArray(r.parts) ? (r.parts.map(parsePart).filter(Boolean) as Part[]) : [];
  const lm: Landmark = {
    id: r.id.slice(0, 80),
    name: str(r.name, r.id).slice(0, 80) || r.id,
    cluster: str(r.cluster, ''),
    replaces: Array.isArray(r.replaces) ? r.replaces.filter((x): x is string => typeof x === 'string').slice(0, 50) : [],
    origin: { x: num(o.x, 0), y: num(o.y, 0) },
    rot: num(r.rot, 0, -360, 360),
    parts,
    status: r.status === 'review' || r.status === 'done' ? r.status : 'draft',
  };
  if (typeof r.note === 'string' && r.note) lm.note = r.note.slice(0, 2000);
  if (Array.isArray(r.refs)) lm.refs = r.refs.filter((u): u is string => typeof u === 'string' && (u.startsWith('https://') || u.startsWith('/_blob/'))).slice(0, 12);
  if (typeof r.updatedAt === 'number') lm.updatedAt = r.updatedAt;
  return lm;
}

export function parseLandmarksFile(raw: unknown, world: string): LandmarksFile {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.world && r.world !== world) throw new Error(`File thuộc thế giới "${String(r.world)}", không phải "${world}"`);
  const list = Array.isArray(r.landmarks) ? r.landmarks : [];
  return { version: 1, world, layer: 'landmarks', landmarks: list.map(parseLandmark).filter(Boolean) as Landmark[] };
}
