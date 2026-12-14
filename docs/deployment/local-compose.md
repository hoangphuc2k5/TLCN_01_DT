# Docker Compose cho demo local

Chạy từ thư mục gốc repository:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 backend worker frontend
```

Mở `http://localhost:3000`; kiểm tra API qua `http://localhost:3000/v1/api/health`. Compose khởi động MongoDB replica set, backend, worker và frontend Nginx. Backend có network alias `api` để khớp upstream của Nginx. MongoDB công bố thành viên `mongo:27017` để backend/worker kết nối được trên mạng Compose; healthcheck chỉ thành công khi primary sẵn sàng.

API và worker dùng cùng cấu hình và volume `private_files` tại `/app/storage/private`. Tệp được giữ khi tạo lại container. Database lưu tại volume `mongo_data`. `docker compose down` dừng/xóa container nhưng giữ volume; không thêm `-v` nếu cần giữ dữ liệu. Việc có volume không thay thế backup.

Nếu cần dữ liệu demo, chỉ seed sau khi đã xác nhận đây là database demo riêng: `docker compose exec backend npm run seed` sẽ xóa và tạo lại dữ liệu ứng dụng. Sau seed nên khởi động lại API/worker: `docker compose restart backend worker`. Worker chạy độc lập để xử lý tác vụ email và dọn file; cấu hình SMTP trống không chứng minh đã gửi thư thật.

Các giá trị mặc định chỉ phục vụ demo local. Có thể cấu hình `JWT_SECRET`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `AUTH_MFA_ENCRYPTION_KEY`, `PAYMENT_CONFIG_ENCRYPTION_KEY` trong `.env` ở thư mục gốc (bị Git ignore). Đây là tệp nội suy cho Compose, khác `ExpressJS/.env` khi chạy Node trực tiếp. Không đưa môi trường demo ra Internet bằng mật khẩu/secret mặc định. Trước deployment thật cần cấu hình TLS, secrets, origin và callback đúng domain.

## Volume MongoDB được tạo bằng cấu hình cũ

Volume đã khởi tạo replica set với `127.0.0.1:27017` vẫn giữ địa chỉ cũ sau khi đổi Compose. Trước tiên kiểm tra:

```powershell
docker compose exec mongo mongosh --quiet --eval 'rs.conf()'
```

Nếu xác nhận đây là replica set demo **một thành viên** với host cũ, có thể sửa địa chỉ mà không xóa dữ liệu:

```powershell
docker compose exec mongo mongosh --quiet --eval 'var cfg = rs.conf(); if (cfg.members.length !== 1 || cfg.members[0].host !== "127.0.0.1:27017") { throw new Error("Unexpected replica set configuration"); } cfg.members[0].host = "mongo:27017"; rs.reconfig(cfg);'
docker compose up -d
```

Với cấu hình nhiều thành viên hoặc địa chỉ khác, dùng quy trình vận hành tương ứng; không tự reconfigure hoặc xóa volume. Nếu client Node chạy ngoài Docker muốn dùng database này, URI local cần `directConnection=true` vì DNS `mongo` chỉ tồn tại trong mạng Compose, ví dụ `mongodb://localhost:27017/school_management?replicaSet=rs0&directConnection=true`.

## Giới hạn kiểm chứng

Ngày 14/12/2026, máy thực hiện sửa cấu hình không có Docker CLI/daemon nên chưa chạy được `docker compose up`, build image hoặc kiểm tra upload/worker qua container. Cấu hình được kiểm tra tĩnh và YAML; các test ứng dụng dùng MongoDB tạm bên ngoài Docker. Chỉ xác nhận deployment hoạt động sau khi thực hiện các lệnh trên trên máy có Docker, kiểm tra upload/download và tạo tác vụ cho worker xử lý.
