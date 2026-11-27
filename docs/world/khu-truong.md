# Các khu trường đại học (HV-22)

Bản đồ Hòa Lạc đầy đủ rộng 13 × 9,4 km, quá rộng để chơi và sửa. Thế giới giờ chỉ mở **các khu trường đại học**, mỗi khu là một hòn đảo nổi nhỏ cắt ra từ bản đồ đó:

| Khu | Gồm | Kích thước | Nhà OSM |
|---|---|---|---|
| `fpt` · Đại học FPT (mặc định) | ĐH FPT, Trung tâm Đổi mới sáng tạo Quốc gia (NIC), VKIST, hồ và làng quanh trường | 1,5 × 1,07 km | 24 |
| `vnu` · ĐHQG Hà Nội tại Hòa Lạc | Nhà điều hành, giảng đường HT1–HT4, ĐH Công nghệ, ký túc xá B, C, D | 2,65 × 1,45 km | 135 |

![Khu ĐH FPT nhìn toàn cảnh](anh/khu-fpt.jpg)

![Khu ĐHQGHN nhìn toàn cảnh](anh/khu-vnu.jpg)

## Dùng

- Mở thế giới là vào khu ĐH FPT: thấy cả hòn đảo, rồi camera lướt vào khuôn viên.
- Nút **Đổi khu** (góc dưới trái) hoặc bấm vào thẻ tên khu (góc trên trái) để chọn khu khác. Đổi khu ngay trong trang, bản nháp đang sửa được lưu trước.
- Nút 🏝️ bên phải: bay ra xem trọn hòn đảo. Nút 🎯: về khuôn viên chính.
- Mở thẳng một khu bằng địa chỉ `…/#khu=vnu` hoặc `?khu=vnu`. Lần sau mở lại, app nhớ khu đã xem.
- Mỗi khu có bản nháp riêng: trên máy (`holaverse:<khu>:draft`) và bản nháp chung của team trong Claude (`edits_<khu>/<người>`).

![Bảng chọn khu](anh/chon-khu.jpg)

## Cách cắt khu

Khu được định nghĩa trong `apps/world/scripts/zones/zones.ts`: một hình chữ nhật theo mét của bản đồ Hòa Lạc (chia hết cho 5 m), bán kính bo góc, điểm mở đầu.

```bash
npm run zones:build      # đọc public/worlds/hoalac/, ghi public/worlds/<khu>/ và public/worlds/index.json
```

Script `scripts/zones/build.ts`:

1. Dựng **viền đảo** (`src/world/island.ts`): hình chữ nhật bo góc, mép lượn nhẹ (lùi vào tối đa 26 m) cho tự nhiên. Viền lưu trong `world.json` (`island`).
2. Cắt `terrain.png`; ô có tâm ngoài đảo thành `void` (màu khoá `#000000`).
3. Cắt đường, suối theo viền đảo (`clipPolyline`), giữ toà nhà nằm trọn trong đảo và cách mép ít nhất 3 m, giữ địa danh trên đảo.
4. Ghi `world.json` với `parent: { id: "hoalac", offset: {x, y} }`: toạ độ trong khu = toạ độ Hòa Lạc − offset. Gốc GPS của khu tính lại từ offset nên GPS ↔ mét vẫn đúng.
5. Khu nào đã có `edits.json` thì giữ nguyên, không ghi đè.

Cây và nhà minh hoạ mọc theo ô **của bản đồ Hòa Lạc** (băm theo ô gốc), nên khu và bản đồ đầy đủ (Xưởng công trình) thấy cùng một cây ở cùng một chỗ. Ô sát mép đảo (trong 4 m) không mọc cây.

Thêm khu mới: thêm một dòng vào `ZONES`, chạy `npm run zones:build`, rồi thêm luật `edits_<khu>` và `edits_<khu>/{self}` cho kho dữ liệu của artifact Thế giới nếu chạy trong Claude. Đổi khung của khu đã có làm dịch toạ độ, bản nháp cũ của khu đó sẽ lệch.

## Vẽ đảo

- `src/engine/island.ts` (`IslandPainter`): trời dải màu, mây trôi bên dưới đảo, vách đất ba lớp (đất, đất sẫm, đá) dưới các mép quay về phía người xem, mép trên theo loại đất ở mép (cỏ, rừng, nước trong như bể cá, cát). Vách dựng sẵn thành vài `Path2D` trong toạ độ iso nên mỗi khung chỉ tô lại.
- `Renderer` cắt lớp nền theo viền đảo, rồi vẽ một nét viền mảnh quanh mặt đảo. Bản đồ không có `island` (Hòa Lạc đầy đủ trong Xưởng) vẫn vẽ như cũ.
- Camera không cho thu nhỏ quá cỡ vừa cả đảo, không cho tâm trôi xa đảo.
- Màu trời, mây, vách: `ISLAND` trong `src/theme/palette.ts`.

## Đẹp hơn ở mọi khu

- **Viền vùng đất mượt**: viền ô cắt góc hai lượt (`smoothLoop` trong `engine/contour.ts`), bậc thang răng cưa thành đường chéo, cạnh dài vẫn thẳng. Mảnh nền lấy thêm 5 ô viền để các mảnh khớp nhau.
- **Rừng nhìn xa** in tán cây sáng tối thay cho mảng xanh phẳng; bản đồ nhỏ dùng viền mượt cả ở mức xa.
- **Bảng màu dịu hơn**: đất trống, công trường màu cát nhạt; mái giảng đường, ký túc xá bớt sặc; toà ĐH FPT tường trắng, mái bê tông sáng, mỗi toà một màu nhấn (Alpha mái vườn xanh, viền cam FPT).

![Khu ĐH FPT nhìn gần](anh/khu-fpt-gan.jpg)

## Ghi chú

- `public/worlds/hoalac/` vẫn là dữ liệu nguồn (đầu vào của `zones:build`, dùng cho Xưởng công trình). Bản build của thế giới bỏ thư mục này (plugin trong `apps/world/vite.config.ts`), nên thế giới nhẹ còn khoảng 650 KB.
- Công trình lớp 2 viết theo toạ độ Hòa Lạc; khi gộp vào một khu, trừ `parent.offset` của khu đó.
- Chưa có khu ĐH Chính trị (phía nam ĐHQGHN) và Học viện Tài chính (phía bắc ĐH FPT); thêm được bằng một dòng trong `zones.ts`.
