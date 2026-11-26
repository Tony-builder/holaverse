/**
 * Các loại mặt đất (terrain kind) của lưới 5 m.
 *
 * Mỗi ô trên bản đồ thuộc đúng một loại. File terrain.png lưu loại của từng ô
 * bằng "màu khoá" (keyColor) dưới đây: mở terrain.png trong Photoshop và tô
 * đúng các màu này là sửa được đất. Đừng đổi keyColor của loại đã có, vì file
 * PNG cũ sẽ đọc sai; muốn thêm loại mới thì thêm dòng mới với id mới.
 *
 * Màu hiển thị trên bản đồ không nằm ở đây mà ở src/theme/palette.ts.
 */

export interface TerrainKind {
  /** Số định danh, lưu trong lưới. Không đổi sau khi đã dùng. */
  id: number;
  /** Tên mã dùng trong code và file chỉnh sửa. */
  key: string;
  /** Tên hiển thị cho team. */
  name: string;
  /** Màu khoá trong terrain.png (#rrggbb). */
  keyColor: string;
  /** Đi bộ qua được không, và chậm cỡ nào (1 = bình thường). 0 = không đi được. */
  walk: number;
  /** Mọc cây ngẫu nhiên: số cây trung bình trên mỗi ô 5 m. */
  trees: number;
  /** Có vẽ ô bàn cờ kiểu Clash of Clans lên trên không. */
  checker: boolean;
  /**
   * Nhà minh hoạ tự sinh (cho làng chưa có nhà trên OSM): xác suất một ô sát
   * đường có nhà. Đặt 0 để tắt. Ô xa đường chỉ bằng một phần ba.
   */
  houses?: number;
}

export const KINDS: readonly TerrainKind[] = [
  { id: 0, key: 'void', name: 'Ngoài bản đồ', keyColor: '#000000', walk: 0, trees: 0, checker: false },
  { id: 1, key: 'grass', name: 'Bãi cỏ, đất trống có cỏ', keyColor: '#8fd16a', walk: 1, trees: 0.04, checker: true },
  { id: 2, key: 'farmland', name: 'Ruộng màu, hoa màu', keyColor: '#d9c46a', walk: 1.4, trees: 0.01, checker: false },
  { id: 3, key: 'paddy', name: 'Ruộng lúa', keyColor: '#b5e05a', walk: 2.5, trees: 0, checker: false },
  { id: 4, key: 'forest', name: 'Rừng, đồi keo', keyColor: '#2f7d32', walk: 2, trees: 0.95, checker: false },
  { id: 5, key: 'orchard', name: 'Vườn cây ăn quả', keyColor: '#6aa84f', walk: 1.5, trees: 0.45, checker: false },
  { id: 6, key: 'scrub', name: 'Cây bụi, đất hoang', keyColor: '#9cae5b', walk: 1.8, trees: 0.18, checker: false },
  { id: 7, key: 'residential', name: 'Khu dân cư', keyColor: '#e8b4a0', walk: 1, trees: 0.08, checker: true, houses: 0.55 },
  { id: 8, key: 'campus', name: 'Khuôn viên trường', keyColor: '#7fd8c8', walk: 1, trees: 0.06, checker: true },
  { id: 9, key: 'industrial', name: 'Khu công nghiệp, nhà xưởng', keyColor: '#b0a7c9', walk: 1, trees: 0.01, checker: false },
  { id: 10, key: 'commercial', name: 'Thương mại, dịch vụ', keyColor: '#f2a65a', walk: 1, trees: 0.03, checker: true, houses: 0.45 },
  { id: 11, key: 'park', name: 'Công viên, vườn hoa', keyColor: '#5fd35f', walk: 1, trees: 0.12, checker: true },
  { id: 12, key: 'sport', name: 'Sân thể thao', keyColor: '#3fae6a', walk: 1, trees: 0, checker: false },
  { id: 13, key: 'bare', name: 'Đất trống, công trường', keyColor: '#c99a66', walk: 1.3, trees: 0, checker: false },
  { id: 14, key: 'water', name: 'Mặt nước', keyColor: '#3b8fe0', walk: 0, trees: 0, checker: false },
  { id: 15, key: 'wetland', name: 'Đất ngập nước', keyColor: '#6fb7a8', walk: 3, trees: 0.03, checker: false },
  { id: 16, key: 'cemetery', name: 'Nghĩa trang', keyColor: '#a9a9a9', walk: 1.2, trees: 0.1, checker: false },
  { id: 17, key: 'parking', name: 'Bãi đỗ xe', keyColor: '#8a8f99', walk: 1, trees: 0, checker: false },
  { id: 18, key: 'restricted', name: 'Khu hạn chế (quân sự)', keyColor: '#7a6a4f', walk: 0, trees: 0.3, checker: false },
  { id: 19, key: 'plaza', name: 'Sân lát gạch, quảng trường', keyColor: '#f0e2c0', walk: 1, trees: 0, checker: false },
];

export const KIND_COUNT = KINDS.length;

const byKey = new Map(KINDS.map((k) => [k.key, k]));

export function kindByKey(key: string): TerrainKind {
  const k = byKey.get(key);
  if (!k) throw new Error(`Không có loại đất "${key}"`);
  return k;
}

export const K = Object.fromEntries(KINDS.map((k) => [k.key, k.id])) as Record<
  | 'void' | 'grass' | 'farmland' | 'paddy' | 'forest' | 'orchard' | 'scrub' | 'residential' | 'campus'
  | 'industrial' | 'commercial' | 'park' | 'sport' | 'bare' | 'water' | 'wetland' | 'cemetery'
  | 'parking' | 'restricted' | 'plaza',
  number
>;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Đổi một điểm ảnh RGB về loại đất. Màu khớp đúng thì trả ngay; màu lệch
 * (do tô có khử răng cưa trong Photoshop) thì lấy màu khoá gần nhất.
 */
export function makeColorToKind(): (r: number, g: number, b: number) => number {
  const exact = new Map<number, number>();
  const rgb = KINDS.map((k) => hexToRgb(k.keyColor));
  KINDS.forEach((k, i) => {
    const [r, g, b] = rgb[i];
    exact.set((r << 16) | (g << 8) | b, k.id);
  });
  const cache = new Map<number, number>();
  return (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    const hit = exact.get(key) ?? cache.get(key);
    if (hit !== undefined) return hit;
    let best = 1;
    let bestD = Infinity;
    for (let i = 0; i < rgb.length; i++) {
      const [kr, kg, kb] = rgb[i];
      const d = (kr - r) ** 2 + (kg - g) ** 2 + (kb - b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = KINDS[i].id;
      }
    }
    cache.set(key, best);
    return best;
  };
}
