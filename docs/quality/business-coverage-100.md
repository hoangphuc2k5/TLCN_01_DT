# EduMoet: Cập nhật độ phủ kiểm thử nghiệp vụ

Bổ sung kết quả kiểm chứng local ngày 20/12/2026 cho báo cáo EduMoet.

Độ phủ dòng mã nghiệp vụ đạt **100%**, tăng từ 88,31% của lượt kiểm tra trước. Kết quả áp dụng cho mã nguồn `c948565ceabe091d6c73b4a6fef2fef8ec2d50b9` trên nhánh `test/business-coverage-100`, Windows và Node.js 22.24.0. Các kiểm tra dùng MongoDB 7.0.14 dạng replica set tạm và dữ liệu giả lập.

## 1. Kết quả sau bổ sung

| Phép kiểm tra | Kết quả | Bằng chứng local |
| --- | --- | --- |
| Backend toàn bộ test | 449/449 đạt, không bỏ qua | final-business-coverage.log |
| Độ phủ nghiệp vụ | 100% dòng; 87,61% nhánh; 99,41% hàm | final-business-coverage.log |
| Độ phủ toàn bộ tệp đã nạp | 99,09% dòng; 90,58% nhánh; 95,86% hàm | final-global-coverage.log |
| Frontend unit | 22/22 đạt | frontend-test.log |
| Lint hai ứng dụng | Đạt, không chấp nhận warning | final-backend-lint.log; frontend-lint.log |
| Build production | 9,69 giây; kiểm tra kích thước đạt | final-isolated-build.log |
| Playwright production | 74/74 đạt, không retry | final-production-e2e.log |

Phạm vi nghiệp vụ giữ nguyên bốn thư mục: services, repository, utils và middleware dưới ExpressJS/src. Danh sách đo có 159 tệp JavaScript, trùng toàn bộ tệp JavaScript hiện có trong bốn thư mục này; không có dòng chưa chạy. Không thêm ngoại lệ coverage hoặc đưa mã test vào mẫu số nghiệp vụ. Controller, DTO, model, cấu hình và frontend nằm ngoài phép đo này.

Tỷ lệ dùng dòng “all files” do Node tính, không lấy trung bình tỷ lệ các tệp. Phép đo toàn cục bao gồm cả mã test. Ngưỡng dòng trong lệnh test:coverage:business đã nâng lên 100%; CI hiện có gọi lệnh này. Ngưỡng toàn cục 83% dòng, 78% nhánh, 80% hàm được giữ nguyên.

Lệnh npm test riêng đạt 448/448 trước khi thêm một ca UTF-8. Ca mới đã chạy trực tiếp và được kiểm tra lại trong hai lượt coverage toàn bộ; mỗi lượt chạy toàn bộ 449 ca bằng cùng Node test runner, concurrency bằng 1.

## 2. Thay đổi được xác nhận

- Upload hồ sơ thất bại từng để lại bản ghi hồ sơ tham chiếu file đã xóa. Đã bổ sung xóa bản ghi theo file và trường trong cùng transaction; test xác nhận hồ sơ, metadata và dung lượng được dọn ngay, không cần chạy tác vụ khôi phục.
- Tạo mã tuyển sinh đã thử lại tối đa ba lần khi trùng mã. Khi hết số lần thử, hệ thống trả lỗi nghiệp vụ đã định nghĩa; lỗi lưu trữ khác được giữ nguyên.
- Hàm xác định trạng thái hóa đơn online được tách thành tiện ích để kiểm tra trực tiếp các trạng thái chưa trả, quá hạn, trả một phần và trả đủ. Tiện ích vẫn nằm trong phạm vi coverage và giữ hành vi trước đó.
- Bộ kiểm thử được mở rộng cho phân quyền theo trường và chủ sở hữu, lỗi lưu trữ, retry, tác vụ nền, upload, nhập/xuất dữ liệu, học phí, bài thi, thời khóa biểu và các nghiệp vụ quản lý. Các ca tích hợp kiểm tra dữ liệu lưu thực tế; các ca lỗi dùng phụ thuộc thay thế có kiểm soát.
- Ca TXT dùng byte UTF-8 lỗi xác định và ký tự NUL để kiểm tra từ chối nội dung không hợp lệ, đồng thời kiểm tra tên file tiếng Việt. Ca này bổ sung kiểm tra trực tiếp cho nhánh từng không được chạy trong một lượt đo 99,98% dù toàn bộ 448 test đều đạt.

## 3. Cập nhật vào báo cáo chính

Thêm một lượt tái kiểm chứng trong bảng kết quả và bảng coverage, dẫn đúng mã nguồn ở đầu tài liệu. Ghi rõ 100% là độ phủ dòng của 159 tệp trong bốn thư mục đã nêu. Giữ số liệu 71/72, 328/328 và 88,31% tại các mốc lịch sử tương ứng; không chuyển bằng chứng local thành kết quả CI hoặc production.

NFR coverage tối thiểu 70% đã đạt theo phạm vi này; ngưỡng kiểm soát hiện tại cao hơn mức cam kết. Entry JavaScript là 25.205 byte; entry cùng modulepreload là 476.666 byte, đạt các ngưỡng 100.000 và 600.000 byte. Lượt build chạy đồng thời với các kiểm tra khác mất 31,54 giây; lượt build riêng sau kiểm tra mất 9,69 giây. Hai lượt đo được giữ riêng để thể hiện điều kiện đo. Với cam kết build không quá 30 giây, lượt build riêng này đạt ngưỡng local.

## 4. Giới hạn kết luận và truy vết

100% dòng không đồng nghĩa 100% nhánh, 100% hàm hoặc mọi hành vi đều đã được kiểm chứng. Các tỷ lệ nhánh và hàm được ghi riêng trong mục 1. Bộ kiểm tra không thay thế UAT/SUS, đo tải đọc/ghi đại diện, dịch vụ Google/OTP/email/VNPay thật hoặc xác minh Docker khi vận hành.

Nhánh chỉ lưu local, chưa push, tạo PR, merge hoặc triển khai. Kết quả GitHub Actions lịch sử giữ nguyên; cần lượt CI mới trước khi kết luận cho môi trường đó. Chỉ người dùng thực hiện review và merge theo quy trình dự án.

Các log ở thư mục coverage-100-evidence cạnh worktree report-remediation. Tệp `docs/quality/business-coverage-100-validation.json` lưu mã nguồn, mẫu số tệp, checksum mã nghiệp vụ và log. Định nghĩa cùng lệnh chạy lại được ghi tại `docs/quality/business-coverage.md`.
