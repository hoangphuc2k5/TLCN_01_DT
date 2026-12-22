# Nhập điểm theo lớp

Mở **Điểm số → Sổ điểm chi tiết các môn**. Người có quyền nhập điểm thấy ngay bảng có thể chỉnh sửa trên trang, không cần mở hộp thoại. Bảng tự chọn một phân công hợp lệ trong năm học hiện tại (hoặc năm có phân công nếu không có năm hiện tại), sau đó tải học sinh và điểm đã lưu. Có thể đổi lớp, môn, năm học và học kỳ ngay phía trên bảng; giáo viên chỉ chọn đúng phân công giảng dạy.

- Có 3 cột Miệng (hệ số 1), 15 phút (1), Giữa kỳ (2), Cuối kỳ (3).
- Ô trống chưa có điểm; nhập 0 là một điểm có tính hệ số. Chấp nhận dấu chấm hoặc dấu phẩy thập phân, từ 0 đến 10.
- Tab / Shift+Tab di chuyển qua ô; Enter / Shift+Enter / mũi tên lên xuống di chuyển cùng cột giữa các học sinh.
- Sao chép vùng điểm trong Excel và dán vào ô đầu vùng đích. Không sao chép tiêu đề hay tên học sinh. Vùng vượt quá hàng/cột hoặc chứa điểm sai bị từ chối toàn bộ.
- ĐTB tạm tính gồm cả điểm đã đồng bộ từ bài tập, bài kiểm tra và những cột cũ ngoài bảng. Kết quả có cấu hình cột đích hiện ngay tại cột đó dưới dạng chỉ xem. Điểm đồng bộ cũ và điểm bổ sung nằm trong **Xem thêm … điểm** dưới tên học sinh; không có cột **Điểm khác** trong cả chế độ nhập và tra cứu. Tất cả được giữ nguyên khi nhập tay các ô khác.
- Chỉ những học sinh có thay đổi được gửi lưu. Mỗi học sinh là một giao dịch riêng: dòng thành công được đánh dấu đã lưu; dòng lỗi giữ nguyên nội dung để sửa hoặc thử lại. Lưu cả lớp không phải một giao dịch nguyên khối.
- Nút lưu và hoàn tác nằm ngay phía trên bảng. Cần lưu hoặc hoàn tác trước khi đổi phạm vi nhập, import hoặc chuyển sang xem tất cả điểm. Chuyển qua lại tab tổng kết vẫn giữ các ô đang nhập. Tải lại bảng sau khi hoàn tác nếu cần lấy phiên bản mới từ máy chủ.
- **Xem tất cả điểm** mở danh sách tra cứu nhiều lớp/môn/học kỳ ngay trên cùng trang; **Nhập điểm trực tiếp** quay lại bảng nhập. Tài khoản chỉ có quyền xem dùng danh sách tra cứu và không có ô sửa điểm. Các cột Miệng 1–3, 15 phút, Giữa kỳ, Cuối kỳ được tách riêng cả ở danh sách tra cứu.

## Lưu trữ và kiểm tra

API hiện có `POST /grades` được giữ lại. Bổ sung `expectedUpdatedAt` tùy chọn cho bảng nhập để phát hiện thay đổi sau lúc tải, tránh ghi đè điểm mới của người khác. `null` nghĩa là lúc tải chưa có bảng điểm. Các API cũ không gửi trường này vẫn hoạt động.

Mỗi phần tử điểm có `oralSlot` tùy chọn (1–3) để giữ vị trí cột khi có ô trống. Bảng điểm cũ chưa có trường này được hiển thị theo thứ tự hiện tại; không cần chuyển đổi dữ liệu hàng loạt. Backend từ chối hơn 3 điểm miệng hoặc vị trí trùng/không hợp lệ qua cả cập nhật bảng điểm, thêm điểm và import Excel. Bản ghi cũ có quá 3 điểm miệng cần được rà soát trước khi cập nhật; bảng không tự cắt bỏ điểm cũ.

Xóa toàn bộ ô nhập tay của bảng điểm đã tồn tại làm ĐTB thành rỗng nếu không còn điểm nào khác. Điểm nguồn bài tập do server quản lý và không bị xóa.

Kiểm thử gồm giới hạn/cạnh tranh cập nhật, công thức, vị trí cột trống, giữ điểm đồng bộ, dán Excel, lỗi từng dòng, dữ liệu bị sửa đồng thời, lỗi tải, phân công giáo viên, bàn phím, bố cục và axe WCAG AA ở 360/768/1280px. Ô điểm cao 40px trên desktop để giữ mật độ, 44px ở màn hình nhỏ; bảng rộng cuộn trong vùng riêng.
