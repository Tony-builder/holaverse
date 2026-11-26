/**
 * Mẫu công trình và đường cho trình sửa. Team thêm mẫu mới ở đây
 * (ví dụ "Quán cơm Bà Ba" có kích thước, số tầng, màu mái riêng).
 */
import type { BuildingType, RoadClass, RoofStyle } from '../world/types';

export interface BuildingPreset {
  key: string;
  name: string;
  icon: string;
  t: BuildingType;
  /** Mặt tiền (m) × chiều sâu (m). */
  w: number;
  d: number;
  l: number;
  r?: RoofStyle;
  roof?: string;
  wall?: string;
  n?: string;
}

export const BUILDING_PRESETS: BuildingPreset[] = [
  { key: 'tube', name: 'Nhà ống 3 tầng', icon: '🏠', t: 'house', w: 4.5, d: 14, l: 3, r: 'flat' },
  { key: 'tile', name: 'Nhà mái ngói', icon: '🏡', t: 'house', w: 10, d: 7, l: 1, r: 'gable' },
  { key: 'rent', name: 'Nhà trọ 4 tầng', icon: '🏘️', t: 'apartments', w: 9, d: 18, l: 4, r: 'flat', n: 'Nhà trọ' },
  { key: 'food', name: 'Quán ăn', icon: '🍜', t: 'commercial', w: 8, d: 10, l: 1, r: 'hip', roof: '#ef6b4f', n: 'Quán ăn' },
  { key: 'shop', name: 'Cửa hàng', icon: '🛒', t: 'retail', w: 8, d: 12, l: 1, r: 'flat', roof: '#3fb3a8', n: 'Cửa hàng' },
  { key: 'cafe', name: 'Quán cà phê', icon: '☕', t: 'commercial', w: 6, d: 9, l: 2, r: 'flat', roof: '#8a5a33', n: 'Cà phê' },
  { key: 'dorm', name: 'Ký túc xá', icon: '🛏️', t: 'dormitory', w: 14, d: 48, l: 6, r: 'flat', n: 'Ký túc xá' },
  { key: 'hall', name: 'Giảng đường', icon: '🎓', t: 'university', w: 22, d: 60, l: 5, r: 'flat', n: 'Giảng đường' },
  { key: 'office', name: 'Văn phòng', icon: '🏢', t: 'office', w: 18, d: 30, l: 8, r: 'flat' },
  { key: 'factory', name: 'Nhà xưởng', icon: '🏭', t: 'industrial', w: 30, d: 60, l: 1, r: 'gable' },
  { key: 'temple', name: 'Đình, chùa', icon: '🛕', t: 'religious', w: 10, d: 14, l: 1, r: 'hip' },
  { key: 'shed', name: 'Lán, chòi', icon: '🛖', t: 'shed', w: 4, d: 4, l: 1, r: 'gable' },
];

export interface RoadPreset {
  key: string;
  name: string;
  c: RoadClass;
  w: number;
  u?: 1;
  color: string;
}

export const ROAD_PRESETS: RoadPreset[] = [
  { key: 'main', name: 'Đường chính', c: 'primary', w: 12, color: '#76838f' },
  { key: 'link', name: 'Đường liên xã', c: 'tertiary', w: 7.5, color: '#8a949d' },
  { key: 'alley', name: 'Ngõ, đường làng', c: 'residential', w: 4.5, color: '#a3a7a1' },
  { key: 'campus', name: 'Đường nội bộ', c: 'service', w: 5, color: '#b5b6ad' },
  { key: 'dirt', name: 'Đường đất', c: 'track', w: 3.5, u: 1, color: '#cfa76d' },
  { key: 'walk', name: 'Lối đi bộ', c: 'footway', w: 2.5, color: '#f0e2c0' },
];

/** Bảng màu mái và tường để chọn nhanh. */
export const ROOF_SWATCHES = ['#e0603c', '#ef7b3f', '#c84d3a', '#f2a03c', '#3f9be0', '#3fb3a8', '#5fae37', '#8a6be0', '#e9e4d8', '#9fb4c4', '#8a5a33', '#4e5a66'];
export const WALL_SWATCHES = ['#fff3dc', '#fde6c2', '#ffe28a', '#ffd9cc', '#e8f3ff', '#d7ecff', '#e6f7d9', '#ffffff', '#e4e6e8', '#f7d28b'];

/** Hình chữ nhật w × d (m) tâm (x, y), xoay `deg` độ → viền chân đế. */
export function rectFootprint(x: number, y: number, w: number, d: number, deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts: number[] = [];
  for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) {
    pts.push(Math.round((x + u * c - v * s) * 10) / 10, Math.round((y + u * s + v * c) * 10) / 10);
  }
  return pts;
}

export function heightFor(t: BuildingType, l: number): number {
  return Math.round((l * 3.3 + (t === 'industrial' || t === 'warehouse' ? 4.5 : 1)) * 10) / 10;
}
