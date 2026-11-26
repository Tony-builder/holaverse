# Bộ quy trình GitHub cho HolaVerse

Bộ file này đưa quy trình code trên Notion (**SOP · Quy trình code**) vào GitHub: mẫu issue và PR, nhãn, người review tự động, CI, kiểm tra quy ước, chặn merge khi chạm vùng nhạy cảm, và đồng bộ trạng thái công việc `HV-xxx` về Notion.

## Có gì trong bộ

| File | Tác dụng |
|---|---|
| `.github/pull_request_template.md` | Mẫu PR: mã Notion, cách kiểm tra, checklist bảo mật |
| `.github/ISSUE_TEMPLATE/` | Mẫu Báo lỗi, Đề xuất tính năng, Thay đổi agent; tắt issue trống |
| `.github/labels.yml` | 21 nhãn: loại, ưu tiên, khu vực, rủi ro tool R2/R3 |
| `.github/CODEOWNERS` | Tự gán người review; vùng nhạy cảm gán cả Founder và Tech Lead |
| `.github/workflows/ci.yml` | Chặn file bí mật; tự nhận Node hoặc Python và chạy lint, typecheck, test, build |
| `.github/workflows/pr-lint.yml` | Bắt buộc nhánh `<loại>/HV-123-…` và tiêu đề `[HV-123] …`; nhánh `chore/`, `docs/`, `deps/`, `ci/` không mã được miễn |
| `.github/workflows/sensitive-review.yml` | PR chạm thanh toán, dữ liệu cá nhân, tool agent, hạ tầng, workflow cần tối đa 2 người duyệt; tự hạ theo số người có quyền ghi (không tính tác giả) |
| `.github/workflows/notion-sync.yml` + `.github/scripts/notion-sync.mjs` | Mở PR → công việc sang **Chờ review** và ghi link PR; merge → **Xong** |
| `.github/dependabot.yml` | Cập nhật thư viện hằng tuần (thứ Ba) |
| `CONTRIBUTING.md` | Quy tắc cho developer: nhánh, commit, review, Definition of Done, phát hành |
| `SECURITY.md` | Cách báo lỗ hổng và cam kết phản hồi |
| `scripts/setup-repo.sh` | Một lệnh cấu hình repo: merge, nhãn, biến Notion, bảo vệ nhánh |

## Cài đặt (khoảng 15 phút)

1. **Tạo repo** trên GitHub (ví dụ `holaverse`), clone về máy.
2. **Chép toàn bộ bộ file** vào thư mục gốc repo (giữ nguyên thư mục `.github`), rồi:

   ```bash
   chmod +x scripts/setup-repo.sh
   git add . && git commit -m "chore: thêm quy trình GitHub" && git push origin main
   ```

3. **Tạo Notion integration:** vào notion.so/profile/integrations → New integration (Internal) → chỉ cần quyền Read/Update content → sao chép token. Mở database **Công việc** trên Notion → `•••` → **Connections** → thêm integration vừa tạo.
4. **Chạy script** (cần `gh auth login` trước):

   ```bash
   # Giai đoạn một người:
   scripts/setup-repo.sh <owner>/holaverse <github-cua-Tony> --solo
   # Khi có Tech Lead:
   scripts/setup-repo.sh <owner>/holaverse <github-cua-Tony> <github-tech-lead>
   ```

   Script hỏi Notion token và lưu thành secret `NOTION_TOKEN`; token không nằm trong file nào.

5. Commit thay đổi `CODEOWNERS` mà script vừa điền tên, qua một PR đầu tiên, ví dụ nhánh `chore/codeowners`.

## Trạng thái repo Tony-builder/holaverse (26/11/2026)

| Hạng mục | Trạng thái |
|---|---|
| Repo private, bộ quy trình trên `main` | Xong |
| Chỉ squash merge, tự xoá nhánh sau merge, gợi ý cập nhật nhánh PR | Xong |
| 21 nhãn chuẩn | Xong (còn 9 nhãn mặc định của GitHub, có thể xoá) |
| Biến `NOTION_TASKS_DB_ID` | Xong |
| Dependency graph, Dependabot alerts, malware alerts, security updates | Xong |
| Luật bảo vệ `main`: bắt buộc PR, check CI + PR lint + Sensitive review, nhánh cập nhật, giải quyết hội thoại, lịch sử thẳng, áp dụng cả admin, cấm force push và xoá | Đã tạo, **chưa có hiệu lực** cho tới khi tài khoản lên GitHub Pro |
| Secret `NOTION_TOKEN` | Founder tự thêm (token không đi qua người khác) |

Thêm secret: [Settings → Secrets and variables → Actions → New repository secret](https://github.com/Tony-builder/holaverse/settings/secrets/actions/new), tên `NOTION_TOKEN`.

## Hai lưu ý

- **Repo private trên gói GitHub Free không có bảo vệ nhánh.** Sinh viên nhận GitHub Pro miễn phí qua GitHub Student Developer Pack; khi đó script chạy được đầy đủ.
- **Chế độ `--solo`:** GitHub không cho tự duyệt PR của chính mình, nên khi chỉ có một người, script không đòi người duyệt cho PR thường. **Sensitive review** vẫn bắt buộc: PR của chính Founder qua kèm cảnh báo, còn PR của Dependabot hay người khác chạm vùng nhạy cảm cần Founder duyệt. Chạy lại không có `--solo` ngay khi Tech Lead vào để bật 1 người duyệt và code owner review.

## Notion sync hoạt động thế nào

- Mã `HV-xxx` lấy từ tiêu đề PR, tên nhánh hoặc nội dung PR (một PR có thể gắn nhiều mã).
- PR mở, mở lại, hết nháp → **Chờ review**; PR nháp → **Đang làm**; merge → **Xong**; đóng không merge → giữ nguyên.
- Không bao giờ kéo trạng thái lùi: việc đã **Xong** không bị đổi về **Chờ review**.
- Thiếu token hoặc PR từ fork → bỏ qua, không làm hỏng PR.
- Tên cột trên Notion mặc định: `Mã`, `Trạng thái`, `GitHub PR/Issue`. Đổi tên cột thì đặt biến `NOTION_ID_PROP`, `NOTION_STATUS_PROP`, `NOTION_URL_PROP` trong workflow.

## Tuỳ chỉnh khi repo có cấu trúc thật

- Sửa danh sách đường dẫn nhạy cảm trong `sensitive-review.yml` và `CODEOWNERS` cho khớp thư mục thật (ví dụ `apps/api/src/payments/`).
- CI tự nhận `package.json` hoặc `pyproject.toml`/`requirements.txt`. Thêm script `lint`, `typecheck`, `test`, `build` vào `package.json` là CI tự chạy.
