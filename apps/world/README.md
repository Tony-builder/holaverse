# apps/world · Lớp nền bản đồ Hòa Lạc

Thế giới isometric kiểu Clash of Clans dựng từ dữ liệu thật của Hòa Lạc, lưới ô 5 m gắn GPS, có trình sửa bản đồ ngay trong trình duyệt để cả team cùng chỉnh.

Thế giới mở theo **khu trường đại học**: mỗi khu là một hòn đảo nổi cắt ra từ bản đồ Hòa Lạc 13 × 9,4 km (khu ĐH FPT 1,5 × 1,07 km, khu ĐHQGHN 2,65 × 1,45 km). Xem [docs/world/khu-truong.md](../../docs/world/khu-truong.md).

![Khu ĐH FPT](../../docs/world/anh/khu-fpt.jpg)

![ĐH FPT và làng Tân Xã trên lớp nền](../../docs/world/anh/hoalac-fpt.jpg)

![Làng Tân Xã nhìn gần](../../docs/world/anh/tan-xa.jpg)

## Chạy thử

```bash
npm install          # ở thư mục gốc repo
npm run dev          # mở http://localhost:5173
```

Phím tắt: kéo để di chuyển, cuộn hoặc chụm hai ngón để zoom, bấm đúp để phóng to, `` ` `` để bật số liệu hiệu năng. Thêm `?edit` vào địa chỉ để mở thẳng trình sửa.

## Có gì trong lớp nền

| Lớp | Nguồn | File |
|---|---|---|
| Mặt đất 20 loại (rừng, ruộng lúa, làng, khuôn viên trường, nước…) | ESA WorldCover 10 m + OpenStreetMap | `public/worlds/hoalac/terrain.png` |
| Đường theo cấp, cầu, đường đất | OpenStreetMap | `roads.json` |
| Sông, suối, kênh | OpenStreetMap | `water.json` |
| Toà nhà (chân đế, số tầng) | OpenStreetMap | `buildings.json` |
| Làng, trường, quán, chùa… | OpenStreetMap | `places.json` |
| **Chỉnh tay của team** | Trình sửa trong app | `edits.json` |
| Cây | Tự mọc theo loại đất + cây team trồng | (sinh khi vẽ) |
| Nhà minh hoạ ở làng chưa có nhà trên OSM | Tự sinh theo loại đất, ghi rõ "Minh hoạ" khi bấm | (sinh khi vẽ) |

`edits.json` nằm đè lên dữ liệu OSM và không bao giờ bị ghi đè khi cập nhật OSM, nên sửa tay không mất.

## Sửa bản đồ (không cần biết code)

Xem [docs/world/huong-dan-sua-ban-do.md](../../docs/world/huong-dan-sua-ban-do.md). Tóm tắt: bấm **Sửa bản đồ** → tô đất, vẽ đường, đặt nhà, trồng cây → **Lưu file** → đưa `edits.json` vào repo qua pull request.

## Sửa giao diện, màu sắc

| Muốn đổi | Sửa file |
|---|---|
| Màu cỏ, ruộng, nước, đường, mái nhà | `src/theme/palette.ts` |
| Màu nút, bảng, phông chữ | `src/ui/styles.css` |
| Mẫu nhà (nhà ống, quán ăn, KTX…) và mẫu đường | `src/editor/presets.ts` |
| Loại đất, mật độ cây | `src/world/kinds.ts` |
| Cách vẽ cây | `src/engine/trees.ts` |
| Cách vẽ nhà, mái, cửa sổ | `src/engine/buildings.ts` |

Lưu file là trang dev tự tải lại.

## Cập nhật dữ liệu thật

```bash
npm run osm:fetch     # tải OSM mới nhất về data/osm/ (không commit)
npm run landcover     # đọc ảnh WorldCover trong data/landcover/ (xem đầu file scripts/landcover/worldcover.ts)
npm run osm:build     # dựng lại public/worlds/hoalac/
npm run zones:build   # cắt lại các khu trường (public/worlds/<khu>/) từ bản đồ Hòa Lạc
```

Quy tắc đổi thẻ OSM sang loại đất, cấp đường, loại nhà nằm ở `scripts/osm/classify.ts`. Vùng bản đồ ở `scripts/osm/region.ts`.

## Cấu trúc code

```
src/
  world/     dữ liệu: loại đất, định dạng file, toạ độ GPS ↔ mét, mô hình thế giới, lớp chỉnh sửa
  engine/    vẽ: camera, phép chiếu isometric, mảnh nền theo mức zoom, cây, nhà, nhãn, thứ tự vẽ
  editor/    trình sửa: công cụ, mẫu, hoàn tác
  ui/        giao diện: HUD, minimap, bảng thông tin, điều khiển chuột/cảm ứng
  theme/     bảng màu
scripts/
  osm/       tải và dựng dữ liệu OSM
  landcover/ đọc ảnh vệ tinh WorldCover
test/        kiểm thử (npm test)
```

Kiến trúc chi tiết và các quyết định: [docs/world/kien-truc-ban-do.md](../../docs/world/kien-truc-ban-do.md).

## Kiểm tra trước khi mở PR

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## Ghi nguồn bắt buộc

- Dữ liệu bản đồ © OpenStreetMap contributors, giấy phép ODbL. Phải hiện dòng ghi nguồn trên màn hình (đang có ở chân trang).
- Lớp phủ mặt đất © ESA WorldCover project 2021, chứa dữ liệu Copernicus Sentinel đã xử lý, giấy phép CC BY 4.0.
- Không lấy dữ liệu hình học từ Google Maps vào bản đồ: điều khoản Google Maps không cho phép.
