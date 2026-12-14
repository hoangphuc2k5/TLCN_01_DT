# Sửa đồng bộ điểm bài tập và cấu hình Compose — 14/12/2026

Nhánh `fix/homework-grade-sync-and-compose`, tạo từ `origin/Develop` tại `388194a`. Không chạy seed, sửa database ứng dụng hoặc thay đổi `.env` thực tế.

## Thay đổi

- Đồng bộ điểm qua API chuyên biệt; chọn học kỳ, lấy điểm đã chấm ở server, quy đổi thang 10, thêm/cập nhật cột theo `sourceSubmissionId` và giữ các điểm khác.
- Transaction dùng khóa học sinh để đồng bộ đồng thời không trùng và phối hợp với chuyển lớp/ghi điểm. Chặn học kỳ khác, bài chưa chấm, dữ liệu ngoài phạm vi và bảng điểm đã bàn giao lớp khác.
- Nhập điểm thủ công giữ cột đã đồng bộ; không tự gán nguồn bài nộp qua API thêm điểm.
- Compose dùng alias `api` cho upstream Nginx, địa chỉ replica set `mongo:27017`, healthcheck chờ primary, worker độc lập và volume kho file chung với API.
- Tài liệu: [nghiệp vụ đồng bộ điểm](../features/homework-grade-sync.md), [Compose local và xử lý volume cũ](../deployment/local-compose.md).

## Kiểm chứng

Windows, Node.js `v24.15.0`, npm `11.12.1`. Backend khai báo Node 22.x; chưa xác nhận CI Node 22 trong lượt này.

| Kiểm tra | Kết quả |
| --- | --- |
| Backend `npm test` | 329/329 đạt, exit 0 |
| Frontend `npm test` | 22/22 đạt, exit 0 |
| Lint backend/frontend | Đạt, 0 warning |
| Frontend production build | Đạt; vendor Ant Design form fields khoảng 636,54 kB |
| Toàn bộ Playwright E2E | 72/72 đạt, exit 0 (5,1 phút) |
| YAML Compose | Parse thành công; kiểm tra alias upstream, DNS replica set, primary readiness, env và volume chung, cấu hình worker |

Test mới bao phủ bảo toàn điểm, quy đổi 15/20 thành 7,5/10, điểm 0, chọn học kỳ, đồng bộ lặp/đồng thời, nhiều bài tập trên một sổ điểm, phân quyền và bảng điểm chuyển lớp. E2E bài tập được mở rộng để chọn học kỳ 2, đồng bộ nhiều lần qua UI, tải lại trang và xác nhận giữ ID của cột điểm.

Log local: `tmp/grade-sync-backend.log`, `tmp/grade-sync-build.log`, `tmp/grade-sync-e2e.log`; các log này bị Git ignore. Backend vẫn có log `ECONNRESET` khi teardown MongoDB tạm ở một số suite, nhưng runner kết thúc 0 fail.

## Giới hạn

Không có Docker CLI/daemon trên máy này: chưa chạy build image, `docker compose up` hoặc thử API/worker/kho file qua container. Việc parse YAML và test local không xác nhận deployment Docker hoạt động. Replica set trong volume cũ cần được kiểm tra và cập nhật địa chỉ theo runbook; không tự xóa dữ liệu hoặc reconfigure môi trường đang chạy.

Điểm đã được đưa vào sổ bằng luồng cũ không có nguồn bài nộp nên cần đối chiếu thủ công trước khi đồng bộ lại. Không tự gán nguồn dựa vào tên bài/ghi chú có thể trùng.
