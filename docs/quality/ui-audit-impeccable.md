# Đánh giá giao diện EduMoet bằng Impeccable

Đây là kết quả trước khi sửa. Xem [kết quả xử lý](ui-remediation.md) để theo dõi các thay đổi và kiểm chứng sau đó.

## Phạm vi

Kiểm tra trên bản tích hợp của nhánh refactor/integrate-pending-changes, dựa trên origin/Develop tại 388194a. Bản mã nguồn được kiểm tra trước khi thêm tài liệu này là 3d33e86.

Đã chạy Impeccable 4.13.16 với engine 0.1.51 trên mã React và trang đang hiển thị. Đã chụp và đo 36 lượt trang của bốn vai trò hiệu trưởng, giáo viên, học sinh và phụ huynh tại 360, 768 và 1280 px. Các trang gồm tổng quan, học sinh, học phí, điểm danh, bài tập và điểm số theo quyền từng vai trò. Tài khoản và dữ liệu đều từ bộ dữ liệu thử nghiệm cục bộ.

Đã kiểm tra thêm đăng nhập, hộp thoại giao bài tập, thao tác bàn phím, mở và đóng menu. Phạm vi chưa bao gồm mọi trang, trình đọc màn hình thực tế, thiết bị cảm ứng thật và đo hiệu năng trên mạng chậm.

## Kết quả

Điểm tổng thể **12/20** theo thang đánh giá Impeccable, mức chấp nhận được. Đây là đánh giá của người kiểm tra dựa trên bằng chứng, không phải điểm tự động hay chứng nhận WCAG.

| Tiêu chí | Điểm | Nhận xét |
| --- | --- | --- |
| Khả năng tiếp cận | 2/4 | Có nhãn, tiêu đề và chỉ báo focus ở các luồng đã thử. Một số chữ thiếu tương phản và biểu đồ thiếu dữ liệu thay thế. |
| Hiệu năng | 3/4 | Bản dựng đạt ngân sách dung lượng. Chưa đo thời gian tải trên thiết bị hoặc mạng thực tế. |
| Nhất quán giao diện | 3/4 | Màu xanh, màu nhấn và menu nhất quán. Cỡ chữ phụ còn chênh lệch và nhiều nhãn quá nhỏ. |
| Thích ứng màn hình | 2/4 | Menu thu gọn hoạt động. Tên trường bị cắt trên điện thoại và bảng cần cuộn ngang. |
| Tính đúng đắn khi triển khai | 2/4 | Nhãn trục chuyên cần có thứ tự sai và có nội dung cấu hình dành cho người phát triển trên màn hình đăng nhập. |

**Số phát hiện** gồm P0 0, P1 3, P2 5 và P3 0. Một mục P1 phụ thuộc cấu hình triển khai.

**Kết luận kiểm tra triển khai** chưa đạt. Ưu tiên sửa các mục P1 trước khi dùng rộng rãi. Không phát hiện lỗi chặn hoàn toàn luồng đã thử ở mức P0.

## Phát hiện và hướng xử lý

### P1 — Nhãn biểu đồ chuyên cần sai và thiếu dữ liệu thay thế

Ở dữ liệu thử, các nhãn trục từ trên xuống là 100%, 96%, 98%, 95%. Thứ tự này gây hiểu nhầm về tỷ lệ. SVG chỉ có tên chung, nên người dùng trình đọc màn hình chưa có số liệu theo ngày để đối chiếu.

Vị trí [DashboardContent.jsx](../../ReactJS/src/features/dashboard/DashboardContent.jsx#L173), đặc biệt dòng 185–191.

Tính nhãn theo cùng thang tuyến tính với tọa độ điểm, chọn cách làm tròn phù hợp và thêm danh sách ngày cùng tỷ lệ có thể truy cập. Viết kiểm thử cho thứ tự nhãn, giá trị biên và dữ liệu chỉ có một ngày. Lệnh gợi ý sau khi sửa logic là /impeccable harden.

### P1 — Tương phản chữ chức năng còn thấp

Nút Tắt VNPay trên nền trắng có tỷ lệ khoảng 3,27:1. Dòng hướng dẫn ở cấu hình VNPay khoảng 3,35:1. Số tiền được đánh dấu ưu tiên trên tổng quan khoảng 3,36:1. Đây là chữ cỡ nhỏ đang hoạt động. Mốc WCAG 2.2 mức AA cho chữ thông thường là 4,5:1 theo [W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum).

Vị trí [VnpaySchoolSettings.jsx](../../ReactJS/src/features/fees/VnpaySchoolSettings.jsx#L101) và [dashboard.css](../../ReactJS/src/features/dashboard/dashboard.css#L521).

Điều chỉnh màu chữ và màu trạng thái trên nền thực tế, kiểm tra lại trạng thái mặc định, hover và focus. Giữ nhãn văn bản cho trạng thái. Lệnh gợi ý /impeccable colorize.

### P1 có điều kiện — Màn hình đăng nhập gợi sẵn tài khoản và mật khẩu mẫu

Hai placeholder trùng với tài khoản quản trị và mật khẩu mặc định trong hướng dẫn chạy bản demo. Bản Docker Compose cũng khai báo mật khẩu mặc định. Rủi ro xuất hiện nếu đưa tài khoản demo và cấu hình này lên môi trường công khai. Chưa kiểm tra thông tin đăng nhập của bất kỳ môi trường thật nào.

Vị trí [LoginPanel.jsx](../../ReactJS/src/features/auth/LoginPanel.jsx#L50), [accounts.seed.js](../../ExpressJS/src/services/common/platform/seed/accounts.seed.js#L13) và [docker-compose.yml](../../docker-compose.yml#L45).

Dùng placeholder chung. Trước khi triển khai công khai, thay mật khẩu mặc định, kiểm tra tài khoản mẫu và cấu hình bí mật theo môi trường. Lệnh gợi ý cho phần nội dung giao diện /impeccable clarify.

### P2 — Tên trường và năm học bị cắt trên điện thoại

Ở 360 px, vùng tên trường chỉ rộng 39 px trong khi tên mẫu cần khoảng 75 px và dòng năm học cần 174 px. Ở 768 px, dòng năm học cũng bị cắt. Vùng này chưa có cách mở chi tiết trực tiếp trong phần tử đã kiểm tra. Người dùng có thể khó xác nhận phạm vi dữ liệu.

Vị trí [AppLayout.jsx](../../ReactJS/src/layouts/AppLayout.jsx#L452) và [global.css](../../ReactJS/src/styles/global.css#L1169).

Đưa thông tin phạm vi sang một hàng riêng hoặc cung cấp nút xem đầy đủ trên màn hình nhỏ. Kiểm tra với tên trường dài. Lệnh gợi ý /impeccable adapt.

### P2 — Chữ phụ và nhãn biểu đồ quá nhỏ

Một số nhãn tổng quan dùng 8–10 px. Chữ SVG trên biểu đồ chuyên cần ở 360 px còn khoảng 5 px theo phép đo kích thước sau khi thu phóng. Chữ trên ảnh chụp khó đọc ở kích thước hiển thị thực.

Vị trí [dashboard.css](../../ReactJS/src/features/dashboard/dashboard.css#L197) và [DashboardContent.jsx](../../ReactJS/src/features/dashboard/DashboardContent.jsx#L188).

Tăng cỡ chữ chức năng, điều chỉnh biểu đồ theo chiều rộng và cho phép xem dữ liệu từng ngày. Kiểm tra ở mức phóng to 200%. Lệnh gợi ý /impeccable typeset.

### P2 — Bảng bài tập che khuất các cột cuối

Ở 360 px, bảng bài tập rộng 1.030 px trong vùng 260 px. Ở 1280 px, bảng vẫn rộng hơn vùng hiển thị. Cuộn ngang hoạt động và Tab có thể đưa nút ở cuối bảng vào vùng nhìn thấy, nhưng ảnh ban đầu chưa gợi rõ còn thao tác phía bên phải.

Vị trí [AssignmentsPage.jsx](../../ReactJS/src/features/assignments/AssignmentsPage.jsx#L103).

Thêm dấu hiệu cuộn ngang rõ ràng, ưu tiên cột chính và cân nhắc trình bày dạng thẻ cho điện thoại. Giữ khả năng dùng bàn phím. Lệnh gợi ý /impeccable layout.

### P2 — Đăng nhập hiển thị hướng dẫn cấu hình máy chủ

Khi thiếu cấu hình Google, trang đăng nhập hiện thông báo yêu cầu sửa tệp .env và khởi động lại API. Trạng thái này xuất hiện trong bộ thử không cấu hình Google. Người dùng cuối có thể không biết phải làm gì.

Vị trí [LoginPanel.jsx](../../ReactJS/src/features/auth/LoginPanel.jsx#L187).

Ẩn lựa chọn Google khi chưa cấu hình hoặc hiển thị hướng dẫn phù hợp cho người dùng. Lệnh gợi ý /impeccable clarify.

### P2 — Tiêu đề trang thi trực tuyến xuất hiện hai lần

Trang thi trực tuyến có hai dải tiêu đề giống nhau. Nội dung lặp làm giảm diện tích dành cho danh sách đề thi và tạo hai tiêu đề cấp một.

Vị trí [ExamsPage.jsx](../../ReactJS/src/features/exams/ExamsPage.jsx#L235), [PageShell.jsx](../../ReactJS/src/components/layout/PageShell.jsx#L3) và [AppLayout.jsx](../../ReactJS/src/layouts/AppLayout.jsx#L473).

Giữ một tiêu đề cấp một cho mỗi trang và dùng tiêu đề cấp dưới cho các phần nội dung. Kiểm tra các trang dùng PageShell. Lệnh gợi ý /impeccable layout.

## Vấn đề lặp lại

Cỡ chữ nhỏ xuất hiện ở nhiều nhãn phụ, còn màu trạng thái phụ thuộc một phần vào màu mặc định của Ant Design. Nên thống nhất cỡ chữ và màu chức năng theo các giá trị dùng chung.

## Điểm tốt và giới hạn

Menu bên và menu điện thoại dùng cùng màu, nhóm chức năng rõ ràng và trạng thái đang chọn có dấu hiệu riêng. Menu đóng bằng Escape và trả focus về nút mở. Hộp thoại giao bài tập đóng được bằng Escape. Cả 36 lượt trang không ghi nhận lỗi JavaScript và chiều rộng tài liệu không vượt viewport. Một số vùng nội dung bên trong vẫn tràn hoặc cần cuộn ngang.

Impeccable phát hiện một viền nhấn trong thời khóa biểu khi quét mã nguồn. Viền này đang phân biệt môn học nên chưa ghi thành lỗi. Cảnh báo thẻ lồng nhau ở trang học phí trỏ đến hộp thông tin nằm trong thẻ cấu hình, phù hợp ngữ cảnh. Các cảnh báo chữ nhỏ và tương phản nêu trên đã được đối chiếu với giao diện và mã nguồn.

## Bằng chứng

- [Tiêu đề thi trực tuyến bị lặp](ui-audit-impeccable/exams-duplicate-heading.png)

- [Tổng quan máy tính](ui-audit-impeccable/admin0-1280-dashboard.png)
- [Tổng quan điện thoại](ui-audit-impeccable/admin0-360-dashboard.png)
- [Cấu hình VNPay trên điện thoại](ui-audit-impeccable/admin0-360-fees.png)
- [Bảng bài tập trên máy tính](ui-audit-impeccable/teacher0-1280-assignments.png)
- [Hộp thoại giao bài tập](ui-audit-impeccable/teacher-360-assignment-dialog.png)
- [Đăng nhập trên điện thoại](ui-audit-impeccable/login-360.png)

## Kiểm tra tích hợp

Nhánh tích hợp chứa 18 commit từ các nhóm kiểm thử nghiệp vụ, sửa đồng bộ điểm bài tập, menu và sơ đồ báo cáo. Nhánh role-dashboard-shell cũ xung đột ở bốn tệp giao diện khi mô phỏng tích hợp với bản Figma hiện tại. Giữ bản giao diện mới để tránh ghi đè. Cần người duy trì xem xét riêng nhánh cũ nếu muốn lấy thêm chi tiết.

Backend đạt 455/455 kiểm thử, lint đạt. Độ bao phủ phần xử lý nghiệp vụ đạt 100% dòng, 87,73% nhánh và 99,35% hàm. Frontend đạt 22/22 kiểm thử, lint và build đạt. Dung lượng entry 25.205 byte và entry cùng các module preload 463.360 byte, trong giới hạn đã đặt.

Lượt E2E đầu trên bản dựng đạt 63/74 ca. Đã chạy lại 11 ca chưa đạt trên bộ dữ liệu độc lập và cả 11 ca đều đạt qua các lượt kiểm tra riêng. Một lượt chạy lại dùng sai cổng nên được kiểm tra thêm với đúng cổng. Luồng đồng bộ điểm được tăng thời gian chờ riêng và chờ danh sách học kỳ hiển thị trước khi chọn. Đây là kết quả các lượt chạy riêng, chưa xác nhận toàn bộ 74/74 ca trong cùng một lượt.

## Thứ tự đề xuất

Sửa biểu đồ và tương phản trước, đồng thời kiểm tra cấu hình đăng nhập khi triển khai. Sau đó xử lý tên trường, cỡ chữ và bảng trên điện thoại. Chạy lại /impeccable audit sau khi sửa, kèm kiểm thử bàn phím và các kích thước trên. Kết thúc bằng /impeccable polish cho lượt hoàn thiện cuối.
