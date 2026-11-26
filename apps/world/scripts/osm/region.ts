/**
 * Vùng bản đồ Hòa Lạc. Muốn mở rộng (ví dụ thêm Thạch Thất) thì sửa bbox,
 * chạy lại `npm run osm:fetch` và `npm run osm:build`.
 * Lưu ý: đổi bbox làm dịch gốc toạ độ, edits.json cũ sẽ lệch vị trí.
 */
export const HOALAC = {
  id: 'hoalac',
  name: 'Hòa Lạc',
  /** [nam, tây, bắc, đông] theo độ. */
  bbox: [20.965, 105.465, 21.05, 105.59] as [number, number, number, number],
  /** Điểm mở đầu khi không tìm thấy khuôn viên ĐH FPT trong dữ liệu. */
  start: { lat: 21.0133, lon: 105.5253 },
};
