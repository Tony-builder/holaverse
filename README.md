# HolaVerse

Thế giới isometric của Hòa Lạc, nơi mỗi sinh viên có một agent (Buddy) lo việc vặt hằng ngày: gọi món, tìm phòng trọ, kết nối bạn bè. Campus đầu tiên: ĐH FPT.

> Repo đang ở giai đoạn dựng nền: quy trình, CI và tự động hoá đã sẵn; code sản phẩm vào theo từng công việc `HV-xxx`.

## Làm việc ở đâu

| Việc | Nơi |
|---|---|
| Giao việc, sprint, OKR, quyết định | [Notion · HolaVerse HQ](https://app.notion.com/p/423acf902d968134ba4ae2c9b46b8c22) |
| Code, review, CI | Repo này |
| Lỗi và đề xuất kỹ thuật | [Issues](../../issues/new/choose) (dùng mẫu có sẵn) |

## Bắt đầu

1. Đọc [CONTRIBUTING.md](CONTRIBUTING.md): nhánh, commit, review, Definition of Done, phát hành.
2. Nhận một công việc `HV-xxx` trên Notion, chuyển sang **Đang làm**.
3. Tạo nhánh `feat/HV-123-mo-ta-ngan`, mở PR tiêu đề `[HV-123] Mô tả`. Notion tự chuyển công việc sang **Chờ review**, merge xong chuyển sang **Xong**.

## Tự động hoá trong repo

| Workflow | Tác dụng |
|---|---|
| **CI** | Chặn file bí mật; tự nhận Node hoặc Python, chạy lint, typecheck, test, build |
| **PR lint** | Bắt buộc tên nhánh và tiêu đề PR có mã `HV-xxx` |
| **Sensitive review** | PR chạm thanh toán, dữ liệu cá nhân, tool của agent, hạ tầng, workflow cần tối đa 2 người duyệt (tự hạ khi đội còn nhỏ) |
| **Notion sync** | Ghi link PR vào công việc trên Notion và chuyển trạng thái |
| **Dependabot** | Cập nhật thư viện mỗi thứ Ba |

Cấu hình repo (nhãn, cách merge, bảo vệ nhánh) và cách kết nối Notion: [docs/huong-dan-github.md](docs/huong-dan-github.md).

## Bảo mật

Không mở issue công khai cho lỗ hổng. Xem [SECURITY.md](SECURITY.md).
