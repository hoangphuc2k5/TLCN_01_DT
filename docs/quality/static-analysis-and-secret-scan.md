# Báo cáo phân tích mã và quét secret

**Minh chứng TC2.4 · Đo ngày 30/12/2026 · `Develop` tại `367916395bbcfa186df2aa6b1efe3c90b4a9a6c5`**

## 1. Kết quả phân tích mã

Phép đo chạy trên Windows với Node.js 22.24.0. Quy tắc lint theo cấu hình hiện hành của hai ứng dụng và [coding convention](../engineering/code-quality.md).

| Phép đo | Phạm vi | Kết quả |
| --- | --- | --- |
| ESLint 10.17.0 backend | `ExpressJS/src` theo lệnh lint của repo | 477 tệp, 0 lỗi, 0 cảnh báo, exit 0 |
| ESLint 10.17.0 frontend | `ReactJS/src`, `e2e`, `tests` và hai script audit theo lệnh lint của repo | 202 tệp, 0 lỗi, 0 cảnh báo, exit 0 |
| Trùng lặp dòng với jscpd 4.0.8 | JS/JSX trong `ExpressJS/src` và `ReactJS/src`, bỏ thư mục test, `node_modules` và `dist` | **862 / 44.032 dòng đo, 1,96%**, 77 cặp đoạn trùng. Báo cáo có 543 đường dẫn nguồn duy nhất và 647 mục theo định dạng vì jscpd có thể tách nhiều định dạng từ một tệp JSX. |
| Độ phức tạp cyclomatic với ESLint, ngưỡng tham chiếu 15 | Backend và frontend `src`, bỏ thư mục test | Backend có 67 cảnh báo trên 398 tệp. Frontend có 64 cảnh báo trên 149 tệp. Đây là lượt đo riêng với quy tắc `complexity`, không thay đổi gate lint CI. |

Một số điểm có độ phức tạp cao để đưa vào hàng đợi bảo trì là [xử lý bản chụp backup](../../ExpressJS/src/utils/common/backup/backup-snapshot.util.js) (65), [dịch vụ thi](../../ExpressJS/src/services/common/academics/exam.service.js) (45), [trang thi](../../ReactJS/src/features/exams/ExamsPage.jsx) (79) và [trang bài tập](../../ReactJS/src/features/assignments/AssignmentsPage.jsx) (61). Số trong ngoặc là điểm độ phức tạp cao nhất mà công cụ ghi nhận trong các tệp được nêu. Báo cáo chưa có hệ phân loại Blocker/Critical của SonarQube. Kết quả lint 0 lỗi chỉ áp dụng cho bộ quy tắc ESLint đã chạy.

## 2. Kết quả quét secret

Gitleaks 8.30.1 chạy cục bộ với luật mặc định và `--redact=100`. Gói Windows x64 đã được đối chiếu SHA-256 với checksums của [release chính thức](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1). Hồ sơ chỉ ghi số lượng và kết quả đối chiếu.

| Phạm vi | Kết quả máy quét | Kết quả đối chiếu |
| --- | --- | --- |
| Snapshot `3679163` xuất bằng `git archive` | Tree có 938 tệp Git theo dõi. Gitleaks báo 11 vị trí, cùng luật `generic-api-key`, exit 1. | 11/11 là checksum tệp nguồn. Không xác nhận secret thật trong các cảnh báo. |
| Lịch sử từ `3679163` theo `gitleaks git` | 404 commit reachable theo Git. Gitleaks báo đã quét 277 commit theo các diff nó xử lý và báo 11 vị trí, cùng luật `generic-api-key`, exit 1. | Cùng 11 vị trí đã xuất hiện trong commit `be501dd`. Không cộng hai lượt quét thành 22 phát hiện riêng. |

Cả 11 vị trí thuộc `businessScope.filesSha256` trong [metadata báo cáo coverage](business-coverage-100-validation.json). Đã tính lại SHA-256 của từng tệp JS ở commit đo coverage `c948565`, đối chiếu cả LF và CRLF vì phép đo lịch sử chạy trên Windows. **11/11 giá trị khớp.** Giữ nguyên luật mặc định và kết quả thô của công cụ, phân loại 11 cảnh báo là nhận diện nhầm có bằng chứng.

Kết luận chỉ áp dụng cho tệp theo dõi ở snapshot và diff Git trong phạm vi trên. Các tệp `.env` bị ignore, secret ở GitHub/Vercel, nhánh ngoài phạm vi và nội dung nhị phân hoặc bên trong tệp nén chưa được xác minh. Kết quả không chứng minh không có secret ngoài phạm vi hoặc ngoài khả năng nhận diện của bộ luật.

## 3. Cách tái lập

Từ checkout sạch ở SHA đã ghi, dùng Node 22, Git, [jscpd](https://jscpd.dev/reference/config-file) và [Gitleaks](https://github.com/gitleaks/gitleaks). Ghi báo cáo chi tiết vào thư mục tạm ngoài repo.

```text
# Chạy lần lượt trong ExpressJS và ReactJS
npm ci
npm run lint
npx eslint src --ignore-pattern "**/tests/**" --rule "complexity: [warn, 15]" --format json

# Chạy ở root repo
npm exec --yes --package=jscpd@4.0.8 -- jscpd ExpressJS/src ReactJS/src --format javascript,jsx --ignore "**/tests/**,**/node_modules/**,**/dist/**" --min-lines 5 --min-tokens 50 --mode mild --reporters json --output <thu-muc-tam>
git archive --format=zip --output=<thu-muc-tam>/source.zip 3679163
# Giải nén source.zip vào thư mục trống trước khi quét snapshot
gitleaks dir <thu-muc-snapshot> --redact=100 --report-format=json --report-path=<thu-muc-tam>/snapshot.json
gitleaks git . --log-opts=367916395bbcfa186df2aa6b1efe3c90b4a9a6c5 --redact=100 --report-format=json --report-path=<thu-muc-tam>/history.json
```

Phép đo này thực hiện theo đợt để lập hồ sơ. [CI hiện hành](../../.github/workflows/ci.yml) có gate ESLint, còn jscpd và Gitleaks chưa được cấu hình thành gate tự động trong workflow đó.
