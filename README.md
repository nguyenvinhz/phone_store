# MobiGo

Sàn điện thoại nhiều người bán bằng Spring Boot 4.2, Java 21, Spring JDBC, MySQL 8.4 và React 18. Giao diện tiếng Việt dùng esbuild và Lucide. Spring Boot phục vụ cả React và API cùng nguồn.

## Chạy trên máy này

Từ thư mục có `pom.xml`, chạy lệnh sau trong PowerShell.

```powershell
npm.cmd start
```

Mở [MobiGo trên máy](http://127.0.0.1:8080). Nếu trang đã chạy thì có thể mở ngay. Lần khởi động đầu cần chờ MySQL, quá trình biên dịch và khởi tạo dữ liệu mẫu.

- Dùng Ctrl+C trong terminal chạy ứng dụng để dừng web. Khi không còn bản web hay bài kiểm thử nào sử dụng MySQL, chạy `npm.cmd run db:stop` nếu muốn dừng luôn cơ sở dữ liệu của dự án.
- Dữ liệu ở `.local/data`. Dịch vụ riêng chỉ nghe tại `127.0.0.1`, cổng `33317`. Script không khởi động, dừng hoặc cấu hình lại dịch vụ MySQL cài sẵn của Windows.
- Khi sửa giao diện, dùng `npm.cmd --prefix frontend run dev` ở terminal riêng và tải lại trang. Khi sửa Java, khởi động lại ứng dụng.
- Mật khẩu, dữ liệu, bộ nhớ đệm và kết quả build đều được bỏ qua trong `.gitignore`. Giữ riêng thư mục `.local`.

## Dùng thử các vai trò

| Vai trò | Email mẫu | Nơi thao tác |
| --- | --- | --- |
| Khách hàng | buyer@mobigo.vn | Chọn điện thoại, đặt hàng, theo dõi đơn |
| Người bán An Phát Mobile | shop@mobigo.vn | Tên tài khoản → Quản lý gian hàng, Đơn bán |
| Người bán Minh Khôi Store | store@mobigo.vn | Xem riêng kho và đơn của Minh Khôi |
| Quản trị | admin@mobigo.vn | Tên tài khoản → Quản trị sàn → Mẫu máy, Gian hàng |

Mật khẩu ban đầu dùng chung của bốn tài khoản demo được tạo ngẫu nhiên cho máy này, nằm trong [tệp tài khoản cục bộ](.local/demo.txt) hoặc dòng `mobigo.seed-password` của `.local/settings.properties`. Sau khi đổi mật khẩu, giá trị ban đầu không còn hiệu lực cho tài khoản đó. Người dùng cũng có thể tự đăng ký. Mở các hồ sơ trình duyệt khác nhau để đăng nhập đồng thời.

1. Chọn iPhone 17 Pro Max của An Phát và Galaxy S25 Ultra của Minh Khôi. Thêm cả hai vào giỏ.
2. Đăng nhập khi thanh toán. Dùng `MOBI200` và giao nhanh. Mỗi gian hàng đủ điều kiện giảm 200.000 đồng và thu 50.000 đồng phí giao. Kiểm tra hai số tiền COD trước khi đặt.
3. Đăng nhập vào một gian hàng, vào **Đơn bán**, xác nhận, chuyển sang đang giao và xác nhận đã giao kèm thu COD. Khách có thể hủy đơn còn lại nếu chưa được xác nhận.
4. Trở lại tài khoản khách, tải lại **Đơn hàng**, xem lịch sử, đánh giá hoặc yêu cầu trả hàng. Thử mở gian hàng từ menu tài khoản, duyệt bằng admin rồi đăng nhập lại hoặc tải lại trang của người bán.

Chỉ nhập dữ liệu giả. Giá, màu, ảnh minh họa, thông số và chính sách là dữ liệu mẫu. Ứng dụng không giao hàng, thu hoặc chuyển tiền thật.

## Thiết lập trên máy khác

Cần JDK 21, Node.js 22 trở lên với npm và MySQL Server 8.4 có `mysqld`, `mysql`, `mysqladmin` trong PATH. Dùng tài khoản hệ điều hành thông thường có quyền ghi thư mục dự án. Trên Windows, chạy `node scripts/start.mjs`. Máy mới cần kết nối npm và Maven Central để tải các gói. Maven Wrapper đi kèm. Có thể chạy riêng từng bước sau.

```powershell
node scripts/database.mjs
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run build
.\mvnw.cmd spring-boot:run
```

Trong môi trường hiện tại, terminal không truy cập được registry và bộ nhớ đệm thiếu một số gói của plugin đóng gói Spring Boot. Lệnh `npm.cmd start` dùng kho Maven đã có trong `.local/repository`, lấy classpath từ Maven và chạy trực tiếp lớp `vn.mobigo.MobiGo` bằng Java. Các gói JavaScript có sẵn trong `frontend/node_modules`. Đã kiểm tra đường chạy này. Chưa kiểm chứng việc tải lại toàn bộ phụ thuộc trên máy mới hoặc tạo JAR tự chạy.

Nếu sử dụng MySQL riêng, tạo schema rỗng, cấu hình `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` và `MOBIGO_SEED_PASSWORD` ít nhất 12 ký tự. Build React rồi chạy bằng Maven thay cho script khởi tạo MySQL cục bộ. Lần khởi tạo đầu có tài khoản demo, vì vậy chỉ dùng schema phát triển.

## Kiểm tra lại

```powershell
npm.cmd test
npm.cmd run test:server
```

Lệnh đầu build giao diện và chạy 10 bài JUnit với Spring Boot và MySQL. Lệnh thứ hai mở máy chủ thử tại cổng 8091. Khi máy chủ đã sẵn sàng, mở terminal khác và chạy lệnh dưới đây.

```powershell
npm.cmd run test:browser
```

Bộ thử trình duyệt dùng Chrome và Playwright Core. Máy hiện tại có sẵn gói trong `.local/package`. Trên máy mới, cài bằng `npm.cmd install --no-save playwright-core`. Hai bộ thử sử dụng schema `mobigo_test` riêng. Kịch bản trình duyệt tạo dữ liệu mẫu thực trong schema thử, gồm tài khoản, đơn, đánh giá và gian hàng. Không đặt biến môi trường chuyển nguồn dữ liệu thử sang cơ sở dữ liệu đang dùng.

## Cấu trúc

- `frontend/src` chứa ứng dụng React, danh mục, giỏ hàng, thanh toán, tài khoản và giao diện vận hành.
- `frontend/public` chứa logo và ảnh minh họa được tạo cho dự án, tải tại chỗ.
- `src/main/java/vn/mobigo` chứa tài khoản, phân quyền, danh mục, báo giá, đặt hàng và quản lý đơn.
- `src/main/resources/schema.sql` chứa lược đồ InnoDB và các ràng buộc. Dữ liệu khởi tạo ở `Seed.java`.
- `src/test/java/vn/mobigo/CommerceTest.java` và `scripts/e2e.cjs` là hai bộ kiểm thử.
- [Nghiệp vụ, tham khảo và giới hạn](NGHIEP_VU.md) giải thích luồng xử lý, quy tắc giá, tồn kho và các việc còn lại trước khi bán thật.
