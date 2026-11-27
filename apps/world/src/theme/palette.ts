/**
 * Bảng màu của thế giới. Designer sửa file này để đổi "da" bản đồ;
 * không cần đụng vào code vẽ. Lưu file là trang dev tự tải lại.
 *
 * Tinh thần: cartoon tươi kiểu Clash of Clans — cỏ xanh vàng, mái đỏ cam,
 * nước xanh ngọc, bóng đổ mềm về phía đông nam (ánh sáng từ tây bắc).
 */

export interface GroundStyle {
  /** Màu nền chính. */
  base: string;
  /** Màu ô bàn cờ (xen kẽ với base). */
  alt?: string;
  /** Màu chi tiết: luống, bờ ruộng, cỏ lún phún... */
  detail: string;
  /** Màu điểm sáng (hoa, ánh nước...). */
  accent?: string;
}

export const GROUND: Record<string, GroundStyle> = {
  void: { base: '#3b6b3a', detail: '#2f5a2f' },
  grass: { base: '#93cc45', alt: '#8ac23f', detail: '#6fa833', accent: '#fff6b0' },
  farmland: { base: '#cbbf5c', detail: '#a89a3f', accent: '#e6dc8a' },
  paddy: { base: '#a7d957', detail: '#d9ef9a', accent: '#bfe9ff' },
  forest: { base: '#4f9a3a', detail: '#3f852e' },
  orchard: { base: '#7fbc4a', detail: '#68a43b' },
  scrub: { base: '#a8b95f', detail: '#8a9c45' },
  residential: { base: '#e5d3a8', alt: '#dccb9e', detail: '#c9b585' },
  campus: { base: '#8fd65a', alt: '#86cc52', detail: '#6fb53f', accent: '#ffffff' },
  industrial: { base: '#d3cbb8', alt: '#cbc3af', detail: '#ada48f' },
  commercial: { base: '#ecd9b4', alt: '#e4d0aa', detail: '#cdb88f' },
  park: { base: '#7fd24f', alt: '#77c949', detail: '#5fae37', accent: '#ff8fb8' },
  sport: { base: '#4cbf6a', alt: '#45b562', detail: '#ffffff' },
  bare: { base: '#e0c693', detail: '#c9aa74', accent: '#efdcb4' },
  water: { base: '#3fa9ea', detail: '#8ddcff', accent: '#e9f9ff' },
  wetland: { base: '#7fbf98', detail: '#5d9f78' },
  cemetery: { base: '#b8c48f', detail: '#9aa477', accent: '#e7e2d6' },
  parking: { base: '#9ea4ab', detail: '#f4f4f4' },
  restricted: { base: '#8d9160', detail: '#737748' },
  plaza: { base: '#f1e3c2', alt: '#e9d9b5', detail: '#d6c39b' },
};

/** Bờ hồ, sông. */
export const SHORE = { sand: '#ead79a', foam: '#e9f9ff', deep: '#2f8fd6' };

export interface RoadStyle {
  edge: string;
  fill: string;
  line?: string;
  /** Độ rộng tối thiểu trên màn hình (px) để đường lớn vẫn thấy khi zoom xa. */
  minPx: number;
}

export const ROADS: Record<string, RoadStyle> = {
  motorway: { edge: '#3d4a5c', fill: '#6b7a8f', line: '#ffffff', minPx: 3.2 },
  trunk: { edge: '#3d4a5c', fill: '#6d7c90', line: '#ffffff', minPx: 3 },
  primary: { edge: '#45505f', fill: '#76838f', line: '#ffffff', minPx: 2.4 },
  secondary: { edge: '#4a5563', fill: '#7d8994', line: '#ffffff', minPx: 2 },
  tertiary: { edge: '#58616c', fill: '#8a949d', line: '#f6f1e0', minPx: 1.6 },
  residential: { edge: '#7c7f78', fill: '#a3a7a1', minPx: 1.1 },
  unclassified: { edge: '#7c7f78', fill: '#a3a7a1', minPx: 1.1 },
  service: { edge: '#8b8b80', fill: '#b5b6ad', minPx: 0.8 },
  track: { edge: '#a5804f', fill: '#cfa76d', minPx: 0.8 },
  path: { edge: '#b89c6c', fill: '#ead9b0', minPx: 0.6 },
  footway: { edge: '#b89c6c', fill: '#f0e2c0', minPx: 0.6 },
  steps: { edge: '#9c8a6a', fill: '#e0d2b0', minPx: 0.6 },
  unpaved: { edge: '#a5804f', fill: '#d1a970', minPx: 0.8 },
};

/** Màu mái theo loại công trình: [mái, tường]. */
export const BUILDING: Record<string, { roof: string[]; wall: string[] }> = {
  house: { roof: ['#e0603c', '#d95a38', '#ef7b3f', '#c84d3a', '#4e8fd0', '#e6e0d0'], wall: ['#fff3dc', '#fde6c2', '#f7f0e6', '#ffe9a8', '#e8f3ff', '#ffd9cc'] },
  apartments: { roof: ['#e9e4d8', '#d6dde3'], wall: ['#f6efe2', '#e8eef5', '#fde3c8'] },
  dormitory: { roof: ['#d9775a', '#e4e0d6', '#8fb3c9', '#e9b45a'], wall: ['#fff6e6', '#f4f1ea', '#fde9cc'] },
  // Trường học Việt Nam: tường vàng, mái đỏ.
  school: { roof: ['#d9483b', '#e05b3f'], wall: ['#ffd85c', '#ffe28a'] },
  university: { roof: ['#e6e2d9', '#d9dee2', '#d07452', '#e2c27f', '#9cc2b0'], wall: ['#ffffff', '#faf6ee', '#fff3e2'] },
  office: { roof: ['#dfe3e8'], wall: ['#d7ecff', '#eef5ff'] },
  commercial: { roof: ['#3f9be0', '#ef6b4f'], wall: ['#fff3e0', '#ffe2c2'] },
  retail: { roof: ['#f2a03c', '#3fb3a8'], wall: ['#fff3e0'] },
  industrial: { roof: ['#7ea6c9', '#9fb4c4', '#c7cdd3'], wall: ['#e4e6e8', '#d6dbe0'] },
  warehouse: { roof: ['#8fb0cc', '#b9c4cc'], wall: ['#e1e4e6'] },
  religious: { roof: ['#c9442f', '#b83c2b'], wall: ['#ffe2a6', '#f7d28b'] },
  public: { roof: ['#c9442f', '#3b7fc4'], wall: ['#fff4d0', '#f6e7c4'] },
  hospital: { roof: ['#e6eef2'], wall: ['#ffffff'] },
  hotel: { roof: ['#dfe3e8'], wall: ['#fbe8d0'] },
  shed: { roof: ['#8aa0b2', '#a9b6bf', '#c06a45'], wall: ['#d9cdb8'] },
  other: { roof: ['#e0603c', '#ef7b3f', '#e9e4d8', '#4e8fd0'], wall: ['#fff3dc', '#f7f0e6', '#fde6c2'] },
};

/**
 * Màu riêng cho công trình có tên (khớp theo tên). Thêm dòng để tô điểm
 * toà nhà nổi bật, ví dụ toà Alpha ĐH FPT màu cam.
 */
export const LANDMARKS: { match: RegExp; roof?: string; wall?: string; accent?: string }[] = [
  // Toà ĐH FPT: tường trắng, mái bê tông sáng; mỗi toà một màu nhấn nhẹ cho dễ nhận.
  { match: /^Alpha$/i, roof: '#a8d07a', wall: '#f6f5ef', accent: '#f26f21' },
  { match: /^Beta$/i, roof: '#dfe3e6', wall: '#f7f8f9', accent: '#3f8ad6' },
  { match: /^Gamma$/i, roof: '#e2e5df', wall: '#f7f8f4', accent: '#4f9e3a' },
  { match: /^Delta$/i, roof: '#e4e1ea', wall: '#f8f7fb', accent: '#7d62c9' },
  { match: /^Epsilon$/i, roof: '#ebe3e3', wall: '#fbf8f7', accent: '#d2506f' },
  { match: /^Dom [A-H]$/i, roof: '#e7c98f', wall: '#fff6e6', accent: '#f26f21' },
  { match: /Thư viện/i, roof: '#d9483b', wall: '#fff3dc', accent: '#d9483b' },
  { match: /Căng tin|Canteen/i, roof: '#ffcc3d', wall: '#fff8e0', accent: '#f29d0c' },
];

export const GLASS = { day: '#8fd3ff', frame: '#ffffff', night: '#ffd36b' };

export const TREE = {
  leaf: ['#4caf3b', '#5cbf45', '#3e9e34', '#6cc94c'],
  leafDark: '#2f7a2a',
  leafLight: '#a6e36a',
  trunk: '#8a5a33',
  trunkDark: '#6b4325',
  pine: '#2f8a4a',
  palm: '#6cbf3c',
  outline: 'rgba(30, 60, 20, 0.55)',
};

export const SHADOW = 'rgba(28, 52, 18, 0.28)';
export const SKY = { top: '#7fd0ff', bottom: '#cfeeff', outside: '#2d5a34' };

/** Khu dạng đảo nổi: trời, mây, vách đất. */
export const ISLAND = {
  skyTop: '#8fd3f4',
  skyMid: '#c4e9f7',
  skyBottom: '#eaf6ef',
  cloud: '#ffffff',
  cloudShade: 'rgba(150, 190, 215, 0.45)',
  grass: '#6fb33e',
  forest: '#4a8f35',
  water: '#3aa0e6',
  sand: '#e2c48c',
  soil: '#b07a45',
  soilDark: '#8d5d36',
  rock: '#6f5f52',
  strata: 'rgba(255, 226, 170, 0.45)',
  edge: 'rgba(38, 74, 28, 0.45)',
};

export const UI = {
  gold: '#ffd84a',
  goldDark: '#c58a12',
  green: '#7ed957',
  greenDark: '#3f8f2a',
  blue: '#57b8ff',
  blueDark: '#1f6fb8',
  red: '#ff6b5a',
  ink: '#2b2118',
  paper: '#fff8e6',
  select: '#ffe14d',
};
