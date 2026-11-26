/**
 * Các mức chi tiết (LOD) của lớp nền. Mỗi mức có mật độ ảnh r (px trên 1 m)
 * và cạnh mảnh (chunk) tính theo ô. Mức 0 là một ảnh nhỏ cả bản đồ.
 * Camera chọn mức có r gần với mật độ px trên màn hình.
 */
export interface Level {
  r: number;
  cells: number;
  /** Vẽ nhà dạng khối 3D thật (không in phẳng vào nền). */
  liveBuildings: boolean;
  /** Vẽ cây dạng sprite đứng (không in tán phẳng vào nền). */
  liveTrees: boolean;
  /** Vẽ hoạ tiết nhỏ: cỏ, bờ ruộng, vạch đường. */
  details: boolean;
}

export const LEVELS: Level[] = [
  { r: 0.2, cells: 0, liveBuildings: false, liveTrees: false, details: false },
  { r: 0.8, cells: 128, liveBuildings: false, liveTrees: false, details: false },
  { r: 2, cells: 48, liveBuildings: true, liveTrees: false, details: false },
  { r: 5, cells: 20, liveBuildings: true, liveTrees: true, details: true },
  { r: 12.5, cells: 8, liveBuildings: true, liveTrees: true, details: true },
  { r: 25, cells: 4, liveBuildings: true, liveTrees: true, details: true },
];

/** Chọn mức cho mật độ màn hình `pxPerM` (px thiết bị trên 1 m). */
export function pickLevel(pxPerM: number): number {
  for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].r >= pxPerM * 0.72) return i;
  return LEVELS.length - 1;
}
