# Kế hoạch và bộ ca kiểm thử EduMoet

**Minh chứng TC2.5 · Chốt ngày 30/12/2026 · Mã nguồn được kiểm chứng `3679163` trên `Develop`**

## 1. Mục tiêu và phạm vi

Xác nhận các luồng học vụ và vận hành chính của EduMoet chạy đúng cho từng vai trò, giữ dữ liệu trong phạm vi được cấp quyền và xử lý được lỗi nhập liệu, thao tác lặp và xung đột cập nhật.

- **Ưu tiên kiểm tra** đăng nhập và phân quyền, tuyển sinh, điểm danh và thời khóa biểu, nhập điểm, bài tập và thi, học phí và học liệu.
- **Kiểm tra trên bản dựng** giao diện React production, API Express, MongoDB replica set tạm và Chromium. Dùng tài khoản, trường và dữ liệu giả lập của fixture. Không chạy seed hoặc ca ghi dữ liệu trên production.
- **Kiểm tra ngoài fixture** UAT với người dùng thật, tải đa người dùng, Google, email và VNPay có cấu hình thật cần lượt kiểm tra riêng. Kết quả tự động trong hồ sơ này chỉ áp dụng cho môi trường đã ghi.

## 2. Cách tổ chức kiểm thử

| Tầng | Cách chạy và minh chứng |
| --- | --- |
| Unit | `npm test` trong `ExpressJS` và `ReactJS`. Kiểm tra tiện ích, quy tắc điểm, quyền giao diện, xử lý tệp và các trạng thái nghiệp vụ. |
| Integration và API | Suite backend dùng replica set tạm. Kiểm tra yêu cầu và phản hồi HTTP, dữ liệu lưu, phân quyền và tính toàn vẹn khi cập nhật hoặc có lỗi. |
| E2E/UI | Trong `ReactJS`, chạy `npm run build`, đặt `E2E_USE_PREVIEW=true` rồi chạy `npm run test:e2e`. [Workflow CI](../../.github/workflows/ci.yml) hướng dẫn cài Chromium, chạy fixture và lưu báo cáo Playwright. |
| Phi chức năng trong repo | Kiểm tra accessibility bằng axe, ngưỡng kích thước bản dựng, số lượt truy vấn khi chuyển trường hàng loạt và build/smoke hai image Docker. Các kiểm tra đó chưa đo khả năng chịu tải thực tế. |
| Kiểm thử bằng tay | Với bản preview được cấp quyền, đi qua các luồng ưu tiên, ghi commit, URL, vai trò, thiết bị, kết quả và liên kết lỗi. Dùng [báo cáo QA trước đây](exploratory-manual-qa-2026-10-25.md) để chọn ca hồi quy. |

## 3. Bộ ca đại diện và truy vết

Mã `KT-*` dùng trong hồ sơ này. Mỗi dòng ghi điều kiện nghiệp vụ có thể kiểm tra và trỏ tới mã test hiện có. Khi SRS được chốt, bổ sung mã yêu cầu chính thức vào các dòng tương ứng.

| Mã | Loại | Thao tác trên dữ liệu kiểm thử | Kết quả mong đợi | Mã kiểm thử |
| --- | --- | --- | --- | --- |
| KT-AUTH-01 | API, âm | Đăng nhập bằng tài khoản đã bật MFA và nhập OTP sai hoặc hết hạn. | Không cấp access token trước khi xác thực hợp lệ. | [Auth security](../../ExpressJS/src/tests/common/identity/auth-security.integration.test.js) |
| KT-AUTH-02 | UI, âm | Mở trực tiếp route quản trị bằng vai trò chỉ đọc. | Route bị chặn và thao tác ghi không xuất hiện trong phạm vi vai trò. | [Core workflows](../../ReactJS/e2e/core-workflows.spec.js) |
| KT-TS-01 | API/UI | Nộp hồ sơ tuyển sinh, xem trạng thái, duyệt và ghi danh. Gửi lại yêu cầu ghi danh. | Có mã tra cứu, ghi danh đúng lớp và chỉ tạo một tài khoản cho hồ sơ. | [API tuyển sinh](../../ExpressJS/src/tests/admin/online-admission.integration.test.js), [UI tuyển sinh](../../ReactJS/e2e/online-admissions.spec.js) |
| KT-TS-02 | API, biên | Ghi danh vào lớp đã đầy hoặc gửi đồng thời hai hồ sơ cho chỗ trống cuối. | Lớp không vượt sĩ số và yêu cầu bị từ chối không để lại tài khoản. | [API tuyển sinh](../../ExpressJS/src/tests/admin/online-admission.integration.test.js) |
| KT-DD-01 | E2E | Giáo viên điểm danh tiết đã duyệt rồi phụ huynh xem kết quả. | Lưu theo lớp, môn, ngày và tiết. Phụ huynh chỉ thấy dữ liệu của học sinh được liên kết. | [Điểm danh và phụ huynh](../../ReactJS/e2e/attendance-parent-flow.spec.js) |
| KT-DD-02 | API, âm | Điểm danh sai tiết, môn, lớp hoặc lịch chưa duyệt. | Từ chối và giữ nguyên dữ liệu điểm danh hiện có. | [Phạm vi điểm danh](../../ExpressJS/src/tests/teacher/attendance-scope.integration.test.js) |
| KT-DD-03 | UI, biên | Mở danh sách mới, để một học sinh chưa có trạng thái. | Chưa thể lưu cho tới khi mỗi học sinh có trạng thái. | [Layout và điểm danh](../../ReactJS/e2e/layout-responsive.spec.js) |
| KT-TKB-01 | E2E, âm | Tạo đề xuất dạy bù từ tiết nghỉ và giả lập truy vấn tiết trống lỗi. | Khi không xác nhận được khả dụng, hệ thống chặn gửi. Thử lại thành công thì hiển thị lựa chọn hợp lệ. | [Nghỉ dạy và dạy bù](../../ReactJS/e2e/partial-leave-makeup.spec.js) |
| KT-DIEM-01 | API, biên | Lưu ba cột điểm miệng và thử thêm cột thứ tư. | Ba điểm được tính độc lập. Yêu cầu thứ tư bị từ chối, dữ liệu đã lưu giữ nguyên. | [Bảng điểm backend](../../ExpressJS/src/tests/common/academics/grade-grid.integration.test.js) |
| KT-DIEM-02 | UI, âm/biên | Dán vùng Excel có điểm 0 và ô trống, rồi thử dán điểm ngoài khoảng. | Giữ 0 và ô trống khác nhau. Vùng dữ liệu không hợp lệ bị từ chối. | [Nhập điểm dạng lưới](../../ReactJS/e2e/grade-entry-grid.spec.js) |
| KT-BT-01 | E2E | Mở bài tập trong môn học, nộp tệp và quay về từ trang chi tiết. | Luồng nộp lưu kết quả theo môn. Khi quay lại, giao diện đưa mục vừa mở vào tầm nhìn và trả focus cho mục đó. | [Luồng môn học](../../ReactJS/e2e/course-learning.spec.js) |
| KT-BT-02 | UI, âm | Mở bài tập trước giờ phát hành hoặc sau hạn khi không cho nộp muộn. | Hiển thị lý do và vô hiệu hóa nút nộp. | [Luồng môn học](../../ReactJS/e2e/course-learning.spec.js) |
| KT-THI-01 | E2E, biên | Tạo và làm đề có các dạng câu hỏi khác nhau, gồm câu bỏ trống. | Chấm theo dạng câu hỏi. Câu bỏ trống nhận 0, bài tự luận trống không chờ chấm. | [Các dạng câu hỏi thi](../../ReactJS/e2e/exam-question-types.spec.js) |
| KT-HP-01 | API, biên | Lọc và phân trang hơn 200 hóa đơn, gồm hóa đơn trả một phần đã quá hạn. | Tổng số trang và số hóa đơn quá hạn khớp dashboard trong phạm vi tài khoản. | [Học phí và bảng lương](../../ExpressJS/src/tests/finance/fees-payroll.integration.test.js) |
| KT-HP-02 | UI | Mở danh sách quá hạn từ dashboard kế toán rồi sang trang 2. | Giữ bộ lọc quá hạn, tải trang 2 từ API và cập nhật danh sách. | [Tích hợp dashboard](../../ReactJS/e2e/dashboard-integration.spec.js) |
| KT-FILE-01 | API, âm | Tải tệp riêng bằng tài khoản có quyền và thử bằng tài khoản ngoài phạm vi. | Tệp hợp lệ trả đúng nội dung. Tài khoản ngoài phạm vi bị từ chối. | [Lưu trữ tệp](../../ExpressJS/src/tests/common/files/file-storage.integration.test.js) |
| KT-UI-01 | UI hồi quy | Với ngày trình duyệt cố định sao cho dữ liệu mẫu nằm trong cửa sổ 7 ngày, mở dashboard ở 360, 768 và 1280 px. | Biểu đồ hiện, vạch trục đúng thứ tự, trang không tràn ngang và danh sách số liệu mở được. | [Hồi quy giao diện](../../ReactJS/e2e/ui-remediation.spec.js) |
| KT-NFR-01 | Phi chức năng | Chạy axe trên các màn hình đại diện. | Các màn hình trong ca kiểm thử đạt tập quy tắc axe đã cấu hình. | [Playwright accessibility](../../ReactJS/e2e/accessibility.spec.js) |
| KT-NFR-02 | Phi chức năng, biên | Chạy chuyển trường theo lô ở kích thước tối đa của ca thử. | Số lần gọi DB nằm trong giới hạn ca kiểm thử cho các bước xem trước, tạo và tiếp nhận. | [Hiệu năng chuyển trường](../../ExpressJS/src/tests/admin/school-transfer-batch-performance.integration.test.js) |
| KT-NFR-03 | Phi chức năng | Dựng bản production và chạy kiểm tra ngân sách JavaScript. | Entry ≤ 100.000 byte, entry cộng modulepreload ≤ 600.000 byte. | [Ngân sách build](frontend-build-budget.md), [Script kiểm tra](../../ReactJS/scripts/check-build-budget.mjs) |

## 4. Điều kiện bắt đầu, kết thúc và lưu minh chứng

1. Trước khi chạy, ghi SHA, môi trường, phiên bản Node, phiên bản công cụ và phạm vi dữ liệu. Dựng bằng lockfile, dùng MongoDB fixture và không lấy dữ liệu trường thật đưa vào test.
2. Khi chốt bản nộp, các job lint/test/build/E2E được yêu cầu phải xanh trên SHA của bản nộp. CI kiểm tra coverage tổng thể ở ngưỡng 83% dòng, 78% nhánh, 80% hàm và kiểm tra riêng 100% dòng trong phạm vi mã nghiệp vụ được cấu hình.
3. Rà [danh sách lỗi](defect-register.md) và tái kiểm tra các lỗi còn mở có ảnh hưởng tới luồng chính. Khi có lỗi, ghi bước tái hiện, kết quả mong đợi và thực tế, mức độ, commit/PR sửa và lượt kiểm tra lại.
4. Lưu link Actions, log coverage, báo cáo Playwright và kết quả smoke check. Workflow lưu `playwright-report` 7 ngày, nên cần lưu bản minh chứng cần nộp trước khi artifact hết hạn.

## 5. Mốc đã có bằng chứng

- [CI sau merge PR #95](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875) xanh trên `3679163`, gồm backend và ngưỡng coverage, frontend/build, [Playwright E2E](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875/job/163027509418) và hai image Docker.
- Kiểm tra local trên Node.js 22.24.0 với cùng baseline đạt 623/623 test backend, 49/49 test frontend và build production. Ngân sách JavaScript đạt với 29.240 byte entry và 497.063 byte cho entry cộng modulepreload.
- Có 78 tệp backend `*.test.js`, 12 tệp unit frontend và 39 tệp Playwright `*.spec.js` được Git theo dõi ở baseline. Đây là số tệp, không dùng làm mẫu số cho tỷ lệ tự động hóa của toàn dự án.
- [Báo cáo coverage 100%](business-coverage-100.md) ghi tỷ lệ và mẫu số ở mốc lịch sử 20/12/2026. Lần CI ngày 30/12 xác nhận qua ngưỡng hiện hành, không gán các tỷ lệ nhánh/hàm của mốc cũ cho `3679163`.
- Các lượt triển khai và smoke check có ở [sổ minh chứng CI/CD](../deployment/ci-cd-evidence.md). Kết quả khảo sát SUS và tự báo hoàn thành được tổng hợp trong [báo cáo người dùng](user-evaluation-2026-12.md); tỷ lệ tự động hóa trên danh mục gồm cả ca thủ công chưa có mẫu số để tính.
