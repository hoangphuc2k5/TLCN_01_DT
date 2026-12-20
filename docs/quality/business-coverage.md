# Phạm vi coverage mã nghiệp vụ

`npm run test:coverage:business` chạy toàn bộ backend test trên Node.js 22,
chỉ đưa các tệp được runner nạp dưới những thư mục sau vào mẫu số:

- `src/services/**`: nghiệp vụ, gồm auth/scope, học vụ, học phí/thanh toán,
  file, bài tập, học bạ và backup.
- `src/repository/**`: truy xuất dữ liệu của các nghiệp vụ.
- `src/utils/**`: hàm hỗ trợ nghiệp vụ và kiểm tra dữ liệu.
- `src/middleware/**`: xác thực, tenant, phân quyền và biên HTTP/file.

Loại mã test, fixture, thư viện bên ngoài, controller, DTO, model và cấu hình
khỏi phép đo này. Đây là phạm vi mã nghiệp vụ đã nạp, không phải coverage
của mọi tệp trong repository. Các service và repository được container nạp
khi khởi tạo ứng dụng. Log từng tệp là nguồn kiểm tra phạm vi thực tế.

Ngưỡng dòng tự động hiện tại là **100%**; mức cam kết ban đầu vẫn là **70%** ở
`docs/planning/rubric-commitment-step3.md`. Không lấy trung bình các phần trăm
từng tệp; sử dụng dòng `all files` do Node tính theo số dòng của tập đã lọc.
Nhánh và hàm vẫn được ghi để tham khảo, không thay cho chỉ tiêu dòng.

Lệnh `npm run test:coverage` giữ các ngưỡng hiện hành 83% dòng, 78% nhánh,
80% hàm trên toàn bộ tệp đã nạp, gồm mã test. Hai phép đo có mẫu số khác nhau.
CI chạy cả hai và E2E trên bản production preview. Việc thay workflow local
không có nghĩa một lượt GitHub Actions mới đã chạy thành công.

Kết quả local và danh sách phạm vi được đối chiếu ở
[cập nhật độ phủ 100%](business-coverage-100.md) cùng tệp
`business-coverage-100-validation.json`. Lượt mới xác nhận cả 159 tệp JavaScript
hiện có trong bốn thư mục đều được nạp và không còn dòng chưa chạy. Đây là
100% dòng, không phải 100% nhánh hoặc hàm.
