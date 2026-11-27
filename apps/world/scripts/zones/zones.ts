/**
 * Các khu trường đại học cắt ra từ bản đồ Hòa Lạc (lớp 1).
 *
 * Mỗi khu là một hình chữ nhật theo toạ độ mét của bản đồ Hòa Lạc (gốc tây bắc,
 * x đông, y nam), làm tròn theo ô 5 m. Muốn thêm khu: thêm một dòng rồi chạy
 * `npm run zones:build`. Đổi khung của khu đã có làm dịch toạ độ, bản nháp cũ
 * của khu đó sẽ lệch.
 */
export interface ZoneDef {
  id: string;
  name: string;
  subtitle: string;
  /** [x0, y0, x1, y1] mét trên bản đồ Hòa Lạc. */
  rect: [number, number, number, number];
  /** Bán kính bo góc đảo, mét. */
  corner: number;
  /** Tìm điểm mở đầu theo tên khuôn viên. */
  focus: RegExp;
  /** Điểm mở đầu đặt tay (mét trên bản đồ Hòa Lạc), thay cho tâm khuôn viên. */
  start?: [number, number];
  seed: number;
}

export const PARENT = 'hoalac';

export const ZONES: ZoneDef[] = [
  {
    id: 'fpt',
    name: 'Đại học FPT',
    subtitle: 'ĐH FPT · Trung tâm Đổi mới sáng tạo Quốc gia · VKIST',
    rect: [5800, 3550, 7300, 4620],
    corner: 170,
    focus: /Đại học FPT/i,
    seed: 3,
  },
  {
    id: 'vnu',
    name: 'ĐHQG Hà Nội tại Hòa Lạc',
    subtitle: 'Nhà điều hành · giảng đường HT · ĐH Công nghệ · ký túc xá',
    rect: [3150, 4700, 5800, 6150],
    corner: 220,
    focus: /Đại học Quốc gia/i,
    // Khuôn viên ĐHQGHN rộng gần 1.000 ha, phần lớn là rừng: mở đầu ở cụm giảng đường HT.
    start: [4330, 5640],
    seed: 7,
  },
];

export const DEFAULT_ZONE = 'fpt';
