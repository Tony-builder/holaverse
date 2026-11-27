# Kiến trúc lớp nền bản đồ (HV-12)

Tài liệu cho developer. Hướng dẫn cho người dùng trình sửa: [huong-dan-sua-ban-do.md](huong-dan-sua-ban-do.md).

## Hệ toạ độ

- Đơn vị mét, gốc ở góc tây bắc vùng bản đồ (21,05° B; 105,465° Đ). `x` tăng về phía đông, `y` tăng về phía nam.
- Lưới ô 5 m: ô `(col, row) = (floor(x/5), floor(y/5))`, chỉ số `row * cols + col`. Hòa Lạc là 2600 × 1883 ô.
- GPS ↔ mét: `src/world/geo.ts`, phép chiếu phẳng quanh vùng (sai số dưới 1 m trên 13 km). Vị trí GPS thật của shipper, quán, nhà trọ đi qua đây để lên bản đồ.
- Isometric 2:1 (`src/engine/iso.ts`): `isoX = (x − y)·6,4`, `isoY = (x + y)·3,2 − z·7,2` px ở zoom 1. Một ô 5 m là hình thoi 64 × 32 px. Hướng bắc chỉ lên trên bên phải.

## Khu trường đại học

Thế giới không mở cả bản đồ Hòa Lạc nữa mà mở từng khu (đảo nổi) cắt từ nó: `public/worlds/index.json` liệt kê khu, mỗi khu một thư mục `public/worlds/<khu>/` cùng định dạng dưới đây, thêm `parent.offset` (toạ độ khu = toạ độ Hòa Lạc − offset) và `island` (viền đảo). Chi tiết: [khu-truong.md](khu-truong.md).

## Ba lớp dữ liệu

```
OSM + WorldCover (base)  →  edits.json của repo (under)  →  bản nháp trên máy (effective)
```

- `WorldModel` (`src/world/model.ts`) giữ cả ba. Mọi chỉnh sửa đi qua `setCells`, `putRoad`, `putBuilding`, `addTree`… để chỉ mục không gian, mặt nạ ô và bộ đệm vẽ cập nhật đúng.
- `exportAll()` = khác biệt so với OSM, ghi ra `edits.json`. `exportDraft()` = khác biệt so với repo, lưu `localStorage`.
- Đối tượng OSM giữ id gốc (`w123` = way 123), đối tượng team thêm có id `e-…`. Cập nhật OSM chỉ đổi base; chỉnh tay vẫn áp được miễn id còn.

## Định dạng file (`public/worlds/hoalac/`)

| File | Nội dung |
|---|---|
| `world.json` | Kích thước lưới, gốc GPS, điểm camera mở đầu, nguồn |
| `terrain.png` | Mỗi điểm ảnh một ô; màu = loại đất theo `keyColor` trong `src/world/kinds.ts` |
| `roads.json` | `{id, c: cấp, w: rộng m, n: tên, o: một chiều, b: 1 cầu, u: 1 đường đất, p: [x0,y0,…]}` |
| `buildings.json` | `{id, t: loại, l: tầng, h: cao m, n, r: kiểu mái, roof, wall, p: viền}` |
| `places.json` | `{id, k: campus/village/poi…, n, x, y, g: nhóm, area?}` |
| `water.json` | Sông suối dạng đường `{id, c, w, p}`; mặt nước rộng đã tô vào `terrain.png` |
| `edits.json` | Lớp chỉnh tay, xem `EditsFile` trong `src/world/edits.ts` |

## Vẽ

1. **Nền** (`engine/ground.ts`, `engine/tiles.ts`): vẽ từ trên xuống theo mét vào các mảnh canvas, rồi một phép affine (`Camera.groundMatrix`) biến thành isometric. Mỗi loại đất dò viền thành hình liền, bo góc (`engine/contour.ts`), không tô từng ô. Có 6 mức chi tiết (`engine/levels.ts`) từ 0,2 đến 25 px/m; camera chọn mức gần mật độ màn hình. Mảnh vẽ dần trong 9 ms mỗi khung, mảnh chưa xong thì tạm dùng mức thấp hơn, bộ đệm LRU giới hạn số px (36 triệu trên máy tính, 14 triệu trên điện thoại).
2. **Vật thể** (`engine/renderer.ts`): nhà là khối đùn từ viền chân đế (`engine/buildings.ts`), cây là sprite (`engine/trees.ts`); cả hai đệm sẵn theo bậc zoom. Thứ tự vẽ sắp topo theo hộp bao trên mặt đất (`engine/depth.ts`). Quá nhiều cây thì tỉa đều và phóng to cây còn lại.
3. **Nhãn** (`engine/labels.ts`): xếp theo độ quan trọng, bỏ nhãn chồng nhau.
4. Chỉ vẽ lại khi camera, dữ liệu hoặc hoạt cảnh đổi.

Cây và **nhà minh hoạ** không lưu trong file: mỗi ô tự quyết có cây, có nhà hay không bằng hàm băm theo toạ độ và mật độ của loại đất (`trees`, `houses` trong `src/world/kinds.ts`), nên cố định giữa các lần tải. Nhà minh hoạ chỉ mọc ở đất khu dân cư chưa có nhà OSM, dày hơn trong 10 m quanh đường, id `d<chỉ số ô>`. Team trồng thêm, dọn bớt, hoặc "biến thành nhà thật" qua `edits.json`.

## Quyết định

| Quyết định | Lý do | Phương án đã cân nhắc |
|---|---|---|
| OpenStreetMap + ESA WorldCover, không dùng Google Maps | Dữ liệu mở được vẽ lại; điều khoản Google Maps cấm dựng bộ dữ liệu bản đồ từ Google | Vietmap, Goong (có phí, cần hợp đồng dữ liệu) |
| Canvas 2D tự viết, chưa dùng Phaser | Vẽ nền bằng một phép affine, toàn quyền LOD cho bản đồ 4,9 triệu ô; ít phụ thuộc, AI và người mới đọc dễ | Phaser 4 + Tiled: tilemap 4,9 triệu ô quá nặng; có thể chuyển lớp vật thể sang Phaser/Pixi khi cần hàng nghìn agent di chuyển |
| Chỉnh sửa là lớp riêng (`edits.json`) | Cập nhật OSM không xoá công sức của team; review được bằng pull request | Sửa thẳng file OSM đã dựng (mất khi dựng lại) |
| Lưới 5 m | Đủ chi tiết cho lối đi, sân, nhà ống 4–5 m; 4,9 triệu ô vẫn vừa bộ nhớ điện thoại | 2 m (30 triệu ô, quá nặng), 10 m (mất lối nhỏ) |
| Trình sửa trong app + PNG cho Photoshop | Người không code sửa được ngay; vùng lớn tô bằng công cụ quen thuộc | Tiled (phải cài, không thấy đúng phong cách vẽ) |

## Việc tiếp theo gợi ý

- ~~Thêm toà nhà ĐH FPT đúng hình~~: đang làm ở lớp 2, sửa trong Xưởng công trình ([xuong-cong-trinh.md](xuong-cong-trinh.md)), chưa gộp vào thế giới.
- Đồ thị đường (`roads.json`) → tìm đường cho shipper theo đường thật, thay cho A* trên lưới ô.
- Lớp agent (sinh viên, shipper) dùng cùng `Camera` và `depthOrder`.
- ~~Thu nhỏ thế giới~~: đã cắt thành các khu trường dạng đảo ([khu-truong.md](khu-truong.md)).
- Kiểm thử hiệu năng trên điện thoại tầm trung; nếu cần, chuyển lớp vật thể sang WebGL.
