# Danh sách lỗi và trạng thái kiểm tra lại

**Minh chứng TC2.5 · Rà tài liệu tới 30/12/2026 · Baseline `3679163`**

Danh sách tổng hợp các phát hiện có nguồn trong repo và các lượt CI có thể đối chiếu. Mức độ là theo nguồn nếu đã được phân loại. Các mục dựa trên báo cáo QA với dữ liệu giả lập ghi rõ ở cột minh chứng. Danh sách này không đại diện cho toàn bộ backlog Jira hoặc tất cả lỗi còn tồn của sản phẩm.

## 1. Lỗi, trạng thái và minh chứng

Các thay đổi ứng với BUG-001 đến BUG-007 nằm trong [commit sửa sau exploratory QA](https://github.com/hoangphuc2k5/TLCN_01_DT/commit/3424efb) và [commit bổ sung kiểm thử bảng lương](https://github.com/hoangphuc2k5/TLCN_01_DT/commit/d396123).

| Mã | Ngày ghi nhận | Mức độ | Hiện tượng | Trạng thái và minh chứng |
| --- | --- | --- | --- | --- |
| BUG-001 | 25/10/2026 | Cao | Mở bản xem trước hồ sơ học sinh với tệp QA đã seed thì kho tệp báo không khả dụng. | **Đã sửa, có kiểm thử tự động.** Điều chỉnh xử lý khóa tệp local đã chuyển đổi. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca lưu trữ tệp](../../ExpressJS/src/tests/common/files/file-storage.integration.test.js). Cần kiểm tra thủ công trên preview có dữ liệu phù hợp. |
| BUG-002 | 25/10/2026 | Cao | Giao diện có nút sửa vai trò hệ thống. Buổi QA chỉ quan sát giao diện. | **Đã sửa, có kiểm thử tự động.** Ẩn thao tác sửa và từ chối sửa vai trò hệ thống ở API. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca phân quyền](../../ExpressJS/src/tests/admin/permissions.integration.test.js). |
| BUG-003 | 25/10/2026 | Trung bình | Ngày hết hạn gói dịch vụ không khớp kỳ của hóa đơn đã thanh toán. | **Đã sửa, có kiểm thử tự động.** Cập nhật trong một transaction, hóa đơn cũ không rút ngắn thời hạn mới. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca subscription](../../ExpressJS/src/tests/admin/subscription.integration.test.js). |
| BUG-004 | 25/10/2026 | Trung bình | Dashboard giám sát báo dung lượng 0 byte dù trường có tệp đã lưu. | **Đã sửa, có kiểm thử tự động.** Tính từ tệp đã lưu và đối chiếu lại bộ đếm dung lượng. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca bộ đếm dung lượng](../../ExpressJS/src/tests/common/files/file-storage.integration.test.js). |
| BUG-005 | 25/10/2026 | Trung bình | Nút tạo tài khoản xuất hiện ở hồ sơ đã tiếp nhận, cần làm rõ nếu gửi lặp. | **Đã xử lý, có kiểm thử tự động.** Ghi danh qua một endpoint, ẩn nút sau ghi danh và bảo đảm một tài khoản cho một hồ sơ. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca gửi lặp và đồng thời](../../ExpressJS/src/tests/admin/online-admission.integration.test.js). |
| BUG-006 | 25/10/2026 | Trung bình | Danh sách điểm danh mới mặc định có mặt cho toàn bộ học sinh. | **Đã sửa, có kiểm thử tự động.** Trạng thái để trống, trừ nghỉ đã duyệt. Chặn lưu nếu còn người chưa có trạng thái. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [Playwright điểm danh](../../ReactJS/e2e/layout-responsive.spec.js). |
| BUG-007 | 25/10/2026 | Trung bình | Kế toán thấy nút duyệt trên bảng lương do mình tạo. | **Đã sửa, có kiểm thử tự động.** Ẩn tự duyệt trên UI và từ chối ở API. [Ghi nhận và sửa](exploratory-manual-qa-2026-10-25.md#follow-up-fixes), [ca phân tách người lập và người duyệt](../../ExpressJS/src/tests/finance/fees-payroll.integration.test.js). |
| BUG-008 | 25/10/2026 | Trung bình | Bộ dữ liệu QA sinh thời khóa biểu có một giáo viên xuất hiện ở nhiều lớp cùng tiết. | **Cần kiểm tra lại với dữ liệu đại diện.** Nguồn chỉ quan sát dữ liệu giả lập, chưa kết luận lỗi thuật toán. [Ghi nhận QA](exploratory-manual-qa-2026-10-25.md#prioritised-findings). |
| BUG-009 | 29/12/2026 | CI chặn triển khai | Playwright không thấy biểu đồ điểm danh vì ngày chạy CI nằm ngoài cửa sổ 7 ngày của dữ liệu mẫu. | **Đã sửa, xác nhận trên Develop.** [CI đỏ sau PR #94](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52535358959), [PR #95](https://github.com/hoangphuc2k5/TLCN_01_DT/pull/95), [job E2E xanh sau merge](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875/job/163027509418). |

## 2. Cách ghi một lỗi mới

- Ghi mã, ngày, mức độ, môi trường/SHA và vai trò tái hiện.
- Ghi các bước, kết quả mong đợi và kết quả thực tế. Đính kèm ảnh hoặc log đã ẩn dữ liệu cá nhân, mật khẩu và token.
- Cập nhật theo vòng đời **Mới → Đã tái hiện → Đang sửa → Chờ kiểm tra lại → Đã đóng**. Nếu chỉ quan sát thấy bất thường hoặc chưa tái hiện được, ghi rõ điều kiện còn thiếu.
- Khi đóng, gắn commit hoặc PR và kết quả hồi quy. Nếu cùng lỗi tái diễn trên SHA mới, mở lại và giữ nguyên lịch sử.
