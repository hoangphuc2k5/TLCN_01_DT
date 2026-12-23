# Kho tệp VPS cho EduMoet

## Phạm vi tích hợp

| Luồng | Cách sử dụng kho |
| --- | --- |
| Học liệu đính kèm | Backend kiểm tra quyền giảng dạy, tải tệp lên và lưu tham chiếu. Quyền đọc, tải xuống và xóa tiếp tục được kiểm tra tại EduMoet. |
| Hồ sơ học sinh | Dùng cùng adapter, giữ kiểm tra phạm vi và quyền truy cập hồ sơ. |
| Bài tập trực tuyến | Tệp bài nộp dùng cùng adapter, giữ kiểm tra người nộp và quyền chấm bài. |
| Xóa và phục hồi lỗi | Service hiện tại đánh dấu xóa, gọi đúng driver ghi trên bản ghi rồi mới giải phóng dung lượng. |
| Sao lưu | Kho VPS được đọc qua adapter khi xuất snapshot. Quy trình restore hiện hành khôi phục vào kho local đích. |

Học liệu dạng liên kết và tài liệu được đời sống nghiệp vụ tạo rồi tải trực tiếp không cần chuyển kho. Driver mặc định quyết định nơi ghi tệp mới. Bản ghi cũ vẫn dùng driver và bucket đã lưu.

## Triển khai kho thử nghiệm

Từ thư mục gốc repo, dựng image bằng `docker build -f ExpressJS/storage-server/Dockerfile -t edumoet-storage:staging ExpressJS`. Chuẩn bị thư mục riêng cho thử nghiệm, cấp quyền cho UID của user `node` trong container và giữ quyền truy cập chỉ cho tài khoản dịch vụ. Ví dụ cấu hình VPS sau khi được duyệt:

```bash
docker run -d --name edumoet-storage --restart unless-stopped \
  --env-file /opt/file-storage/storage.env \
  --mount type=bind,src=/opt/file-storage/uploads,dst=/opt/file-storage/uploads \
  -p 127.0.0.1:3001:3001 edumoet-storage:staging
```

Trong tệp env của kho đặt `FILE_VPS_SIGNING_SECRET` bằng giá trị ngẫu nhiên riêng tối thiểu 32 byte và `FILE_MAX_BYTES` bằng giới hạn cần dùng. Đặt Cloudflare Tunnel trỏ hostname `storage.edumoet.ap.vn` đến `http://127.0.0.1:3001` nếu tunnel chạy trên host. Nếu tunnel chạy container, dùng mạng riêng chung và tên container. Giữ bộ nhớ cache của Cloudflare ở chế độ bypass cho toàn bộ `/api/*`. Kiểm tra `GET /api/health` qua HTTPS.

## Hợp đồng HTTP

| Method và đường dẫn | Nội dung |
| --- | --- |
| GET `/api/health` | Công khai, trả JSON báo tiến trình đang chạy. |
| POST `/api/files/upload` | Gửi dữ liệu nhị phân `application/octet-stream` và `X-Storage-Id` do EduMoet tạo. Trả 201, 409 nếu khóa đã tồn tại, 413 nếu quá giới hạn. |
| GET `/api/files/:id` | Trả byte của tệp dưới dạng stream. ID là khóa kho được URL-encode. |
| GET `/api/files/:id/download` | Tương tự đọc, kèm header tải xuống. EduMoet tự đặt tên và MIME của tệp khi trả cho người dùng. |
| DELETE `/api/files/:id` | Trả 204 kể cả khi tệp đã được xóa. |
| GET `/api/storage/stats` | Trả dung lượng và dung lượng khả dụng của filesystem. |

Trừ health, các route yêu cầu JWT HS256 phát hành bởi backend với issuer `edumoet-api`, audience `edumoet-storage`, tuổi tối đa 60 giây và claims `method`, `pathname`, `id` khớp request. Với stats, `id` là chuỗi rỗng. Frontend tiếp tục gọi API EduMoet bằng phiên đăng nhập hiện tại. Khóa ký và token kho chỉ dùng giữa hai máy chủ.

## Kiểm thử và chuyển đổi

1. Giữ production ở driver đang dùng. Trong staging, đặt `FILE_STORAGE_DRIVER=vps`, `FILE_VPS_URL=https://storage.edumoet.ap.vn` hoặc hostname staging và cùng `FILE_VPS_SIGNING_SECRET`. Giữ biến S3/local nếu staging cần đọc tệp từ kho cũ. API giới hạn kích thước request của nơi chạy backend vẫn áp dụng cho upload đi qua backend.
2. Chạy upload, xem, tải xuống và xóa với cả ba luồng trên. Kiểm tra tài khoản trường khác bị từ chối, tệp quá giới hạn bị từ chối và worker có thể xử lý lại lượt xóa lỗi. So sánh nội dung tải xuống với tệp gốc.
3. Sao lưu MongoDB cùng tệp ở mọi driver đang dùng. Sao lưu riêng thư mục VPS, lưu bản sao ngoài VPS và kiểm thử restore vào môi trường cô lập.
4. Sau khi người quản trị xác nhận, cấu hình API và worker production với URL và secret mới rồi đổi driver ghi mới sang `vps`. Theo dõi lỗi upload, đọc, xóa và dung lượng. Nếu cần rollback, đổi driver ghi về kho cũ và giữ cấu hình VPS để đọc các tệp đã ghi lên VPS.

Kế hoạch này giữ nguyên dữ liệu production. Không cấu hình chuyển đổi hoặc xóa tệp trước khi có xác nhận.
