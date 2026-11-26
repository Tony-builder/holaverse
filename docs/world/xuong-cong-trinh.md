# Xưởng công trình · Lớp 2 (HV-21)

Lớp 2 dựng lại các toà có kiến trúc riêng (Alpha, Beta, Gamma, Delta, Epsilon, Dom A–H, căng tin) thay cho hộp đơn giản của OpenStreetMap. Lớp này **được sửa ở một nơi riêng** là Xưởng công trình (`apps/studio`), và **chưa được thế giới chính đọc**. Khi team duyệt xong, một việc riêng sẽ gộp lớp 2 vào thế giới.

```
apps/world  ── thế giới chính: lớp nền (OSM + WorldCover + edits.json). KHÔNG đọc lớp 2.
apps/studio ── Xưởng: lớp nền làm nền mờ + lớp 2 để dựng, căn chỗ, duyệt.
                 │
                 └─ xuất ra apps/world/public/worlds/hoalac/layers/landmarks.json (qua PR)
```

![Khung Dựng: Toà Alpha trên mảnh đất thật, khối giữa đang chọn](anh/xuong-dung.jpg)

![Khung Bản đồ: lớp 2 đặt vào Hòa Lạc, toà OSM bị thay đã ẩn](anh/xuong-ban-do.jpg)

## Mở Xưởng

- **Trong Claude** (cả team sửa chung, tự lưu): mở artifact *Xưởng công trình · HolaVerse*. Owner chia sẻ cho thành viên từ nút Share; người có quyền Contributor trở lên sửa được, người chỉ xem (Viewer) thì xem.
- **Ở máy** (một mình, lưu trong trình duyệt):

  ```bash
  npm install
  npm run studio   # http://localhost:5174
  ```

## Dùng

| Việc | Cách |
|---|---|
| Xem một toà phóng to | Chọn ở danh sách trái, tab **Dựng**. Xoay góc nhìn ⟲ ⟳ (phím Q, E) để xem cả 4 mặt |
| Chọn, dời một khối | Bấm vào khối trong khung Dựng, kéo khối đã chọn. Phím mũi tên nhích 0,5 m, Shift + mũi tên 5 m |
| Thêm khối | **+ Khối** (đặt cạnh khối đang chọn), **Nhân bản**, **Chồng lên trên** (khối nhỏ hơn đặt trên đỉnh) |
| Đổi hình | Bảng phải: dài, sâu, số tầng (cao tự tính 3,6 m/tầng), đặt cao, xoay riêng, mặt đứng, mái, màu, biển tên |
| Đặt toà vào bản đồ | Tab **Bản đồ** → **Dời** rồi kéo toà; ⟲/⟳ 15° để xoay; hoặc gõ số ở ô Vị trí, Hướng |
| Toà OSM nào bị thay | **Toà bị thay** rồi bấm vào toà OSM trên bản đồ để thêm/bỏ. Toà bị thay sẽ ẩn (chỉ trong Xưởng) |
| Dựng một toà mới | Tab Bản đồ, bấm vào toà OSM → **Dựng chi tiết toà này** (lấy đúng chỗ, hướng, cỡ). Hoặc **+ Mới** để tạo trống |
| Ảnh so sánh | Mục Ảnh tham khảo: tải ảnh 4 góc lên, bấm ảnh để đặt nổi cạnh khung, chỉnh độ trong |
| Duyệt | Trạng thái **Nháp → Chờ duyệt → Đã duyệt** |
| Hoàn tác | Ctrl+Z, làm lại Ctrl+Shift+Z (từng phiên của mỗi người) |

Hai người sửa cùng một toà thì bản ghi sau thắng, nên **chia việc theo toà** (ghi tên vào ô Ghi chú hoặc Notion).

## Mô hình dữ liệu

Mỗi công trình là một file con trong `landmarks.json`:

```jsonc
{
  "id": "fpt-alpha",
  "name": "Toà Alpha",
  "cluster": "fpt",
  "replaces": ["w550535266"],          // id toà OSM bị thay
  "origin": { "x": 6464.4, "y": 4060.2 }, // mét, hệ toạ độ thế giới (x đông, y nam)
  "rot": -38,                           // độ, quay quanh origin
  "status": "draft",                    // draft | review | done
  "parts": [                            // các khối hộp, đo theo trục riêng của toà
    { "id": "fpt-alpha-9", "name": "Cổng vào trường (trên cổng)", "x": -1.2, "y": 0, "w": 19.5, "d": 21.4,
      "r": 0, "z": 7.8, "h": 20.4, "floors": 5, "facade": "checker", "roof": "garden",
      "wall": "#f2f2ee", "trim": "#d9dcdc", "roofColor": "#cfd3d6" }
  ]
}
```

- Mặt trước của khối là phía `y` dương; biển tên (`sign`) vẽ ở mặt này.
- Mặt đứng: `windows`, `glass`, `grid`, `checker` (ô cờ đặc–rỗng có cây, kiểu toà Alpha), `green` (ô cờ kính và hộp cây), `louver`, `balcony`, `shop`, `shed`, `plain`.
- `z` > 0 cho khối nổi: dùng để làm cổng xuyên nhà hoặc phần đua ra (khối kính bên dưới đặt `h` đúng bằng `z` của khối trên).
- Mái: `parapet`, `flat`, `garden`, `solar`, `gable`, `hip`.
- Dữ liệu đọc vào luôn qua `parseLandmarksFile` (kẹp số, sửa màu sai, chỉ nhận link ảnh `https://` hoặc ảnh đã tải lên Xưởng).

Trong Claude, mỗi công trình là một tài liệu `landmarks/<id>` (trường `json`), ảnh chung của cụm ở `clusters/<cụm>`.

## Toà Alpha theo thiết kế thật

Toà hành chính ĐH FPT (VTN Architects, KTS Võ Trọng Nghĩa, 2017, 7 tầng) được dựng lại theo bản vẽ mặt đứng và ảnh công bố trên [ArchDaily](https://www.archdaily.com/882225/fpt-university-administrative-building-vtn-architects) và [Dezeen](https://www.dezeen.com/2017/10/20/vo-trong-nghia-trees-chequerboard-facade-fpt-university-hanoi/):

- **Màu**: bê tông trắng `#f2f2ee`, ô rỗng xám tối có cây; mái vườn xanh. Thân nhà không có màu cam; chữ `FPT UNIVERSITY` cam `#f26f21` dựng ở bồn cỏ trước nhà.
- **Dáng "chuồn chuồn"** (33 mô-đun vuông theo chiều dài, mỗi ô ≈ 1 tầng ≈ 3,9 m): đuôi phía tây nam bậc thang 1→6 tầng, đỉnh 7 tầng, cổng xuyên nhà cao 2 tầng ở giữa, hạ xuống eo 4 tầng, đầu phía hồ cao 7 tầng đua ra trên chân kính 2 tầng.
- Hướng giữ theo chân đế OSM (`rot` −38°): mặt trước nhìn ra đường N16, hồ ở phía sau đầu nhà.
- Sinh bởi hàm `alphaParts` trong `apps/world/scripts/layers/seed-landmarks.ts`; sửa tiếp trong Xưởng như mọi toà khác.

![Toà Alpha dựng lại theo thiết kế VTN trên bản đồ Xưởng](anh/xuong-alpha.jpg)

## Cụm ĐHQGHN tại Hòa Lạc (cụm `vnu`)

12 công trình mới của ĐHQGHN, dựng theo ảnh trên không đăng ngày 18/6/2026 (CafeBiz) và tin của ĐHQGHN, vị trí lấy từ OSM (11/2026). Mã nguồn: `apps/world/scripts/layers/vnu.ts`.

| Công trình | Nguồn vị trí | Ghi chú |
|---|---|---|
| Tòa nhà Trung tâm điều hành | 3 chân đế OSM (đang xây) | Tháp 12 tầng ~52 m + 3 khối thấp nối hành lang cầu; khối thứ tư đặt theo ảnh |
| Giảng đường HT1, HT2, HT2A (Zone 4) | Chân đế OSM, tách thành khối | Trắng + đỏ đất nung, mái pin mặt trời |
| Giảng đường HT3, HT4 (Zone 3) | Ranh giới công trường OSM | 8 tầng, ~43.000 m² sàn; vị trí từng khối là phỏng đoán |
| Trường ĐH Công nghệ GĐ1 | Ranh giới trường trên OSM | Nhà đa năng hình trống (khối trụ), 5 khối 2–6 tầng, 2 nhà xưởng; cách xếp là phỏng đoán |
| Ký túc xá B1, B2, C1, nhà ăn B4, C4 | Chân đế OSM | B2 11 tầng; mái đỏ hồng |

Chưa dựng vì chưa rõ vị trí: Trung tâm Thư viện và Tri thức số, khu giảng đường VNC2, Trung tâm Thực hành 4.0 (đều đang xây).

![Trường ĐH Công nghệ trên bản đồ Xưởng](anh/xuong-vnu.jpg)

### Khối trụ và tách chân đế

- Khối có thể là **hộp** hoặc **trụ tròn** (`shape: "round"`, dài = sâu là hình tròn, khác nhau là bầu dục). Trụ vẽ thành lăng trụ 24 cạnh, mái `hip`/`gable` thành mái nón.
- `rectParts()` (geometry.ts) tách chân đế chữ L, U, H của OSM thành các khối hộp theo trục toà, dùng cho HT1, HT2, ký túc xá.

## Bản phác ban đầu

`npm run layers:seed -w @holaverse/world` dựng 15 toà FPT và 12 công trình ĐHQGHN từ chân đế OSM (hình chữ nhật nhỏ nhất bao chân đế, xoay để mặt trước nhìn về phía người xem) và ghép khối theo ảnh trên không. **Ghi đè** `layers/landmarks.json`, chỉ dùng khi làm lại từ đầu. Số tầng, màu là phỏng đoán: cần đối chiếu ảnh 4 góc (HV-13).

## Gộp vào thế giới chính (việc sau, chưa làm)

1. Trong Xưởng: duyệt các toà (trạng thái **Đã duyệt**).
2. **Xuất / Gộp → Tải landmarks.json** (có thể chỉ xuất toà đã duyệt), thay file `apps/world/public/worlds/hoalac/layers/landmarks.json` trên nhánh mới, mở PR.
3. Việc gộp (tạo mã HV mới): trong `apps/world`
   - nạp `layers/landmarks.json` trong `world/load.ts` (thêm vào `world.json → files`),
   - `renderer.hidden` = tất cả id trong `replaces`,
   - thêm một `ExtraLayer` vẽ bằng `drawLandmark` (giống `apps/studio/src/map-view.ts`),
   - bấm chọn công trình trong thế giới hiện thẻ thông tin.
   Hook `extraLayers`, `hidden`, `worldAlpha` của `Renderer` đã có sẵn và mặc định không đổi gì cho thế giới chính.

Kiểm thử `apps/world/test/landmarks.test.ts` khẳng định thế giới chính **chưa** đọc lớp này; khi gộp, sửa kiểm thử đó.
