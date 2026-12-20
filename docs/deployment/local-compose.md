# Docker Compose cho demo local

Chạy từ thư mục gốc repository:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 backend worker frontend
```

Mở `http://localhost:3000`; kiểm tra API qua `http://localhost:3000/v1/api/health`. Compose khởi động MongoDB replica set, backend, worker và frontend Nginx. Backend có network alias `api` để khớp upstream của Nginx. MongoDB công bố thành viên `mongo:27017` để backend/worker kết nối được trên mạng Compose; healthcheck chỉ thành công khi primary sẵn sàng.

API và worker dùng cùng cấu hình và volume `private_files` tại `/app/storage/private`. Tệp được giữ khi tạo lại container. Database lưu tại volume `mongo_data`. `docker compose down` dừng/xóa container nhưng giữ volume; không thêm `-v` nếu cần giữ dữ liệu. Việc có volume không thay thế backup.

Nếu cần dữ liệu demo, chỉ seed sau khi đã xác nhận đây là database demo riêng: `docker compose exec backend npm run seed` sẽ xóa và tạo lại dữ liệu ứng dụng. Trước khi seed, đặt `DEFAULT_PASSWORD` duy nhất, dài ít nhất 12 ký tự trong `.env` ở thư mục gốc, rồi tạo lại container backend để nhận cấu hình. Seed sẽ từ chối chạy khi thiếu mật khẩu phù hợp trong chế độ production. Sau seed nên khởi động lại API/worker: `docker compose restart backend worker`. Worker chạy độc lập để xử lý tác vụ email và dọn file; cấu hình SMTP trống không chứng minh đã gửi thư thật.

Các giá trị mặc định chỉ phục vụ demo local. Có thể cấu hình `DEFAULT_PASSWORD`, `JWT_SECRET`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `AUTH_MFA_ENCRYPTION_KEY`, `PAYMENT_CONFIG_ENCRYPTION_KEY` trong `.env` ở thư mục gốc (bị Git ignore). Đây là tệp nội suy cho Compose, khác `ExpressJS/.env` khi chạy Node trực tiếp. Không đưa môi trường demo ra Internet bằng mật khẩu/secret mặc định. Trước deployment thật cần cấu hình TLS, secrets, origin và callback đúng domain. Tài khoản đã seed trước đây vẫn giữ mật khẩu cũ cho đến khi được đổi.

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

Ngày 14/12/2026 đã kiểm chứng Docker Desktop 4.102.0, Engine 29.10.1, Compose v5.8.1, WSL 3.0.5 và Node.js v22.24.0 trong container. Build cả hai image thành công; cả bốn dịch vụ hoạt động. Đăng nhập UI/API, upload/download đúng SHA-256, giữ file sau khi tạo lại API/worker/frontend và tác vụ worker xóa file/metadata/hoàn quota đều đạt. Đây là kiểm tra demo local, chưa phải rollout production hoặc kiểm thử tải.

Lượt chạy dùng project `edumoet-verify` và một override bỏ publish cổng MongoDB vì máy đã có MongoDB ở `127.0.0.1:27017`. Database Docker vẫn truy cập được từ API/worker qua `mongo:27017`. Nếu cần cấu hình tương tự, tạo override riêng:

```yaml
services:
  mongo:
    ports: !reset []
```

Áp dụng bằng `docker compose -p edumoet-verify -f docker-compose.yml -f <override-file> up -d --build` cùng `--env-file` nếu có tệp cấu hình riêng. `!reset` cần Compose hỗ trợ custom YAML tags; đã kiểm tra bằng `docker compose config --quiet` trên v5.8.1. Dùng cùng project, env file và override cho các lệnh start/stop/recreate tiếp theo.

Trong lượt kiểm chứng này, env file sinh riêng và override được giữ tại `%TEMP%\edumoet-docker-setup\verify.env` và `compose-verify.yaml`. Không đưa env file chứa secret vào Git. Script `%TEMP%\edumoet-docker-setup\start-edumoet.ps1` gọi đúng cấu hình này; thư mục Temp có thể được hệ điều hành dọn nên cần lưu env file an toàn nếu dùng lâu dài.
