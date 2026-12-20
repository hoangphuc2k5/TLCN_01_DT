# Kiểm tra khả năng tiếp cận và hiệu năng

Bản sửa trên nhánh **fix/TLCN-170-accessibility-performance**. Các lượt kiểm tra dùng dữ liệu thử nghiệm cục bộ.

## Kết quả

- Quét axe các trang trong menu của 12 vai trò ở 1280 và 360 px. Mỗi lượt gồm một vai trò, trang và kích thước.
- Kiểm tra thêm các biểu mẫu công khai, hộp thoại lớp và bài tập, nhãn trường nhập, phím mũi tên và đăng nhập Google khi có hoặc thiếu cấu hình.
- Lịch theo tuần chỉ hiển thị khi vai trò có quyền xem, tránh yêu cầu bị từ chối.
- Bảng tràn ngang nhận focus khi cần cuộn. Trên màn hình nhỏ có hướng dẫn cuộn. Các nút cảm ứng và ô chọn được tăng kích thước.
- Sửa tương phản chữ phụ, nút cảnh báo, liên kết và trạng thái bảng trống. Điều chỉnh nhãn ô chọn, thanh thẻ và nút tăng giảm số.
- Phông Be Vietnam Pro được phục vụ tại chỗ. Mã đăng nhập Google chỉ tải khi có cấu hình. Nguồn và giấy phép phông nằm trong [giấy phép phông](../../ReactJS/public/fonts/be-vietnam-pro/OFL.txt), với [bản gốc](https://github.com/google/fonts/tree/main/ofl/bevietnampro).
- Kiểm thử máy chủ đạt 456/456, giao diện đạt 29/29 và kiểm thử trình duyệt đạt 86/86. Kiểm tra mã và dựng giao diện đều đạt, gồm kiểm tra dung lượng bản dựng.

- 454 lượt quét trên 12 vai trò ở hai kích thước đều không ghi nhận vi phạm axe hoặc tràn chiều rộng trang. Đã thử mở menu bằng thao tác chạm cho cả 12 vai trò và vuốt bảng bài tập cho giáo viên, học sinh trong Chromium.
- Axe còn kết quả chưa thể kết luận. Trong 454 lượt có 454 lượt cần xem lại tương phản và liên kết thuộc tính ARIA, 72 lượt có cảnh báo thuộc tính ARIA, 5 lượt có kích thước đích và 8 lượt có liên kết tiêu đề bảng. Các mục này cần được kiểm tra thủ công.

## Hiệu năng

Đo bằng Chromium với bộ nhớ đệm tắt, mỗi trang có ba lượt. Cấu hình mạng giới hạn dùng độ trễ 150 ms, băng thông tải xuống khoảng 1,6 Mbps và CPU chậm 4 lần. Kết quả là trung vị của môi trường thử nghiệm.

LCP tính bằng mili giây, giá trị trước và sau bản sửa trên cùng cấu hình đo.

| Trang | Máy cục bộ trước / sau | Mạng giới hạn trước / sau |
| --- | ---: | ---: |
| Đăng nhập | 368 / 200 | 3.452 / 3.112 |
| Tổng quan | 576 / 372 | 5.288 / 4.780 |
| Bài tập | 884 / 424 | 6.624 / 5.900 |
| Kỳ thi | 800 / 396 | 5.780 / 5.300 |

Lượt đo dùng dữ liệu thử nghiệm cục bộ. Dữ liệu hồ sơ tuyển sinh có thay đổi giữa hai đợt đo, vì vậy mức chênh lệch chỉ mang tính tham khảo. Trang bài tập và kỳ thi vẫn tải chậm khi giới hạn mạng.

## Đánh giá Impeccable

Điểm do người kiểm tra ước lượng theo năm tiêu chí đã dùng trước đây. Điểm này không phải chứng nhận WCAG hoặc điểm tự động của công cụ.

| Tiêu chí | Điểm | Căn cứ |
| --- | --- | --- |
| Khả năng tiếp cận | 3/4 | Quét tự động rộng, kiểm tra bàn phím và hộp thoại. Vẫn còn kết quả cần xem thủ công. |
| Hiệu năng | 3/4 | Tải nhanh hơn trong thử nghiệm, vẫn cần số liệu từ người dùng thật. |
| Nhất quán giao diện | 3/4 | Màu và trạng thái rõ hơn, còn cảnh báo về cấu trúc thẻ. |
| Thích ứng màn hình | 3/4 | Đã thử thao tác chạm và cuộn bằng trình duyệt mô phỏng. |
| Tính đúng đắn khi triển khai | 4/4 | Có kiểm thử chức năng, bản dựng và kiểm tra ngân sách dung lượng. |

**Ước lượng 16/20.** Không thể suy ra 100% khả năng tiếp cận từ quét tự động. Cần thử với trình đọc màn hình, thiết bị cảm ứng thật, dữ liệu thực tế và đo hiệu năng khi triển khai.

Impeccable không báo mẫu lỗi nào khi quét mã trong thư mục src. Trong 11 lượt quét trang trực tiếp, 7 lượt không có cảnh báo. Bốn lượt còn cảnh báo thẻ lồng nhau ở học phí, bài tập và người dùng. Một số lượt kiểm tra hover chạm giới hạn thời gian, cần xem lại khi thay đổi các màn hình này.

## Chạy lại

Từ thư mục **ExpressJS**, chạy bộ dữ liệu thử nghiệm trên cổng riêng. Bộ này sử dụng MongoDB trong bộ nhớ.

~~~powershell
$env:E2E_PORT = '8093'
node scripts/e2e-fixture.js
~~~

Từ thư mục **ReactJS** ở cửa sổ khác, dựng và mở bản xem trước.

~~~powershell
npm run build
$env:API_PROXY_TARGET = 'http://127.0.0.1:8093'
npm run preview -- --host 127.0.0.1 --port 5175 --strictPort
~~~

Ở cửa sổ thứ ba, từ **ReactJS** chạy các lệnh sau.

~~~powershell
npm run audit:a11y
npm run audit:performance
~~~

Bộ kiểm tra cần Chromium của Playwright. Báo cáo được lưu trong **test-results**. Có thể giới hạn vai trò, trang và kích thước bằng **AUDIT_ROLES**, **AUDIT_ROUTES** và **AUDIT_WIDTHS**. Đặt **AUDIT_FAIL_ON_VIOLATIONS=false** nếu chỉ muốn lập danh sách lỗi.

## Phạm vi

Quét tự động kiểm tra trạng thái ban đầu của các trang có trong menu và dữ liệu thử nghiệm. Các hộp thoại được kiểm tra riêng ở một số luồng. Cảnh báo chưa thể kết luận của axe vẫn cần người kiểm tra xem xét. Bộ kiểm tra cảm ứng dùng Chromium mô phỏng.

Ảnh [tổng quan](accessibility-performance/dashboard-360.png) và [điểm danh](accessibility-performance/attendance-360.png) được chụp ở 360 px.
