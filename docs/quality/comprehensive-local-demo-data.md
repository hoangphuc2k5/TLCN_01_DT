# Bộ dữ liệu demo local đầy đủ

Chạy `npm run demo:full` trong ExpressJS và ReactJS, ở hai terminal riêng.
Frontend mở tại http://127.0.0.1:5175, API tại http://127.0.0.1:8093.
Hai tiến trình chỉ lắng nghe trên loopback. Entry point frontend cố định proxy
về API local, không dùng API Vercel.

Backend tự chạy MongoDB replica set riêng ở cổng 27028, database `edumoet_demo`.
Database và tệp nằm trong `ExpressJS/.demo-data/comprehensive-v2`, đã loại khỏi Git.
Khởi động lại giữ những thay đổi người dùng đã test. Script không đọc
`MONGO_DB_URL`, không gọi seed production, không xóa dữ liệu đã có. Nếu seed bị
ngắt và thiếu manifest, script dừng để giữ lại thư mục đó.

Quy mô mặc định lúc tạo mới:

| Nhóm | Số lượng |
| --- | ---: |
| Cụm / trường / lớp | 2 / 4 / 27 |
| Học sinh đang hoạt động ban đầu | 810 |
| Tài khoản (bao gồm tài khoản kiểm thử bị khóa) | 1.306 |
| Sổ điểm | 9.720 |
| Hóa đơn học phí / phiếu thu | 2.460 / 3.489 |
| Đề thi / bài làm | 162 / 378 |
| Bài tập / bài nộp | 162 / 810 |
| Tệp thật | 120 |
| Collection / tổng bản ghi | 58 / 24.559 |

Mật khẩu demo ban đầu: `Demo@123456789!`.
Tài khoản chính: `hieutruong@cs1.demo.invalid`, `gvtoan@cs1.demo.invalid`,
`gvcn12a1@cs1.demo.invalid`, `ketoan@cs1.demo.invalid`,
`hs001@cs1.demo.invalid`, `ph001@cs1.demo.invalid`, `superadmin@demo.invalid`.
Danh sách đầy đủ, 30 nhóm kịch bản và snapshot EJSON từng collection nằm trong
`ExpressJS/.demo-data/comprehensive-v2/exports`.

CS1/CS2 cùng cụm 1, CS3/CS4 cùng cụm 2. CS4 chưa có học sinh/lớp để thử trạng
thái trống. Có tài khoản chỉ xem, chỉ tạo học liệu, chưa phân công, buộc đổi
mật khẩu, bật MFA và các trạng thái bị chặn đăng nhập. Secret MFA của tài khoản
giả lập nằm trong manifest. Không dùng các thông tin demo cho hệ thống thật.

Các trường hợp dữ liệu bao gồm đủ 5 dạng câu hỏi, mẫu THPT 22 câu/10 điểm,
bài tập nhận trễ, học phí quá hạn/thu một phần, đề chưa mở/hết hạn/đóng,
chuyển trường qua service thật, hồ sơ chờ duyệt, phân quyền nhiều trường,
lịch học không xung đột, học liệu riêng/chia sẻ và tệp thật tải được.

Email/SMS/Zalo/Push, Google/SSO và thanh toán VNPay thật cần cấu hình bên ngoài.
Demo chủ động không gửi thông điệp và không chạy worker tự động. VNPay chỉ có
cấu hình mẫu bị tắt, các giao dịch có sẵn là MOCK. Không có dữ liệu cá nhân thật.

Kiểm tra tự động khi tạo dữ liệu gồm tham chiếu, vai trò, lớp/trường, công thức
điểm, phiếu thu/số dư/chi tiết hóa đơn, câu hỏi, xung đột thời khóa biểu,
số lượng sách và nội dung tệp/dung lượng. Integration test dùng database riêng
và kiểm tra dữ liệu qua HTTP, phạm vi quyền, tải PDF, xuất học bạ và giữ thay đổi
sau khi khởi động lại.
