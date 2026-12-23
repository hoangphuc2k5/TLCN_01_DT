# Giới hạn năm học và thu hồi phiên realtime

Ngày kiểm chứng: 22/12/2026. Nhánh `fix/academic-year-realtime-scope` tạo từ `origin/Develop` tại `e43e48f`, mang theo các thay đổi local đã thực hiện trước đó.

## Điểm danh và thời khóa biểu

- GV bộ môn đọc lịch sử, xuất Excel và thống kê điểm danh theo đúng cặp lớp/môn, trong khoảng ngày của năm học được phân công. Mỗi phân công có khoảng ngày riêng; không ghép tập lớp, môn và năm học độc lập.
- Vì bản ghi điểm danh hiện không lưu `academicYearId`, phạm vi năm học được xác định qua ngày điểm danh và `startDate/endDate` của năm học. Xử lý cả dạng ngày UTC đã chuẩn hóa và bản ghi thời điểm cũ theo ngày Việt Nam, bao gồm trọn ngày đầu/cuối năm học. Nếu thiếu tham chiếu hoặc khoảng ngày năm học không hợp lệ, không cấp phạm vi ngày không giới hạn.
- GVCN theo dõi toàn bộ môn của lớp chủ nhiệm trong năm học của lớp. Ở lớp chỉ dạy bộ môn, GVCN chịu cùng giới hạn phân công như GV bộ môn.
- TKB và lịch dạy theo ngày khớp cả lớp và mã năm học của phân công. Phạm vi tương ứng cũng áp dụng cho lịch dạy bù. Tái sử dụng một lớp sang năm mới không mở quyền đọc TKB/lịch dạy của năm cũ.
- Dữ liệu gốc được giữ nguyên; không cần cập nhật hàng loạt hay suy đoán rồi ghi lại năm học vào bản ghi cũ. Quyền quản lý theo trường và phạm vi cá nhân HS/PH giữ quy tắc đang có.

## Kết nối realtime

- Khi mở kết nối, lưu bản chụp nội bộ gồm tài khoản, phiên đăng nhập, vai trò và phạm vi trường/cụm.
- Trước từng khung dữ liệu gửi ra, kiểm tra lại tài khoản trong DB: trạng thái hoạt động, phiên đăng nhập, yêu cầu đổi mật khẩu và phạm vi tài khoản. Vai trò cũng phải còn hoạt động và phù hợp với tài khoản. Quy tắc áp dụng cho sự kiện trực tiếp, phát lại tin, tín hiệu yêu cầu đồng bộ và thông báo sẵn sàng có cursor.
- Kết nối bị thu hồi đóng với mã `1008`, không tiếp tục gửi metadata. Nếu không tra được trạng thái phiên do lỗi hệ thống, đóng với mã `1011`. Hàng đợi riêng cho từng kết nối giữ thứ tự gửi và dừng phát lại khi không còn quyền.
- Kết nối không phát sinh tin vẫn được kiểm tra qua heartbeat mặc định **25 giây**. Kết nối hợp lệ được khởi tạo xử lý ping/pong đúng khi hoàn thành handshake, để không bị đóng nhầm sau nhiều chu kỳ.
- Không dùng thời hạn 60 giây của ticket mở kết nối làm thời hạn đăng nhập của socket. Kiểm tra socket đang mở dựa trên trạng thái phiên hiện tại.

## Kiểm chứng

- 12 ca tích hợp mới trên MongoDB cô lập, qua API thật và WebSocket: tái sử dụng lớp qua năm học; JSON/Excel/dashboard; TKB và lịch bù; quyền GVCN; phân công nhiều năm; biên ngày Việt Nam; mất tham chiếu năm học; khóa/reset tài khoản; thu hồi kết nối nhàn rỗi; đổi vai trò/trường; thu hồi giữa lúc phát lại; kết nối hợp lệ qua nhiều heartbeat.
- Hai ca Playwright mới: giao diện điểm danh chỉ hiện dữ liệu năm được giao và tải được Excel; WebSocket thật trên trình duyệt bị đóng trước khi nhận metadata tin mới sau khi khóa GV.
- Bộ kiểm thử realtime cũ vẫn kiểm tra gửi đúng người tham gia, phát lại theo cursor và từ chối ticket của phiên đã bị thu hồi.
- Kết quả toàn bộ backend: **525/525**; frontend **39/39**; Playwright mới **2/2**. Lint hai phía, build và kiểm tra dung lượng build đều đạt.
- Local đã cập nhật tại `http://127.0.0.1:5175`; health trả 200 và DB kết nối thành công. Đối chiếu trước/sau khởi động lại giữ nguyên **58 collection, 24.561 document**.

Mã kiểm thử: `ExpressJS/src/tests/teacher/year-session-scope.integration.test.js`, `ReactJS/e2e/year-session-scope.spec.js`.
