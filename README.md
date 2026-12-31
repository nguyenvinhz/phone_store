# MobiGo

Cửa hàng điện thoại do chủ cửa hàng trực tiếp quản lý, dùng Spring Boot 4.2, Java 21, Spring JDBC, MySQL 8.4 và React 18. Giao diện tiếng Việt dùng esbuild và Lucide. Spring Boot phục vụ cả React và API cùng nguồn.

## Bán hàng trên AWS

- [Mở MobiGo](https://mobigo.duckdns.org) · [Hướng dẫn triển khai và vận hành](infra/README.md)
- AWS dùng một kho bán hàng cho nhận tại quầy và giao tận nơi. Số dư mở bán được ghi một lần vào `offers.stock`. Trong **Đơn bán**, bốn đơn nội bộ giữ mỗi đơn một máy để kiểm tra. Chúng có giá trị bằng 0 và không được tính vào doanh thu.
- Vào **Quản lý cửa hàng → Kho hàng** để đối chiếu giá và tồn đầu kỳ. Số lượng khởi tạo chưa được kiểm đếm. Đơn giao có máy thuộc nhóm này chỉ mở cọc sau khi nhân viên xác nhận đủ máy. Nhập cả giá và tồn thực qua Excel hoặc xác nhận từng phiên bản để đơn mới có thể cọc ngay. Hãy trừ các máy đang được giữ khi nhập tồn.
- Vào **Điểm nhận hàng** để khai báo địa chỉ thực tế và giờ làm việc. Chỉ bật nhận máy tại quầy có thể bàn giao. Có thể bán giao tận nhà khi chưa có quầy nhận.
- Trong **Thông tin và mở bán**, kiểm tra tên người bán, thông tin liên hệ công khai, bảo hành và điều kiện giao nhận. Bật nhận đơn khi đã kiểm tra xong. Bỏ chọn và lưu để dừng nhận đơn mới. Các giao dịch đang xử lý vẫn cần đối soát.
- payOS có thể nhận tiền thật. Chủ cửa hàng chịu trách nhiệm điều phối giao nhận, thực hiện hoàn tiền và phát hành hóa đơn qua nhà cung cấp. Không đánh dấu hoàn tiền trước khi đã thực hiện giao dịch.
- Trước khi mở bán, kiểm tra quyền sử dụng ảnh, hồ sơ kinh doanh, chính sách dữ liệu, cấu hình thanh toán và bản sao lưu có thể khôi phục. Chỉ chạy kiểm thử tạo đơn trên cơ sở dữ liệu tách biệt.
- Mặc định chạy tại máy chỉ có COD. Để bật thêm payOS cần cấu hình máy chủ riêng theo hướng dẫn vận hành. Đừng trỏ kênh đang phục vụ AWS về máy cá nhân.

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

## Đăng nhập

Đăng nhập bằng email và mật khẩu MobiGo. Mã xác thực email chỉ dùng khi đăng ký, tạo, đổi hoặc đặt lại mật khẩu.

Để bật thêm Google, tạo [OAuth Client ID loại Web application](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Trong **Authorized JavaScript origins**, thêm `https://mobigo.duckdns.org` cho AWS. Khi chạy thử cục bộ, thêm `http://localhost` và `http://localhost:8080`, rồi mở ứng dụng bằng đúng địa chỉ này.

Đặt biến môi trường `MOBIGO_GOOGLE_CLIENT_ID` cho máy chủ hoặc thêm `mobigo.google.client-id=<Client ID>` vào `.local/settings.properties` trên máy cá nhân. Khởi động lại ứng dụng. Chỉ cần Client ID công khai có đuôi `.apps.googleusercontent.com`. Khi chưa cấu hình, MobiGo ẩn nút Google và không tải thư viện Google trên trình duyệt.

Nếu địa chỉ Google đã có tài khoản MobiGo, hãy nhập mật khẩu hiện tại để liên kết. Tài khoản mới tạo từ Google có thể tạo mật khẩu trong **Tài khoản của tôi** bằng mã gửi qua email. Gỡ liên kết yêu cầu mật khẩu và đăng xuất các phiên khác.

## Dùng thử các vai trò

| Vai trò | Email mẫu | Nơi thao tác |
| --- | --- | --- |
| Khách hàng | buyer@mobigo.vn | Chọn điện thoại, đặt hàng, theo dõi đơn |
| Chủ cửa hàng | admin@mobigo.vn | Tên tài khoản → Tổng quan, Kho hàng, Mẫu máy, Đơn bán |

Mật khẩu ban đầu dùng chung của hai tài khoản demo được tạo ngẫu nhiên cho máy này, nằm trong [tệp tài khoản cục bộ](.local/demo.txt) hoặc dòng `mobigo.seed-password` của `.local/settings.properties`. Sau khi đổi mật khẩu, giá trị ban đầu không còn hiệu lực cho tài khoản đó. Người dùng cũng có thể tự đăng ký. Mở các hồ sơ trình duyệt khác nhau để đăng nhập đồng thời.

1. Chọn màu trên thẻ iPhone 17 Pro Max hoặc mở **Xem nhanh** để đổi dung lượng. Xem giá và tình trạng còn hàng rồi thêm máy vào giỏ. Thêm một chiếc Galaxy S25 Ultra.
2. Trong giỏ, chọn các máy muốn mua và áp dụng `MOBI200`. Đăng nhập khi thanh toán, chọn giao nhanh. Nếu chọn cả hai máy, kiểm tra một đơn có hai sản phẩm, một lần giảm 200.000 đồng và 50.000 đồng phí giao. Máy bỏ chọn vẫn còn trong giỏ sau khi đặt.
3. Đăng nhập tài khoản chủ cửa hàng. Vào **Kho hàng → Máy đang giữ**, bấm số máy đang giữ của một phiên bản để kiểm tra các đơn liên quan. Trong **Đơn bán**, chọn **Cần xử lý** để xác nhận, giao hàng và ghi nhận thu COD. Dùng **Ghi chú** nếu cần bàn giao cho ca sau.
4. Trở lại tài khoản khách để xem lịch sử, đánh giá hoặc yêu cầu trả hàng. Hãy dùng một đơn COD mới chưa xác nhận để thử hủy.

Để điều chỉnh tồn, chọn **Kho hàng → Nhập / xuất** trên dòng phiên bản. Nhập số máy thay đổi và lý do, kiểm tra số dư mới trước khi lưu. File Excel dùng số dư cuối. Máy đang giữ đã được trừ khỏi tồn bán. Xem [quy trình kiểm kho và phân quyền](NGHIEP_VU.md#quản-lý-kho-đơn-bán-và-phân-quyền).

Để thử nhận tại quầy, chọn **Nhận tại cửa hàng** khi thanh toán, tìm điểm nhận theo tên hoặc địa chỉ rồi đặt đơn. Phiếu xác nhận có mã đơn, hạn chuẩn bị và tổng tiền. Chọn **Theo dõi đơn hàng** để xem riêng đơn vừa đặt. Trong **Đơn bán**, lọc **Giữ tại quầy · Gần hết hạn trước**, xác nhận đơn rồi báo sẵn sàng nhận. Kiểm tra hạn nhận mới trong tài khoản khách và đối chiếu số tiền trên màn hình bàn giao của nhân viên.

Giá, màu, ảnh minh họa, thông số và chính sách là dữ liệu mẫu. Mật khẩu trong `.local` chỉ áp dụng trên máy cá nhân.

### Xem báo cáo quản trị

Chủ cửa hàng chọn **Tổng quan** trong menu tài khoản hoặc thanh điều hướng quản trị (`#overview`). Chọn **Theo ngày** để xem một tháng, **Theo tháng** để xem một năm. Bấm chỉ số doanh thu, đơn đặt hoặc tồn kho để đổi biểu đồ. Chọn một cột để xem số liệu của kỳ đó và **Xem từng ngày** để mở tháng tương ứng. **Xuất CSV** tải toàn bộ kỳ đang xem.

Xem [quy tắc ghi nhận doanh thu và số dư kho](NGHIEP_VU.md#tổng-quan-kinh-doanh).

## Thiết lập trên máy khác

Cần JDK 21, Node.js 22 trở lên với npm và MySQL Server 8.4 có `mysqld`, `mysql`, `mysqladmin` trong PATH. Dùng tài khoản hệ điều hành thông thường có quyền ghi thư mục dự án. Trên Windows, chạy `node scripts/start.mjs`. Máy mới cần kết nối npm và Maven Central để tải các gói. Maven Wrapper đi kèm. Có thể chạy riêng từng bước sau.

```powershell
node scripts/database.mjs
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run build
.\mvnw.cmd spring-boot:run
```

Để tạo JAR, build React rồi chạy `.\mvnw.cmd -B verify` với MySQL thử nghiệm đã sẵn sàng. Thêm đối số `"-Dmaven.repo.local=.local/repository"` nếu muốn dùng bộ nhớ đệm trong dự án. Chạy JAR bằng `java -jar target/mobigo-1.0.0.jar`.

Nếu sử dụng MySQL riêng, tạo schema rỗng, cấu hình `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` và `MOBIGO_SEED_PASSWORD` ít nhất 12 ký tự. Build React rồi chạy bằng Maven thay cho script khởi tạo MySQL cục bộ. Dùng schema phát triển tách biệt cho cấu hình mặc định. Máy chủ AWS không tạo tài khoản người mua mẫu hoặc điểm nhận mẫu.

## Kho và kết nối vận chuyển

- Mở **Kho hàng → Tồn từng kho** để tra từng điểm, ghi nhận bàn giao và tra lịch sử. Đơn mua và phiếu điều chuyển dùng cùng số phiên bản kho để tránh ghi đè. Quầy vật lý phải được mở ở **Điểm nhận hàng**. Mở **Gợi ý nhập hàng** để ước lượng theo 28 ngày trọn vẹn gần nhất.
- Nếu hai bên đã bàn giao, chọn **Đã nhận đủ**. Nếu máy còn trên đường, chọn **Gửi đi** để ngừng bán số máy vừa xuất. Trong **Ghi nhận máy**, xác nhận từng phần thực nhận hoặc ghi lý do khi máy về kho gửi. Tồn chốt ngày chỉ bao gồm máy còn bán tại các kho. Gợi ý nhập tính thêm máy đang chuyển để tránh đặt mua trùng.
- Máy hư hỏng hoặc thất lạc khi chuyển kho được ghi qua **Báo sự cố**. Chỉ chủ cửa hàng được xử lý, chọn nhập lại máy đạt kiểm tra hoặc ghi nhận tổn thất. Có thể xử lý từng phần. Mở **Lịch sử điều chuyển** và tra mã phiếu để xem lại các lần nhận và xử lý, kể cả phiếu cũ ngoài danh sách 30 phiếu.
- Khai báo biến môi trường riêng của máy chủ theo hợp đồng của cửa hàng. [GHN](https://developer.ghn.vn/vi/docs/order/info) cần `MOBIGO_GHN_TOKEN` và `MOBIGO_GHN_SHOP_ID`. [GHTK](https://api.ghtk.vn/docs/submit-order/tracking-status/) cần `MOBIGO_GHTK_TOKEN` và `MOBIGO_GHTK_SOURCE` (mã đối tác). Không đưa bí mật vào mã nguồn hoặc giao diện. Khởi động lại dịch vụ khi đổi cấu hình.
- Trong **Đơn bán → Bắt đầu giao**, chọn đối tác, nhập GHN hoặc GHTK cùng mã vận đơn do hãng cấp. Tra cứu qua HTTPS khi nhấn **Đồng bộ vận đơn** hoặc theo đợt mỗi 5 phút. MobiGo chỉ đọc trạng thái, không tạo vận đơn hoặc chốt thu tiền thay nhân viên. Không cấu hình thì vẫn ghi nhận và đối soát thủ công.
- Khi chạy `npm run test:server`, mở cửa sổ lệnh khác và dùng `npm run test:branches` để kiểm tra điều chuyển, gợi ý và giao diện trên dữ liệu thử cục bộ.

## Kiểm tra lại

```powershell
npm.cmd test
npm.cmd run test:server
```

Lệnh đầu build giao diện và chạy các bài JUnit với Spring Boot và MySQL, bao gồm kiểm tra chữ ký và đối soát payOS bằng dữ liệu giả. Lệnh thứ hai mở máy chủ thử tại cổng 8091. Khi máy chủ đã sẵn sàng, mở terminal khác và chạy lệnh dưới đây.

```powershell
npm.cmd run test:browser
npm.cmd run test:fulfillment
npm.cmd run test:overview
```

Lệnh `test:browser` kiểm tra đăng nhập bằng mật khẩu và mô phỏng phản hồi Google trong trình duyệt thử. Để kiểm tra riêng phần đăng nhập, dùng `node scripts/verify-signin.cjs` khi máy chủ thử đang chạy.

Lệnh `test:fulfillment` đăng nhập bằng năm vai trò và mở hai phiên khách hàng độc lập để kiểm tra đồng bộ đơn, tồn kho, hóa đơn, trả góp, bảo hành và thu hồi quyền. Máy chủ `test:server` ghi mã xác thực vào `.local/mail-capture` và tắt payOS. Các thao tác giao hàng và đối soát đều dùng dữ liệu thử.

Bộ thử trình duyệt dùng Chrome và Playwright Core. Máy hiện tại có sẵn gói trong `.local/package`. Trên máy mới, cài bằng `npm.cmd install --no-save playwright-core`. Hai bộ thử sử dụng schema `mobigo_test` riêng. Kịch bản trình duyệt tạo dữ liệu mẫu thực trong schema thử, gồm tài khoản, đơn, đánh giá và phiên bản máy. Không đặt biến môi trường chuyển nguồn dữ liệu thử sang cơ sở dữ liệu đang dùng.

Để thử giao diện phát hành, dùng một schema riêng với máy chủ cục bộ tại `127.0.0.1:8092`, `MOBIGO_LIVE=true`, `MOBIGO_DELIVERY_DEPOSIT_PERCENT=10`, lưu mã thử tại `.local/mail-capture` và không cấu hình SMTP, payOS hay `MOBIGO_REVISION`. Chạy `node scripts/verify-release.cjs`. Chỉ để kiểm tra các luồng cũ trên một schema trống khác, đặt thêm `MOBIGO_RELEASE_CATALOG=false` rồi chạy lần lượt `node scripts/verify-sample-store.cjs` và `node scripts/verify-sample-services.cjs`.

## Cấu trúc

- `frontend/src` chứa ứng dụng React, danh mục, giỏ hàng, thanh toán, tài khoản và giao diện vận hành.
- `frontend/src/variants.jsx` dùng chung cho các màn hình chọn phiên bản. `frontend/src/pickup.jsx` chứa phần tìm điểm nhận và hiển thị hạn giữ máy.
- `frontend/public` chứa logo và ảnh minh họa được tạo cho dự án, tải tại chỗ.
- Khi chạy `npm run build`, `frontend/phone-previews.mjs` dùng Sharp tạo ảnh WebP cho từng màu của danh mục mẫu vào `frontend/dist/finishes`. Bảng màu trong `frontend/src/finishes.mjs` dùng chung cho ảnh mô phỏng và nút chọn màu. Chạy lại build khi thay ảnh nguồn, bảng màu hoặc dữ liệu mẫu.
- Với điện thoại mới hoặc khi có ảnh thực tế, vào **Quản lý cửa hàng → Kho hàng**, bấm biểu tượng máy ảnh ở dòng phiên bản rồi lưu đường dẫn ảnh HTTPS công khai. Ảnh này được ưu tiên trên tất cả dung lượng cùng mẫu và màu.
- Phông Inter hỗ trợ tiếng Việt được đóng gói cùng giao diện bằng `@fontsource-variable/inter`. Giấy phép có trong `frontend/dist/inter-license.txt` sau khi build. `coupon.svg` minh họa ưu đãi trên trang chủ.
- `store-hero.webp` và `phone-grid.webp` dùng ảnh minh họa tạo bằng ImageGen, với hai yêu cầu tương ứng là ảnh quảng bá điện thoại xanh indigo trên nền xanh đậm và lưới ảnh mặt trước, mặt sau của 12 điện thoại trên nền trắng.
- `trade-in.webp` là ảnh ImageGen dạng studio chụp hai điện thoại cũ và mới trên nền xanh tím, có vệt sáng hình vòng để minh họa việc đổi thiết bị.
- `hero-phones.webp` dùng ImageGen tách hai điện thoại xanh từ ảnh banner gốc, giữ bố cục và màu thân máy trên nền trong suốt để tạo chuyển động riêng.
- `hero-galaxy-s25-ultra.webp`, `hero-iphone-17-pro-max.webp` và `hero-iphone-17.webp` dùng ImageGen tách nền ba cụm máy ở hàng đầu của lưới ảnh sản phẩm. Mỗi tệp giữ màu và bố cục máy gốc trên nền trong suốt để lớp nền banner đứng yên khi ảnh máy chuyển động.
- `src/main/java/vn/mobigo` chứa tài khoản, phân quyền, danh mục, báo giá, đặt hàng và quản lý đơn.
- `src/main/resources/schema.sql` chứa lược đồ InnoDB và các ràng buộc. Dữ liệu khởi tạo ở `Seed.java`.
- `src/test/java/vn/mobigo/CommerceTest.java` kiểm thử nghiệp vụ với MySQL. Các kịch bản `scripts/e2e.cjs`, `scripts/verify-fulfillment.cjs`, `scripts/verify-sample-store.cjs` và `scripts/verify-live-store.cjs` kiểm tra trình duyệt theo từng chế độ bán hàng.
- [Nghiệp vụ, tham khảo và giới hạn](NGHIEP_VU.md) giải thích luồng xử lý, quy tắc giá, tồn kho và các việc còn lại trước khi bán thật.
