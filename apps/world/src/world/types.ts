/**
 * Định dạng dữ liệu của một thế giới (ví dụ Hòa Lạc).
 *
 * Hệ toạ độ: mét, gốc ở góc tây bắc của bản đồ.
 *   x tăng về phía đông, y tăng về phía nam.
 *   Ô lưới (col, row) = (floor(x / cellSize), floor(y / cellSize)).
 * Đổi sang kinh độ, vĩ độ: xem src/world/geo.ts.
 */

export interface WorldMeta {
  id: string;
  name: string;
  version: number;
  /** Kinh độ, vĩ độ của góc tây bắc (x = 0, y = 0). */
  origin: { lat: number; lon: number };
  /** Số mét trên một độ vĩ và một độ kinh tại vùng này. */
  metersPerDegLat: number;
  metersPerDegLon: number;
  /** Cạnh một ô lưới, mét. */
  cellSize: number;
  cols: number;
  rows: number;
  /** Điểm camera mở đầu (mét) và mức zoom. */
  start: { x: number; y: number; zoom: number };
  attribution: string;
  source: { name: string; fetchedAt: string; bbox: [number, number, number, number] };
  files: {
    terrain: string;
    roads: string;
    buildings: string;
    places: string;
    water: string;
    edits: string;
  };
  /** Dòng phụ dưới tên khu (ví dụ các trường, viện trong khu). */
  subtitle?: string;
  /**
   * Khu được cắt ra từ một thế giới lớn hơn: toạ độ trong khu = toạ độ thế giới gốc − offset.
   * Dùng để gộp dữ liệu viết theo bản đồ gốc (ví dụ công trình lớp 2 theo Hòa Lạc).
   */
  parent?: { id: string; offset: { x: number; y: number } };
  /**
   * Viền đảo [x0, y0, x1, y1, ...] mét: khu được vẽ như một hòn đảo nổi có vách đất,
   * ngoài viền là trời. Bỏ trống thì vẽ cả hình chữ nhật như trước.
   */
  island?: number[];
}

/** Danh sách khu của bản đồ (worlds/index.json). */
export interface ZoneEntry {
  id: string;
  name: string;
  subtitle?: string;
  /** Thư mục dữ liệu, tương đối với worlds/ (ví dụ "fpt/"). */
  path: string;
  /** Kích thước khu, mét. */
  width: number;
  height: number;
  buildings: number;
}

export interface ZoneIndex {
  version: 1;
  default: string;
  zones: ZoneEntry[];
}

export type RoadClass =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'residential'
  | 'unclassified'
  | 'service'
  | 'track'
  | 'path'
  | 'footway'
  | 'steps';

export interface Road {
  id: string;
  /** Cấp đường. */
  c: RoadClass;
  /** Bề rộng mặt đường, mét. */
  w: number;
  /** Tên đường (nếu có). */
  n?: string;
  /** 1 nếu là đường một chiều (thường là một nửa của đường đôi). */
  o?: 1;
  /** 1 nếu là cầu, -1 nếu là hầm. */
  b?: 1 | -1;
  /** 1 nếu mặt đất, đá (không trải nhựa). */
  u?: 1;
  /** Toạ độ [x0, y0, x1, y1, ...] mét. */
  p: number[];
}

export type BuildingType =
  | 'house'
  | 'apartments'
  | 'dormitory'
  | 'school'
  | 'university'
  | 'office'
  | 'commercial'
  | 'retail'
  | 'industrial'
  | 'warehouse'
  | 'religious'
  | 'public'
  | 'hospital'
  | 'hotel'
  | 'shed'
  | 'other';

export type RoofStyle = 'flat' | 'gable' | 'hip';

export interface Building {
  id: string;
  /** Loại công trình. */
  t: BuildingType;
  /** Số tầng. */
  l: number;
  /** Chiều cao, mét. */
  h: number;
  /** Tên (nếu có). */
  n?: string;
  /** Kiểu mái; bỏ trống thì renderer tự chọn. */
  r?: RoofStyle;
  /** Màu mái/tường do team chọn (#rrggbb); bỏ trống thì theo bảng màu. */
  roof?: string;
  wall?: string;
  /** Viền chân đế [x0, y0, x1, y1, ...] mét, theo chiều kim đồng hồ hoặc ngược đều được. */
  p: number[];
  /** Thẻ gốc từ OSM, giữ để tra cứu. */
  tags?: Record<string, string>;
}

export type PlaceKind = 'town' | 'village' | 'hamlet' | 'campus' | 'poi' | 'landmark';

export interface Place {
  id: string;
  k: PlaceKind;
  n: string;
  x: number;
  y: number;
  /** Nhóm điểm (food, shop, school, health, ...) cho biểu tượng. */
  g?: string;
  /** Viền khu vực (khuôn viên trường) [x0, y0, ...] nếu có. */
  area?: number[];
}

export interface Waterway {
  id: string;
  /** river | stream | canal | drain | ditch */
  c: string;
  w: number;
  n?: string;
  p: number[];
}

export interface WorldData {
  meta: WorldMeta;
  /** Loại đất của từng ô, theo hàng: kind[row * cols + col]. */
  terrain: Uint8Array;
  roads: Road[];
  buildings: Building[];
  places: Place[];
  water: Waterway[];
}
