# Hướng dẫn sửa bản đồ Hòa Lạc

Dành cho mọi người trong team, không cần biết code. Mất khoảng 10 phút cho lần đầu.

## 1. Mở trình sửa

1. Mở bản đồ (link bản xem thử, hoặc `npm run dev` nếu chạy trên máy).
2. Bấm nút vàng **Sửa bản đồ** ở góc dưới phải. Thanh công cụ hiện bên trái.

Mọi thứ bạn sửa vào **bản nháp** riêng, tự lưu trên trình duyệt của bạn. Dữ liệu gốc không bị đụng tới, nên cứ thử thoải mái; sai thì **Hoàn tác** (Ctrl+Z) hoặc **Bỏ bản nháp**.

## 2. Các công cụ

| Công cụ | Phím | Cách dùng |
|---|---|---|
| 👆 Chọn | 1 | Bấm vào nhà, đường, địa danh để sửa tên, loại, số tầng, màu mái, màu tường. Kéo nhà đang chọn để dời chỗ. |
| 🖌️ Tô đất | 2 | Chọn loại đất và cỡ cọ ở thanh dưới, kéo trên bản đồ. Alt + bấm để hút loại đất tại chỗ. |
| 🛣️ Vẽ đường | 3 | Chọn loại đường, bấm từng điểm. Bấm lại điểm cuối, bấm đúp hoặc Enter để xong. Esc để huỷ. Điểm tự bám vào đường có sẵn trong 4 m. |
| 🏠 Đặt nhà | 4 | Chọn mẫu (nhà ống, nhà trọ, quán ăn, KTX…), bấm để đặt. R để xoay 15°. Khi bật **Bám đường**, nhà tự quay mặt ra đường gần nhất. |
| 🌳 Cây | 5 | **Trồng**: bấm để trồng loại cây đã chọn. **Dọn**: kéo để dọn cây và nhà minh hoạ tự sinh (ví dụ dọn chỗ làm sân). |
| 🧹 Xoá | 6 | Bấm vào nhà, đường, cây hoặc nhãn địa danh để xoá. |

Khi đang dùng công cụ, giữ **Space** rồi kéo (hoặc kéo chuột phải, hay dùng hai ngón tay) để di chuyển bản đồ.

## 3. Lưu và gửi cho team

Bản nháp chỉ nằm trên máy bạn. Để cả team thấy:

1. Bấm **💾 Lưu file** → **Tải edits.json**.
2. Vào GitHub, repo `Tony-builder/holaverse`, mở thư mục `apps/world/public/worlds/hoalac/`.
3. Bấm **Add file → Upload files**, kéo `edits.json` vào (ghi đè file cũ).
4. Ở dưới, chọn **Create a new branch**, đặt tên `feat/HV-123-mo-ta` theo mã việc trên Notion, bấm **Propose changes**, rồi **Create pull request** với tiêu đề `[HV-123] Mô tả`.
5. Khi PR được duyệt và merge, mọi người tải lại trang là thấy.

File `edits.json` chứa **toàn bộ** chỉnh sửa (của bạn và của team trước đó), nên không làm mất việc của ai. Nếu hai người sửa cùng lúc, người merge sau mở file của mình bằng **📂 Mở file**, rồi Lưu file lại để gộp.

## 4. Sửa đất bằng Photoshop

Hợp khi cần tô vùng lớn (ví dụ vẽ lại cả một cánh đồng theo ảnh vệ tinh).

1. Trong trình sửa, bấm **🖼️ Ảnh đất → Tải ảnh đất**. Mỗi điểm ảnh là một ô 5 m.
2. Mở trong Photoshop. Dùng **Pencil** (không dùng Brush mềm), tô bằng đúng các màu trong bảng ở cửa sổ Ảnh đất.
3. Lưu PNG, giữ nguyên kích thước.
4. Bấm **🖼️ Ảnh đất → Mở ảnh đã sửa**. Chỗ nào khác sẽ thành thay đổi trong bản nháp.

## 5. Nhà minh hoạ ở làng

OpenStreetMap mới vẽ khoảng 3.400 toà nhà ở Hòa Lạc, chủ yếu trong Khu CNC, ĐH FPT và ĐHQG. Ở các làng chưa có dữ liệu, bản đồ tự sinh **nhà minh hoạ** (giống cây tự mọc): nhà ống 1–4 tầng trên đất khu dân cư, dày hơn ở sát đường. Bấm vào sẽ thấy chữ "Minh hoạ".

- Muốn giữ một căn (ví dụ đó là quán cơm thật): chọn nhà → **Biến thành nhà thật**, rồi đặt tên, đổi tầng, dời chỗ. Nhà này vào `edits.json` như nhà team thêm.
- Muốn bỏ: dùng **Xoá** hoặc **Cây → Dọn**.
- Muốn tắt hẳn: đặt `houses` về 0 trong `apps/world/src/world/kinds.ts`.

## 6. Mẹo

- Đặt nhà dọc đường làng: bật **Bám đường**, chọn **Nhà ống 3 tầng**, bấm liên tục dọc mép đường.
- Đổi màu mái cả dãy nhà cho nổi: chọn từng nhà → màu mái.
- Thấy dữ liệu OSM sai (ví dụ đường đã đổi hướng): xoá đường cũ, vẽ đường mới. Nếu muốn sửa tận gốc cho cả cộng đồng, sửa trên openstreetmap.org.
- Bản nháp mất khi xoá dữ liệu trình duyệt hoặc đổi máy, nên Lưu file khi xong mỗi buổi.
