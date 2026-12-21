# EduMoet: Kết quả khắc phục và tái kiểm chứng

Bản bổ sung cho BaoCao-EduMoet-Final (1).docx, ngày 20/12/2026.

Lượt cập nhật tiếp theo đạt 100% độ phủ dòng nghiệp vụ và 449/449 backend test:
xem [kết quả mới](business-coverage-100.md). Các số liệu bên dưới được giữ theo
đúng phiên bản kiểm tra lịch sử của tài liệu này.

Các lỗi seed, nhập học và phiên đăng nhập đã được sửa trên nhánh local `refactor/report-remediation`. Phụ thuộc đã được cập nhật và build frontend có ngưỡng kiểm soát kích thước. Số liệu dưới đây áp dụng cho mã nguồn `db1acc2d8dd208cd444534d412dae4fab47dab84`, sau cài sạch bằng `npm ci`, trên Windows và Node.js 22.24.0. Đây là kết quả kiểm tra local với dữ liệu giả lập; nhánh chưa được push, tạo PR, merge hoặc triển khai.

## 1. Phiên bản và phạm vi đối chiếu

Nhánh bắt đầu từ `origin/Develop` tại `388194ac2c4be72e4862c06b6c78d557b23d5df8`. Cây mã của phiên bản này trùng cây mã `07448acf2a6b73bbdc6631cff3d244d37f6faada` mà báo cáo đã khảo sát. Các lượt kiểm thử cũ và bằng chứng CI/Vercel/GHCR của 07448acf được giữ theo đúng thời điểm; không chuyển thành bằng chứng phát hành cho nhánh sửa lỗi.

MongoDB kiểm thử được cố định ở 7.0.14, chạy replica set tạm. Không nạp seed vào cơ sở dữ liệu của ứng dụng đang sử dụng, không thực hiện giao dịch tiền thật và không gọi dịch vụ UAT của nhà cung cấp.

## 2. Vấn đề đã xử lý và bằng chứng

| Vấn đề | Thay đổi | Bằng chứng sau sửa |
| --- | --- | --- |
| Seed CLI không gọi được run | Bind phương thức vào instance để container sao chép được; giữ nguyên cấu trúc container. | Test chạy đúng CLI trên DB tạm, kiểm tra hai trường, vai trò, lớp học sinh và liên kết phụ huynh. |
| Nhập học nhận lớp không hợp lệ | Bắt buộc lớp thuộc trường, hoạt động, đúng khối và năm học hoạt động, còn sĩ số. | 7/7 integration test tuyển sinh, gồm dữ liệu sai, đồng thời và rollback; 2/2 E2E tuyển sinh. |
| Tạo tài khoản và liên kết hồ sơ rời nhau | Ghi trong một transaction, dùng khóa trường chung với chuyển lớp; gọi lặp không sinh thêm tài khoản. | Test hai hồ sơ tranh chỗ cuối, chuyển lớp tranh chỗ với nhập học, gọi đồng thời một hồ sơ và lỗi khi ghi liên kết. |
| Phụ thuộc có advisory | Cập nhật lockfile; nâng Mongoose 9 và MongoDB driver, giữ hành vi HTTP 503 khi thiếu transaction. | Audit backend/frontend: 0 phát hiện ở cả cây đầy đủ và production tại thời điểm kiểm tra. Regression toàn bộ ở mục 3. |
| Entry frontend vượt 100 kB | Tải layout theo nhu cầu, điều chỉnh chunk và thêm kiểm tra tự động sau build. | Entry 25,205 kB; entry cùng modulepreload 476,666 kB. Cả hai dưới ngưỡng tương ứng 100 và 600 kB. |
| Phản hồi phiên cũ và index chưa sẵn sàng | Chỉ xóa token của chính request lỗi; bỏ qua account request cũ. Chờ index quan trọng khi khởi động và mọi model trong fixture. | Ca phiên đạt 5/5 lần; nhóm bài tập/tác vụ nền đạt 25/25 ca qua năm fixture mới. Không suy ngược nguyên nhân mọi lỗi timeout lịch sử. |

Đã bỏ một tệp SSO/phone/realtime trùng hoàn toàn với bản cùng tên trong thư mục `common/shared`, sau khi chuẩn hóa đường dẫn import. Bản kiểm thử chuẩn vẫn được giữ. Tổng backend chuyển từ 324 thành 328: thêm một ca CLI và năm ca nhập học, bỏ hai ca đếm trùng. Số lượng ca không được dùng thay cho phạm vi hành vi đã kiểm tra.

## 3. Kết quả kiểm tra bản tích hợp

| Phép kiểm tra | Kết quả | Phạm vi và nguồn |
| --- | --- | --- |
| Backend npm test | 328/328 đạt | Toàn bộ bộ kiểm thử, không bỏ qua; final-backend-test.log. |
| Coverage hiện hành | 92,25% dòng, 82,02% nhánh, 87,73% hàm | Toàn bộ tệp runner nạp, gồm mã test; đạt ngưỡng 83/78/80. |
| Coverage mã nghiệp vụ | 88,31% dòng, 76,12% nhánh, 85,07% hàm | services, repository, utils, middleware được nạp; loại mã test; đạt ngưỡng dòng 70%. |
| Frontend unit | 22/22 đạt | npm test, final-frontend-test.log. |
| Lint | Hai ứng dụng đạt | npm run lint, không có warning được chấp nhận. |
| Build production | 9,38 giây | npm run build và postbuild kiểm tra budget đều đạt. |
| Playwright production | 74/74 đạt | Chromium, fixture MongoDB riêng, Vite preview của bản đã build; không tự retry. |
| Audit phụ thuộc | 0 backend, 0 frontend | Đo riêng cây đầy đủ và omit=dev; lưu bốn tệp JSON. |

Độ phủ nghiệp vụ sử dụng tổng số dòng được Node tính trên tập tệp đã lọc, không lấy trung bình tỷ lệ từng service. Phép đo này không bao gồm controller, DTO, model, cấu hình hoặc tệp không được runner nạp. Log có danh sách và tỷ lệ từng tệp để kiểm tra lại mẫu số. Chi tiết định nghĩa nằm tại `docs/quality/business-coverage.md`.

Entry được xác định từ thuộc tính src của module script trong `dist/index.html`; 1 kB = 1.000 byte và số liệu cam kết dùng kích thước chưa nén. Entry giảm từ 227.367 xuống 25.205 byte. Tổng entry và HTML modulepreload giảm từ 1.394.234 xuống 476.666 byte. Đây không phải tổng dung lượng mọi chunk tải động, CSS, ảnh, font hay điểm hiệu năng trình duyệt.

## 4. Đối chiếu NFR và KPI

| Cam kết NFR | Kết luận hiện tại | Điều kiện còn cần |
| --- | --- | --- |
| API đáp ứng ngưỡng 200 ms cho phạm vi đọc/ghi cam kết | Chưa đủ bằng chứng kết luận toàn phạm vi. | Phép đo cũ chỉ có năm endpoint đọc local; cần thêm ghi và tải đại diện. |
| JavaScript chính không quá 100 kB | Đạt local, 25,205 kB chưa nén. | CI và bản triển khai cần dùng đúng mã/lockfile đã kiểm tra. |
| Build không quá 30 giây | Đạt local, 9,38 giây. | Ghi riêng thời gian CI khi có lượt chạy mới. |
| Coverage mô-đun nghiệp vụ ít nhất 70% dòng | Đạt 88,31% theo tập tệp mục 3. | Giữ nguyên định nghĩa mẫu số khi so sánh các lần sau. |
| Pipeline ít nhất 90% lượt xanh | Chưa thể kết luận đạt sau sửa local. | Bằng chứng lịch sử 5/10 vẫn giữ nguyên; cần cửa sổ đo CI đã thống nhất và lượt chạy mới. |

KPI 1 và 2 về tỷ lệ hoàn thành tác vụ của giáo viên/học sinh cần phiên UAT được ghi nhận. KPI 3 cần nhóm ít nhất 10 phụ huynh theo cam kết. KPI 5 cần bảng trả lời SUS sau sử dụng. Kết quả test tự động và 18 phản hồi khảo sát nhu cầu không thay thế các dữ liệu này. KPI 4 có bằng chứng integration bổ sung cho liên thông tuyển sinh và tính nhất quán giao dịch; kết luận nghiệm thu chỉ áp dụng cho tập kịch bản, dữ liệu được kiểm tra, không mặc nhiên bao phủ môi trường vận hành.

## 5. Cách cập nhật báo cáo chính

- Bảng 5.2: thêm lượt build mới và số entry trong mục 3; giữ lượt đo cũ theo thời điểm.
- Bảng công nghệ và phụ thuộc: ghi Mongoose 9 cùng lockfile của nhánh sửa; phiên bản 8 của snapshot khảo sát được giữ theo đúng commit cũ.
- Bảng 5.4 và ca SEED-01 ở Bảng 6.5: ghi lỗi đã được sửa trên nhánh local, dẫn test CLI; không ghi còn lỗi hiện hành của nhánh sửa.
- Bảng 6.3: thêm dòng tái kiểm chứng tại mã db1acc2, không thay số 71/72 của lượt lịch sử bằng kết quả mới.
- Bảng coverage và NFR: bổ sung phép đo nghiệp vụ có mẫu số rõ ràng; cập nhật trạng thái bundle/build, giữ giới hạn latency và CI.
- Mục tuyển sinh và ma trận truy vết: bổ sung kiểm tra lớp tiếp nhận, sĩ số, idempotency và rollback.
- Chương kết quả/KPI: giữ các mục UAT/SUS ở trạng thái chưa có dữ liệu nghiệm thu; không tự điền nhận xét hoặc chữ ký.

## 6. Phần việc còn mở

Người dùng cần review diff và chủ động yêu cầu push nếu muốn chạy CI trên nền tảng; quyền tạo PR và merge tiếp tục theo quy trình thủ công của dự án. Nhánh local chưa đại diện cho bản production. Nâng Mongoose qua phiên bản lớn cần kiểm tra dữ liệu và cấu hình staging trước triển khai, dù regression local đã đạt.

Chưa kiểm thử Docker end-to-end vì daemon không chạy trong lượt rà soát. Cần xác minh topology replica set trong container, lưu bền file và tiến trình worker trước vận hành. Realtime nhiều instance, Google/OTP/email/VNPay thật, đo tải đọc/ghi và UAT/SUS vẫn cần môi trường cùng dữ liệu phù hợp.

Log kiểm chứng nằm tại `C:/Users/Admin/.codex/worktrees/report-remediation/evidence`. Tài liệu kỹ thuật bổ trợ trong repository gồm `docs/quality/dependency-remediation.md`, `frontend-build-budget.md` và `business-coverage.md`. Bản bổ sung này được dùng kèm báo cáo chính; các ảnh, số liệu khảo sát và lịch sử phát hành trước đó giữ nguyên nguồn và thời điểm.

Tóm tắt máy đọc và dấu thời gian audit: `docs/quality/report-remediation-validation.json`.
