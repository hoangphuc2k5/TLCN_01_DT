# Cấp học và chuyển trường

## Cấu hình trường

Trong **Trường học**, chọn một hoặc nhiều cấp khi thêm hoặc sửa trường. Tiểu học quản lý khối 1–5, THCS quản lý khối 6–9 và THPT quản lý khối 10–12. Trường liên cấp chọn các cấp liền kề. Danh sách trường hỗ trợ tìm theo tên hoặc mã, lọc theo cụm và cấp, và đếm số trường theo từng cấp. Một trường liên cấp được tính trong từng cấp mà trường hỗ trợ.

Khi thay đổi cấu hình, hệ thống kiểm tra các lớp đang hoạt động và học sinh đã tiếp nhận đang chờ phân lớp. Danh sách khối trong chức năng quản lý lớp và tuyển sinh công khai lấy theo cấu hình của trường.

## Gửi và xử lý hồ sơ

1. Trong **Học sinh / nhân sự → Chuyển trường**, trường đi tìm và chọn học sinh theo lớp, khối hoặc cấp học. Có thể chọn học sinh trên nhiều trang.
2. Chọn trường đến, cấp dự kiến tiếp nhận, ngày dự kiến và lý do. Hệ thống dùng cấp hiện tại của từng học sinh để kiểm tra chuyển cùng cấp hoặc lên đúng một cấp. Bước xem trước hiển thị lý do của từng hồ sơ sai và cho phép tiếp tục với các hồ sơ hợp lệ.
3. Hiệu trưởng trường đến mở hồ sơ từ danh sách hoặc thông báo. Hồ sơ gồm thông tin học sinh, lịch sử học tập và điểm bàn giao. Hiệu trưởng có thể đánh dấu **Đang xử lý**, tiếp nhận hoặc từ chối, từng hồ sơ hoặc theo danh sách chọn. Khi từ chối cần nhập lý do.
4. Khi tiếp nhận, hiệu trưởng có thể xác nhận cấp dự kiến hoặc chọn cấp khác thỏa quy tắc chuyển cấp. Sau đó chọn năm học, khối và lớp phù hợp nếu đã xác định. Hồ sơ đã tiếp nhận có thể chờ phân lớp và được xử lý sau bằng **Phân lớp**.

Hồ sơ mới chuyển qua **Chờ tiếp nhận**, có thể vào **Đang xử lý**, rồi kết thúc ở **Đã tiếp nhận**, **Đã từ chối** hoặc **Đã hủy**. Trường đi có thể hủy hồ sơ còn mở với lý do. Yêu cầu cũ đang chờ trường đi duyệt tiếp tục có bước **Duyệt chuyển đi**.

Ngày dự kiến phục vụ theo dõi. Học sinh thuộc trường đi đến khi quyết định tiếp nhận được ghi thành công. Backend kiểm tra quyền, trạng thái, cấp học, dữ liệu lớp và sức chứa. Hiệu trưởng quyết định dựa trên hồ sơ. Điểm, học lực, hạnh kiểm và điều kiện lên lớp chỉ phục vụ việc xem xét của hiệu trưởng.

## Dữ liệu, phân quyền và thông báo

- Vai trò `SCHOOL_ADMIN` đại diện cho hiệu trưởng trong hệ thống. Chỉ tài khoản có vai trò này và thuộc trường đến mới được tiếp nhận hoặc từ chối hồ sơ đã gửi.
- Một học sinh có tối đa một hồ sơ đang mở. Việc tiếp nhận giữ nguyên tài khoản học sinh, cập nhật trường/cụm, lưu lịch sử thao tác và thu hồi phiên đăng nhập của trường cũ. Mỗi hồ sơ ghi lại người xử lý, thời điểm và lý do. Phân lớp sau tiếp nhận dùng liên kết với hồ sơ đã duyệt.
- Điểm gốc và dữ liệu học tập tại trường cũ giữ nguyên nơi lưu. Hồ sơ bàn giao được tạo khi gửi và cập nhật khi tiếp nhận. Trường đến xem lịch sử lớp, lần chuyển trường trước và điểm trong chi tiết hồ sơ. Liên kết phụ huynh–con được giữ theo mô hình tài khoản hiện tại.
- Hiệu trưởng trường đến nhận thông báo khi có hồ sơ mới hoặc hồ sơ đã gửi bị hủy. Trường đi nhận thông báo kết quả tiếp nhận hoặc từ chối. Chuông thông báo mở đúng hồ sơ. Sự kiện gửi trực tiếp được phát sau khi giao dịch ghi thông báo và hồ sơ đã hoàn tất.

## Triển khai và dữ liệu cũ

MongoDB cần chạy dưới dạng replica set cho các giao dịch tiếp nhận, phân lớp và cập nhật cấu hình có kiểm tra dữ liệu. Từ thư mục `ExpressJS`, chạy `node scripts/backfill-school-education-levels.js` để ghi `educationLevels` cho các bản ghi cũ. Script chỉ bổ sung nơi thiếu cấu hình và có thể chạy lại. Các trường cũ đã có loại Tiểu học, THCS hoặc THPT nhận cấp tương ứng. Trường liên cấp cũ, hoặc trường thiếu loại, tiếp tục hỗ trợ cả ba cấp cho đến khi có cấu hình cụ thể. Dữ liệu mầm non cũ được giữ nguyên. API cũng áp dụng quy tắc tương thích này trước khi chạy script.

MongoDB lưu cấp dự kiến, cấp xuất phát, năm học/khối/lớp tiếp nhận, thời điểm gửi và lịch sử quyết định trên hồ sơ. Bản ghi học sinh đã tiếp nhận chờ phân lớp lưu ID hồ sơ để xác thực khi phân lớp.

## API chính

Các đường dẫn dưới đây có tiền tố `/v1/api`.

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/schools?educationLevel=SECONDARY` | Lọc trường theo cấp |
| GET | `/schools/education-level-stats` | Đếm trường theo cấp trong phạm vi |
| GET | `/school-transfers/schools` | Danh bạ trường và cấp học |
| GET | `/school-transfers/students` | Danh sách học sinh có phân trang và bộ lọc |
| GET | `/school-transfers`, `/school-transfers/:id` | Danh sách hồ sơ có bộ lọc và chi tiết hồ sơ |
| POST | `/school-transfers/preview`, `/school-transfers/batch` | Xem trước và gửi danh sách học sinh |
| POST | `/school-transfers/decisions/preview`, `/school-transfers/decisions` | Xem trước và xử lý danh sách hồ sơ |
| POST | `/school-transfers`, `/school-transfers/:id/decision` | Tạo và xử lý từng hồ sơ |

Các API chuyển trường yêu cầu quyền `users` tương ứng và kiểm tra phạm vi thêm ở backend. Mỗi đợt xử lý tối đa 100 mục. Kết quả trả về theo từng hồ sơ để người dùng kiểm tra mục nào đã thành công.

## Kiểm tra

- Từ `ExpressJS`, chạy `npm test` và `npm run lint`.
- Từ `ReactJS`, chạy `npm test`, `npm run lint` và `npm run build`.
- Để kiểm tra trình duyệt, chạy `node node_modules/@playwright/test/cli.js test e2e/school-transfers.spec.js e2e/online-admissions.spec.js` từ `ReactJS`. Ảnh chụp được đính kèm trong báo cáo Playwright.
