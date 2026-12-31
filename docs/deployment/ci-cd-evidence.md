# Hồ sơ minh chứng CI/CD và Vercel preview

**Minh chứng TC2.6 · Chốt ngày 30/12/2026 · `Develop` tại `367916395bbcfa186df2aa6b1efe3c90b4a9a6c5`**

## 1. Cấu hình và cách đọc kết quả

- [Workflow CI](../../.github/workflows/ci.yml) chạy lint, test và gate coverage của Express, lint/unit test/build React, Playwright trên production build với MongoDB fixture, và build/smoke cho hai image Docker. Workflow chỉ xuất bản image lên GHCR đối với push `main` đủ điều kiện.
- [Workflow CD](../../.github/workflows/cd.yml) tự động triển khai khi CI của sự kiện `push` trên `Develop` hoặc `main` thành công. `Develop` chọn môi trường `preview`, `main` chọn `production`. Backend chạy trước frontend. Hai job có bước smoke check trên endpoint health và các route SPA.
- Cấu hình và quyền truy cập môi trường được mô tả trong [hướng dẫn Vercel](vercel.md). Các URL preview dưới đây yêu cầu đăng nhập Vercel có quyền truy cập dự án. Việc xác nhận deploy dựa trên kết luận các job Actions. Chưa xác minh riêng nội dung phản hồi qua URL preview bằng phiên có quyền.

## 2. Mốc minh chứng sau PR #95

| Sự kiện | Kết quả |
| --- | --- |
| [PR #95](https://github.com/hoangphuc2k5/TLCN_01_DT/pull/95) merge vào `Develop` | Commit `3679163`, 11:25:26 ngày 30/12/2026 theo giờ Việt Nam (04:25:26 UTC). |
| [CI sau merge](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875) | **Pass**, 10 phút 02 giây. Backend, frontend, hai container build và [Playwright E2E](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875/job/163027509418) đều đạt. |
| [CD Vercel](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52680104890) | **Pass**, 1 phút 41 giây. Job xác định đích và cả hai job deploy thành công. |
| [Job backend](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52680104890/job/163031919138) | [Backend preview](https://edumoet-ccl8tbrge-hoangphuc2k5s-projects.vercel.app). Health check của job pass theo URL được cấu hình trong workflow. |
| Frontend | [Frontend preview](https://edumoett-9oekl6pqq-hoangphuc2k5s-projects.vercel.app). Job frontend và smoke check route pass theo URL được cấu hình trong workflow. |

Từ thời điểm ghi merge commit (04:25:26 UTC) đến khi CD hoàn tất (khoảng 04:37:13 UTC, tính từ giờ bắt đầu 04:35:32 và thời lượng GitHub hiển thị) là **khoảng 11 phút 47 giây**. Đây là thời gian đo cho một lần merge và deploy preview.

## 3. Lịch sử CI/CD trong cửa sổ đối chiếu

Phạm vi từ 25/12/2026 00:00 UTC đến khi chốt ngày 30/12/2026. Lấy các run CI theo bộ lọc [`Develop`, sự kiện `push`](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/workflows/ci.yml?query=branch%3ADevelop+event%3Apush). Ghép lượt [CD](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/workflows/cd.yml) được kích hoạt ngay sau khi CI tương ứng kết thúc, kiểm tra trạng thái job deploy. Bảng không tính CI của PR, nhánh khác, deploy thủ công hay deploy production từ `main`.

| Bắt đầu CI (UTC) | Commit trên Develop | CI | CD preview |
| --- | --- | --- | --- |
| 25/12 03:43:38 | `946011a` | [Fail](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51719055317) | [Bỏ qua vì CI fail](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51720088696) |
| 25/12 04:04:09 | `1298cec` | [Pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51721538182) | [Fail ở job backend](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51722752280) |
| 25/12 04:51:09 | `60c8e83` | [Pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51727398971) | [Backend và frontend pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51728435624) |
| 25/12 05:04:24 | `943389b` | [Pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51729008478) | [Backend và frontend pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51730084764) |
| 26/12 18:38:10 | `c1567d2` | [Pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51991098786) | [Backend và frontend pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/51992144953) |
| 29/12 13:54:46 | `66562d7` | [Fail ở Playwright](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52535358959) | [Bỏ qua vì CI fail](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52536878601) |
| 30/12 04:25:29 | `3679163` | [Pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52678776875) | [Backend và frontend pass](https://github.com/hoangphuc2k5/TLCN_01_DT/actions/runs/52680104890) |

Trong cửa sổ đã ghi, **5/7 CI pass (71,4%)**, **4 lượt preview tự động deploy thành công**. Hai lượt CD bị bỏ qua và một lượt CD fail không tính là triển khai thành công. Các số này chỉ phản ánh cửa sổ đã kiểm tra, chưa đủ để kết luận tỷ lệ xanh, số lượt deploy hay mức rubric cho toàn kỳ. Báo cáo chưa có minh chứng diễn tập rollback hoặc hệ thống cảnh báo sau triển khai cho baseline này.
