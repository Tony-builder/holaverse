# Đóng góp vào HolaVerse

Tài liệu này dành cho mọi người viết code cho HolaVerse. Bản quy trình đầy đủ nằm trên Notion: **HolaVerse HQ → Tài liệu & Quy trình → SOP · Quy trình code**.

## Nguyên tắc

- Notion là nơi duy nhất để giao việc. Mọi nhánh và PR gắn với một công việc `HV-xxx`.
- `main` luôn deploy được. Không ai push thẳng vào `main`, kể cả Founder.
- Nhánh sống ngắn, không quá 3 ngày. Việc lớn hơn thì chia nhỏ trên Notion trước.
- Agent đề xuất, con người duyệt. Agent không bao giờ tự trừ tiền khi người dùng chưa xác nhận.

## Từ công việc tới merge

1. Trên Notion, kéo công việc sang **Đang làm**. Ghi nhớ mã, ví dụ `HV-12`.
2. Tạo nhánh từ `main`:

   ```bash
   git switch main && git pull
   git switch -c feat/HV-12-order-state-machine
   ```

   | Tiền tố | Dùng cho |
   |---|---|
   | `feat/HV-…` | Tính năng |
   | `fix/HV-…` | Sửa lỗi |
   | `agent/HV-…` | Prompt, model, tool, quyền của agent |
   | `hotfix/HV-…` | Sửa gấp trên production |
   | `refactor/`, `perf/`, `test/` + `HV-…` | Cải tiến kỹ thuật có mã việc |
   | `chore/HV-…`, `docs/HV-…`, `ci/HV-…` | Việc lặt vặt, tài liệu, CI có mã việc trên Notion |
   | `chore/…`, `docs/…`, `deps/…`, `ci/…` | Việc lặt vặt không cần mã HV |

3. Commit theo [Conventional Commits](https://www.conventionalcommits.org/), kèm mã việc:

   ```
   feat(order): thêm máy trạng thái đơn (HV-12)
   fix(map): sửa toạ độ quán bị lệch ở zoom 3 (HV-31)
   ```

4. Mở pull request, tiêu đề `[HV-12] Máy trạng thái đơn hàng`, điền đủ mẫu PR. Action **Notion sync** tự ghi link PR vào công việc và chuyển sang **Chờ review**.
5. CI phải xanh (lint, typecheck, test, build) và **PR lint** phải đạt.
6. Review:
   - Code thường: 1 người duyệt.
   - Chạm thanh toán, dữ liệu cá nhân, quyền tool của agent, hạ tầng, workflow: 2 người duyệt (có Tech Lead). Check **Sensitive review** chặn merge cho tới khi đủ. Khi đội còn ít hơn 3 người có quyền ghi, check tự hạ xuống số người duyệt thực có (không tính tác giả).
   - Người review phản hồi trong 1 ngày làm việc. Có thể dùng Claude Code để review sơ bộ, nhưng người vẫn là người approve.
7. **Squash merge**, nhánh tự xoá. Notion sync chuyển công việc sang **Xong**.

## Definition of Done

- Đạt tiêu chí xong ghi trong công việc trên Notion.
- PR đã merge, CI xanh, có test cho logic mới hoặc lỗi vừa sửa.
- Đã lên staging và tự kiểm tra trên staging.
- Tài liệu (README, ADR, Notion) đã cập nhật nếu cách dùng thay đổi.

## Phát hành

- `main` tự deploy lên staging.
- Production theo tag `vX.Y.Z` (SemVer), ưu tiên thứ Ba và thứ Năm. Không phát hành tối thứ Sáu, trước ngày lễ, trước Tết.
- Mỗi lần phát hành có release note ngắn trên GitHub Releases:

  ```bash
  gh release create v0.3.0 --generate-notes
  ```

- Thay đổi agent đi theo **SOP · Phát hành và giám sát agent**: eval → (R2/R3) kiểm toán an toàn → chạy thử 5% ít nhất 24 giờ → Founder duyệt → 100%.

## Hotfix

Nhánh `hotfix/HV-…` từ `main`, 1 người duyệt, deploy ngay, viết biên bản sự cố trong 48 giờ theo **SOP · Xử lý sự cố**.

## Secrets và dữ liệu

- Khoá API, token chỉ nằm trong GitHub Secrets hoặc biến môi trường của nền tảng deploy. Dùng `.env.example` để liệt kê tên biến, không có giá trị thật.
- Dữ liệu thật của sinh viên, quán, nhà trọ, shipper không bao giờ vào repo, issue hay log CI. Dữ liệu mẫu phải ẩn danh.
- Lỡ commit secret: báo Founder ngay, **thu hồi và tạo khoá mới** (xoá commit không đủ).

## Code review: người review nhìn gì

1. Đúng vấn đề trong công việc HV chưa, có làm thừa không.
2. Lỗi logic, trường hợp biên, xử lý lỗi.
3. Bảo mật: quyền truy cập, dữ liệu cá nhân, đầu vào từ người dùng và từ LLM.
4. Test đủ để lần sau sửa không vỡ.
5. Đọc có hiểu không. Góp ý về code, không về người.
