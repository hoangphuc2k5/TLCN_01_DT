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
| Backend `npm test` sau sửa DI | 330/330 đạt, exit 0 |
| Frontend `npm test` | 22/22 đạt, exit 0 |
| Lint backend/frontend | Đạt, 0 warning |
| Frontend production build | Đạt; vendor Ant Design form fields khoảng 636,54 kB |
| Toàn bộ Playwright E2E trước sửa DI | 72/72 đạt, exit 0 (5,1 phút); sau sửa DI kiểm tra UI/API Docker ở mục dưới |
| YAML Compose | Parse thành công; kiểm tra alias upstream, DNS replica set, primary readiness, env và volume chung, cấu hình worker |

Test mới bao phủ bảo toàn điểm, quy đổi 15/20 thành 7,5/10, điểm 0, chọn học kỳ, đồng bộ lặp/đồng thời, nhiều bài tập trên một sổ điểm, phân quyền và bảng điểm chuyển lớp. E2E bài tập được mở rộng để chọn học kỳ 2, đồng bộ nhiều lần qua UI, tải lại trang và xác nhận giữ ID của cột điểm.

Log local: `tmp/grade-sync-backend.log`, `tmp/grade-sync-build.log`, `tmp/grade-sync-e2e.log`; lượt sau sửa DI: `tmp/docker-di-backend.log`, `tmp/docker-di-frontend.log`, `tmp/docker-di-build.log`. Các log này bị Git ignore. Backend vẫn có log `ECONNRESET` khi teardown MongoDB tạm ở một số suite, nhưng runner kết thúc 0 fail.

## Bổ sung kiểm chứng Docker thực tế

Sau khi cài Docker Desktop/WSL và restart Windows, đã chạy project `edumoet-verify` bằng Docker Desktop 4.102.0, Engine 29.10.1, Compose v5.8.1, WSL 3.0.5. API/worker dùng Node.js v22.24.0 trong image Linux. Override chỉ bỏ cổng MongoDB trên host để tránh database đang dùng cổng 27017; env file sinh riêng, không dùng credentials hoặc database ứng dụng trên host.

| Kiểm tra runtime | Kết quả |
| --- | --- |
| Build image API/frontend và `compose config --quiet` | Đạt |
| MongoDB replica set | Primary, thành viên `mongo:27017`, healthcheck đạt |
| API, frontend và worker | Cả bốn dịch vụ chạy; worker log `Job worker ready` |
| Seed demo trên DB Docker được xác nhận trống | Đạt sau sửa lỗi DI bên dưới |
| HTTP qua Nginx | `/login` HTTP 200, `/v1/api/health` thành công, đăng nhập giáo viên thành công |
| Trình duyệt | Đăng nhập hiệu trưởng và hiển thị dashboard đúng trường |
| Upload/download | Tệp 52 bytes tải lại đúng nội dung/SHA-256 |
| Kho file chung | Worker đọc đúng bytes của file API tải lên |
| Tạo lại container | Tạo lại API/worker/frontend, đăng nhập và tải lại file vẫn đúng SHA-256 |
| Worker thực thi | Mô phỏng file DELETING sau gián đoạn; job FILE_DELETE đạt SUCCEEDED/FILE_REMOVED, xóa bytes/metadata và hoàn quota |

Lượt seed đầu phát hiện `container.services.seed.run is not a function`: composition root chỉ sao chép thuộc tính own, bỏ mất phương thức prototype của SeedService. Đã giữ prototype của instance trên placeholder cache để bảo toàn phương thức và identity khi có dependency vòng. Thêm kiểm thử hồi quy cho service seed được lấy từ container; build lại image và seed thực tế thành công. Lỗi xảy ra trước thao tác seed ghi dữ liệu.

Log runtime local nằm tại `%TEMP%\edumoet-docker-setup\compose-build.log`, `compose-rebuild.log`, `seed.log`; secret không được đưa vào báo cáo. Chi tiết start/stop và override ở [runbook Compose](../deployment/local-compose.md).

## Giới hạn

Runtime Docker đã được kiểm tra trên môi trường demo local. Chưa xác nhận CI, tải lớn hoặc tích hợp nhà cung cấp thật. Volume cũ cần được kiểm tra địa chỉ replica set theo runbook; lượt này dùng volume Docker mới và không sửa database MongoDB đang chạy trên host.

Điểm đã được đưa vào sổ bằng luồng cũ không có nguồn bài nộp nên cần đối chiếu thủ công trước khi đồng bộ lại. Không tự gán nguồn dựa vào tên bài/ghi chú có thể trùng.
