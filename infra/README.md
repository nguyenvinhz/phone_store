# Vận hành MobiGo

[Website](https://mobigo.duckdns.org) · [Kiểm tra dịch vụ](https://mobigo.duckdns.org/api/health) · [Các lần phát hành](https://github.com/nguyenvinhz/phone_store/actions/workflows/release.yml)

## Môi trường hiện tại

- Vào [AWS Projects](https://settings.aws.com/projects), chọn **MobiGo** trong tài khoản cá nhân, vùng Sydney `ap-southeast-2`. Stack CloudFormation tên `mobigo`. Kiểm tra đúng project trước khi thao tác.
- EC2 ARM `t4g.micro` chạy Java 21, MySQL 8.4 và Caddy. Cổng 80 chuyển sang HTTPS, 443 xử lý web. Ứng dụng và MySQL lắng nghe trên loopback. Không mở SSH hoặc cổng dữ liệu từ Internet.
- Bản ghi IPv4 của `mobigo.duckdns.org` trỏ trực tiếp đến Elastic IP. Khi IP thay đổi, cập nhật IPv4 trong Duck DNS. Cửa hàng chỉ phục vụ tên miền của `MOBIGO_PUBLIC_URL`. Với các tên miền cũ còn chứng chỉ HTTPS, ứng dụng trả HTTP 410 và không chuyển hướng.
- Ứng dụng và cơ sở dữ liệu dùng chung một máy. Dữ liệu MySQL nằm trên đĩa hệ thống mã hóa 12 GiB, chưa có sao lưu tự động. **Không xóa stack hoặc thay máy trước khi sao lưu và thử khôi phục**. Việc thay máy sẽ tạo dữ liệu mẫu mới. Dừng máy ngắt dịch vụ, IP tĩnh và đĩa vẫn có thể tiêu hao tín dụng.
- Xem mức sử dụng tại [Billing](https://settings.aws.com/billing). Dự toán ban đầu khoảng 12–13 USD tín dụng/tháng cho máy chạy liên tục, IP và đĩa. Lưu lượng, CPU vượt hạn mức, lưu trữ bản phát hành và tài nguyên ở các project khác có thể làm tín dụng hết sớm.

## Quản trị và thanh toán

Mở **Systems Manager → Parameter Store → My parameters** trong project MobiGo tại Sydney.

| Tham số | Mục đích |
| --- | --- |
| `/mobigo/initial-password` | SecureString chứa mật khẩu khởi tạo ngẫu nhiên của các tài khoản mẫu trên máy AWS. Chỉ chủ dự án xem. Đăng nhập bằng `admin@mobigo.vn` để quản trị. Đổi mật khẩu riêng trên từng tài khoản và không chia sẻ mật khẩu khởi tạo. |
| `/mobigo/payos` | SecureString chứa đối tượng JSON gồm ba trường `payos.client-id`, `payos.api-key`, `payos.checksum-key` lấy từ kênh **MobiGo**. Chỉ cập nhật khi thay khóa của đúng kênh. Triển khai bản mới để nạp lại. |
| `/mobigo/status` | Bước cài đặt gần nhất của EC2, gồm mã commit khi bản phát hành đã chạy. Không chứa khóa. |

Ba tài khoản nội bộ trên cửa hàng đang hoạt động được lưu trong MySQL cùng với vai trò cố định ở `managed_staff`. Bảng `staff_assignments` xác định quyền còn hiệu lực. Khi sao lưu hoặc khôi phục, giữ cả hai bảng cùng `accounts`. Phát hành lại ứng dụng không tạo tài khoản nội bộ, không đổi mật khẩu và không mở khóa. Mật khẩu khởi tạo của chủ cửa hàng không dùng chung cho nhân viên.

Để bàn giao tài khoản nội bộ, chủ cửa hàng vào **Quản lý cửa hàng → Nhân viên**, khóa để kết thúc quyền của người cũ, mở khóa rồi đặt lại mật khẩu qua **Quên mật khẩu?** bằng email đăng nhập của vị trí đó. Mã chỉ gửi đến hộp thư đã cấu hình trong `MOBIGO_MAIL_OWNER_ADDRESS`. Với nhân viên dùng email cá nhân, thu hồi quyền sẽ giữ nguyên tài khoản mua hàng.

Ứng dụng đăng ký [webhook](https://payos.vn/docs/api/) tại `/api/payos/webhook` khi bản AWS khởi động. payOS kiểm tra bằng dữ liệu mẫu có chữ ký. Trường `webhook` trong `/api/health` phải là `true`. Trang trả về `/payos/return` chỉ đưa người mua về lịch sử đơn. Nếu thông báo chậm, hệ thống kiểm tra trạng thái liên kết qua API. Giữ nguyên các kênh khác.

**Không chuyển tiền thử.** Kênh MobiGo nhận tiền thật. Chỉ dùng đơn mẫu và hủy tại payOS. Chờ dịch vụ đối soát, kiểm tra trạng thái đơn và kho. Các khoản thanh toán một phần, sai số tiền, đến sau khi hết hạn hoặc hoàn trả cần được đối chiếu với giao dịch ngân hàng. Không tự động hoàn tiền.

AWS dùng cọc 10% cho giao tận nơi và giữ máy trả tại quầy cho các điểm đang mở. Chủ cửa hàng thêm điểm nhận có tên, địa chỉ và giờ mở cửa trong **Quản lý cửa hàng → Điểm nhận hàng**. Máy cá nhân mặc định dùng COD. Khi kiểm thử tích hợp, dùng kênh payOS độc lập và cấu hình `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` và `MOBIGO_PUBLIC_URL` HTTPS.

### Email xác thực

systemd đọc cấu hình Gmail từ `/opt/mobigo/mail.env` thuộc `root:root` với quyền `0600`. Truyền cấu hình qua kênh quản trị bí mật. Các biến cần có gồm `MOBIGO_MAIL_USERNAME`, `MOBIGO_MAIL_PASSWORD` (mật khẩu ứng dụng Gmail), `MOBIGO_MAIL_CODE_KEY` (khóa ngẫu nhiên ít nhất 32 byte) và `MOBIGO_MAIL_OWNER_ADDRESS` (hộp thư thật nhận mã của tài khoản quản trị). Khi cấp lại thông tin, khởi động lại dịch vụ và kiểm tra gửi mã từ ứng dụng. Gmail xác thực qua SMTP 587 với STARTTLS. Nhật ký dịch vụ ghi kết quả Gmail tiếp nhận thư theo loại thao tác, không in địa chỉ hoặc mã.

API sức khỏe trả `mail=true` khi ứng dụng có cấu hình gửi. Kiểm tra thêm nhật ký sau khi yêu cầu một mã cho địa chỉ do người kiểm thử sở hữu. Máy phát triển có thể đặt `MOBIGO_MAIL_CAPTURE` và khóa thử để ghi mã vào thư mục thử nghiệm cục bộ. Dùng địa chỉ và dữ liệu thử cho chế độ này.

### Đăng nhập Google tùy chọn

Tạo [OAuth Client ID cho ứng dụng web](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) với nguồn JavaScript `https://mobigo.duckdns.org`. Thêm dòng `MOBIGO_GOOGLE_CLIENT_ID=<Client ID công khai>` vào tệp môi trường hiện có `/opt/mobigo/mail.env`, giữ nguyên cấu hình gửi thư và quyền truy cập. Không cần Client Secret. Sau khi khởi động lại dịch vụ, kiểm tra `GET /api/auth/methods` trả về đúng `clientId` và mở hộp thoại đăng nhập để thử nút Google. Bỏ dòng này và khởi động lại dịch vụ để ẩn nút. Dữ liệu liên kết được giữ nguyên.

## Phát hành qua GitHub

1. Mở pull request để chạy bộ kiểm thử trên MySQL riêng. Sau khi hợp nhất vào `main`, [workflow](../.github/workflows/release.yml) biên dịch lại React và JAR, chạy kiểm thử rồi dùng OIDC để ghi bản phát hành và SHA-256 vào S3 riêng.
2. EC2 kiểm tra bản mới khoảng 45 giây một lần. Máy xác minh SHA-256, lấy thông tin payOS từ Parameter Store, khởi động lại Java và kiểm tra dịch vụ. Thao tác có thể làm mất phiên đăng nhập. Nếu bản mới không lên, máy thử khôi phục JAR trước đó. Trước khi thay đổi lược đồ phải có phương án khôi phục dữ liệu riêng.
3. GitHub kiểm tra HTTPS, mã commit, cấu hình payOS và webhook. Kiểm tra thêm `mail` khi thay thông tin Gmail. Nếu lỗi, đối chiếu `/mobigo/status`, lịch sử Actions và `/api/health`. Có thể hoàn tác thay đổi bằng `git revert` rồi đẩy commit sửa vào `main`.
4. Giới hạn người được đẩy mã vào `main`. Role GitHub chỉ có quyền ghi `releases/*`. Mã được phát hành chạy trên máy chứa dữ liệu ứng dụng và khóa thanh toán.

## Dựng lại trong môi trường trống

Tạo SecureString `/mobigo/payos` bằng khóa của kênh riêng. Dùng [mẫu CloudFormation](mobigo.yml) trong tài khoản có VPC mặc định, chưa có OIDC provider GitHub và chưa có tham số mật khẩu khởi tạo. Kiểm tra `GitHubSubject` khớp chính xác nhánh và [định danh GitHub OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) của kho. Không tạo thêm máy chỉ để cập nhật mã.

Trong GitHub → Settings → Secrets and variables → Actions → Variables, ánh xạ đầu ra của stack theo bảng sau rồi chạy workflow trên `main`.

| GitHub variable | CloudFormation output |
| --- | --- |
| `AWS_REGION` | Region |
| `AWS_RELEASE_BUCKET` | Bucket |
| `MOBIGO_URL` | Site |
| `AWS_DEPLOY_ROLE` | DeployRole |

Workflow chỉ cập nhật ứng dụng. Thay đổi mẫu CloudFormation cần xem trước change set, đặc biệt nếu thay đổi có thể thay thế máy hoặc IP. User data chỉ khởi tạo khi máy được tạo lần đầu.

### Máy đã khởi tạo bằng bản cũ

Nếu máy được dựng từ bản có quyền thư mục `0711`, JDK có thể dừng ngay khi mở `app.jar` và Caddy trả về 502. Kiểm tra nhật ký `mobigo.service` và `mobigo-sync.service`. Khi đã xác định đúng lỗi, chạy [repair-service.sh](repair-service.sh) một lần bằng quyền quản trị trên máy MobiGo thông qua kênh quản trị AWS được ủy quyền. Script đợi lượt đồng bộ hiện tại kết thúc, đặt thư mục về `0750` và JAR về `0640` cho nhóm dịch vụ, khóa các tệp môi trường ở `0600`, cập nhật cách giữ quyền khi hoàn tác và thử lại bản mới nhất. Không in nội dung các tệp môi trường.

Sau khi máy nhận bản mới, kiểm tra `/api/health` qua HTTPS. Đối chiếu mã commit với GitHub và chờ cả `payos` lẫn `webhook` thành `true`. Không dùng chức năng tạo lại máy để cập nhật hai tệp này.

### Địa chỉ Duck DNS trên EC2 Sydney

Máy mới dùng `mobigo.duckdns.org` cho Caddy và `MOBIGO_PUBLIC_URL` ngay từ lần cài đặt đầu. Trỏ Duck DNS về Elastic IP để Caddy cấp chứng chỉ. Biến GitHub `MOBIGO_URL` và URL đăng ký webhook của payOS cần cùng dùng tên miền này.

Máy Sydney đã hoàn tất chuyển đổi từ các tên miền cũ. Kiểm tra trang chủ và API qua HTTPS với tên mới. Yêu cầu qua các tên cũ phải bị từ chối, kể cả yêu cầu tra cứu đơn hoặc gọi API. Bộ đồng bộ kiểm tra mã phát hành qua `http://127.0.0.1:8080/api/health` ngay trên EC2.
