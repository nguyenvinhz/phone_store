# Quy trình nghiệp vụ MobiGo

## Mở bán và kiểm kho

MobiGo trừ chung một kho bán khi giữ máy tại quầy hoặc đặt giao tại nhà. Chủ cửa hàng có thể tạm ngừng nhận đơn từ trang quản lý. Giá và tồn đầu kỳ được khởi tạo một lần. Các lần triển khai tiếp theo giữ nguyên số dư và trạng thái cửa hàng. Đơn đã nhận vẫn cần được xử lý và đối soát khi ngừng nhận đơn mới.

Khi tạm ngừng nhận đơn, hệ thống vẫn xử lý đơn đã tạo và đối soát các khoản thanh toán đang chờ. Không tạo liên kết thanh toán cho đơn từ giai đoạn thử nghiệm. Hủy đơn cũ không làm tăng kho đã kiểm. Không xóa lịch sử giao dịch. Chủ cửa hàng đối chiếu thủ công mọi khoản đã nhận trước thời điểm chuyển đổi.

Kiểm tra luồng mở bán bằng `node scripts/verify-live-store.cjs` trên máy cục bộ cổng 8092 với schema mới, `MOBIGO_LIVE=true`, mức cọc 10%, mã xác thực ghi vào `.local/mail-capture` và không cấu hình payOS thật.

## Tham chiếu quy trình bán lẻ

| Luồng công khai tham khảo | Cách vận hành tại MobiGo |
| --- | --- |
| Chọn giao tận nơi hoặc nhận tại cửa hàng. [Hướng dẫn mua hàng CellphoneS](https://cellphones.com.vn/huong-dan-mua-hang-online) | Khách đến nhận thì giữ máy miễn phí và trả tại quầy. Khách giao tận nơi đặt cọc qua payOS rồi thanh toán số dư khi nhận. |
| Chọn tình trạng máy, xem giá dự kiến, kiểm tra máy và chốt giá thu. [Thu cũ đổi mới CellphoneS](https://cellphones.com.vn/thu-cu-doi-moi) | Chủ cửa hàng lưu riêng hai mức giá. Khách xác nhận mức chốt trước khi hai bên bàn giao và đối soát. |
| Tra cứu và xử lý bảo hành theo IMEI hoặc số sê-ri. [Tra cứu bảo hành CellphoneS](https://cellphones.com.vn/kiem-tra-thoi-han-bao-hanh) | Khách mở hồ sơ từ sản phẩm đã nhận và tra cứu trong tài khoản. Chủ cửa hàng xác minh máy và ghi lại từng bước tiếp nhận, kiểm tra và trả máy. |

MobiGo áp dụng điều kiện mua hàng, giữ máy và đặt cọc của cửa hàng. Địa chỉ duy nhất của cửa hàng là [mobigo.duckdns.org](https://mobigo.duckdns.org). Các tên miền cũ đã ngừng phục vụ.

## Cửa hàng và phân quyền

MobiGo bán điện thoại trực tiếp. Chủ cửa hàng quản lý danh mục, giá, kho, đơn hàng và đối soát. Khách đăng ký được mua hàng, lưu địa chỉ, đổi mật khẩu, xem đơn của mình, hủy theo điều kiện, yêu cầu trả hàng và đánh giá những máy đã nhận.

Đăng ký, đổi mật khẩu và quên mật khẩu dùng mã email riêng theo thao tác. Mã gồm 8 chữ số, dùng một lần trong 10 phút và hết hiệu lực sau 5 lần nhập sai. Có thể yêu cầu gửi lại sau 60 giây. Đổi mật khẩu trong tài khoản yêu cầu mật khẩu hiện tại nếu đã tạo. Đổi hoặc đặt lại mật khẩu thu hồi các phiên cũ. Phiên đang dùng được giữ nếu khách đổi từ mục tài khoản.

Người dùng đăng nhập bằng email và mật khẩu. Khách hàng có thể dùng Google khi cửa hàng đã cấu hình. Khi khách được cấp quyền nhân viên, họ cần đăng nhập lại bằng mật khẩu để sử dụng quyền mới nếu đang dùng phiên Google.

Trong **Quản lý cửa hàng → Nhân viên**, chủ cửa hàng quản lý hai loại tài khoản.

- **Tài khoản nội bộ** có vai trò cố định là kho hàng, bán hàng hoặc chăm sóc khách hàng. Chỉ chủ cửa hàng được khóa hoặc mở khóa. Khóa tài khoản làm mất hiệu lực các phiên và mật khẩu cũ. Sau khi mở khóa, chọn **Quên mật khẩu?** trên màn hình đăng nhập và nhập email nội bộ. Mã xác thực được gửi tới hộp thư chủ cửa hàng. Cần đặt mật khẩu mới trước khi bàn giao lại.
- **Tài khoản cá nhân** dùng email của nhân viên đã đăng ký. Chủ cửa hàng có thể đổi nhiệm vụ hoặc thu hồi quyền. Khi thu hồi, người dùng vẫn đăng nhập được với quyền khách hàng và tự quản lý mật khẩu.

Chủ cửa hàng giữ quyền quản trị duy nhất. Nhân viên kho thao tác nhập, xuất, điều chuyển và báo sự cố. Nhân viên bán hàng xử lý đơn và giao nhận. Nhân viên chăm sóc khách hàng xử lý bảo hành. Cả ba đều không thể phân quyền hoặc xem tổng quan doanh thu.

Khi có cấu hình Google, máy chủ [xác minh ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) và mã dùng một lần của phiên, sau đó nhận diện theo định danh Google `sub`. Chỉ tự tạo khách hàng với email đã xác minh do Gmail hoặc Google Workspace quản lý. Địa chỉ khác cần đăng ký MobiGo trước. Nếu đã có tài khoản, khách xác nhận mật khẩu để liên kết trong 5 phút. Mỗi tài khoản liên kết tối đa một định danh Google. Khách mới từ Google có thể tạo mật khẩu đầu tiên bằng mã email trước khi gỡ liên kết.

| Tác nhân | Thao tác |
| --- | --- |
| Khách vãng lai | Tìm, lọc, so sánh tối đa ba mẫu, thêm vào giỏ và lưu yêu thích trên trình duyệt |
| Khách đã đăng nhập | Đặt hàng, thanh toán và quản lý thông tin cùng đơn mua của chính mình |
| Chủ cửa hàng | Thêm hoặc ẩn mẫu máy, đăng bán phiên bản, chỉnh giá và kho, xử lý đơn bán và xác nhận hoàn tiền bên ngoài |

Chủ cửa hàng có mã 1 và vai trò ADMIN. Nhân viên chỉ được dùng chức năng thuộc vai trò chủ cửa hàng đã cấp. Đăng ký công khai chỉ tạo khách mua hàng. Không có API đăng ký hay duyệt người bán. Hai tài khoản bán hàng mẫu cũ bị chặn đăng nhập. Những tài khoản khác từng có quyền bán chỉ còn quyền mua hàng. Phiên dùng cookie HttpOnly, SameSite=Lax. Thay đổi mật khẩu làm mất hiệu lực phiên cũ ở lần gọi tiếp theo.

Khi cập nhật dữ liệu cũ, mỗi tổ hợp mẫu máy, dung lượng và màu của kho mẫu được chuyển sang kho chủ một lần. Ưu tiên phiên bản đang bán, còn hàng, giá thấp hơn rồi mã nhỏ hơn. Bỏ qua tổ hợp đã có ở kho chủ, kể cả bản đã ẩn. Không cộng tồn kho trùng. Các dòng cũ được giữ để tra cứu lịch sử và đối soát. Giỏ cũ tham chiếu phiên bản đã ngừng bán cần xóa dòng đó rồi chọn lại.

## Danh mục và giỏ

- Một phiên bản được xác định bằng mẫu máy, dung lượng và màu. Cập nhật kho phải khớp số phiên bản hiện tại để tránh ghi đè thay đổi khi vừa bán máy.
- Chủ cửa hàng có thể chỉnh thông số và ảnh của mẫu máy, tìm phiên bản theo tên, màu và dung lượng, lọc phiên bản sắp hết hoặc hết hàng. Ngưỡng sắp hết là từ 1 đến 3 máy. Tên và đơn giá trên đơn đã đặt được lưu theo thời điểm mua.
- Giá hiển thị ưu tiên lựa chọn còn hàng rẻ nhất trong phạm vi lọc. Giá niêm yết không nhỏ hơn giá bán. Tiền dùng số nguyên đồng. Một mẫu có thể tạm hết hàng.
- Khi tìm theo màu và dung lượng, cả hai tiêu chí phải khớp cùng một phiên bản. Gợi ý tìm kiếm, bảng so sánh và liên kết chia sẻ dẫn đến phiên bản tương ứng. Có thể so sánh tối đa ba mẫu và chỉ xem những thông số khác nhau.
- Trên thẻ sản phẩm, các ô màu thuộc cùng dung lượng và thỏa bộ lọc. Chọn màu sẽ đổi ảnh, giá, tồn, liên kết chi tiết và phiên bản dùng cho giỏ, yêu thích, so sánh. Ô gạch chéo là phiên bản chưa thể mua. Màu chỉ mang tính minh họa, tên màu theo danh mục.
- Ảnh riêng dùng chung cho mọi dung lượng của cùng mẫu máy và màu. Trong **Kho hàng**, chủ cửa hàng bấm biểu tượng máy ảnh, nhập đường dẫn HTTPS, kiểm tra ảnh và lưu. Thay hoặc gỡ ảnh không thay đổi giá, số lượng hay trạng thái mở bán. Các đơn cũ giữ nguyên tên và giá khi mua, hiển thị ảnh hiện tại của màu đó.
- Nếu ảnh riêng bị lỗi hoặc chưa được cung cấp, hệ thống ưu tiên ảnh mô phỏng có ghi chú, sau đó mới dùng ảnh chung. Trong **Xem ảnh màu**, khách có thể xem thử rồi đóng để giữ nguyên phiên bản. Chọn màu đã hết hàng chỉ cho phép xem và theo dõi.
- **Xem nhanh**, trang chi tiết và giỏ dùng chung cách chọn phiên bản. Chọn trong **Xem nhanh** cũng cập nhật thẻ máy nếu phiên bản phù hợp với bộ lọc, trừ thẻ yêu thích đã lưu cố định. Khi đổi dung lượng, hệ thống ưu tiên giữ màu cũ nếu còn máy, sau đó chọn màu còn hàng giá thấp nhất. Có thể xem màu đã hết hàng. Mục **Đã xem gần đây** lưu phiên bản cuối khách xem trên trang chi tiết của từng dòng máy.
- Chọn **Chọn thêm máy** để tìm mẫu thứ hai ngay tại trang sản phẩm. Trong bảng so sánh, dùng **Thêm máy** để chọn mẫu thứ ba. Chọn phiên bản khác của cùng mẫu sẽ cập nhật cột hiện có.
- **Yêu thích** lưu từng phiên bản riêng, hiển thị đúng màu, dung lượng, giá và tồn kho theo danh mục hiện tại. Danh sách cũ chỉ có mã dòng máy nên lần đầu mở sẽ lưu phiên bản mặc định đang hiển thị.
- Đăng nhập, đăng ký và quên mật khẩu hiển thị lỗi email bằng tiếng Việt. Khi email trống hoặc sai định dạng, trình duyệt không gửi yêu cầu lấy mã.
- Người mua có thể chọn từng dòng hoặc tất cả trong giỏ. Tạm tính, điều kiện áp mã MOBI200 và hình thức đặt chỉ dựa trên các dòng đã chọn. Giảm giá trong giỏ là dự kiến. Máy chủ xác nhận lại khi báo giá và đặt hàng. **Mua ngay** chỉ mua phiên bản đang xem và giữ nguyên giỏ.
- Chọn ô dung lượng và màu trong giỏ để đổi phiên bản. Giỏ giữ số lượng và lựa chọn mua. Hai dòng trùng phiên bản chỉ gộp khi cùng được chọn hoặc cùng được bỏ chọn và tổng số máy không vượt tồn kho, tối đa 10 máy. Nếu vượt giới hạn, người mua tự điều chỉnh trước khi gộp.
- Trong bước thanh toán, người mua có thể nhập địa chỉ khác cho riêng đơn đang đặt. Chỉ nút **Lưu làm địa chỉ mặc định** mới thay đổi địa chỉ hồ sơ. Tóm tắt hiển thị phí giao, khoản cần trả ngay hoặc cọc sau kiểm hàng và số tiền còn lại khi nhận máy.
- Giỏ, lựa chọn áp mã và danh sách yêu thích lưu riêng theo người dùng trên trình duyệt. Khi đăng nhập giữa bước đặt hàng, các máy có sẵn trong tài khoản được giữ ngoài lựa chọn mua của khách. Nếu cùng phiên bản được chọn đã có trong giỏ tài khoản, khách quay lại giỏ để kiểm tra số lượng sau khi gộp. Chưa đồng bộ giữa thiết bị.
- Mua lại từ lịch sử thêm những phiên bản còn hàng theo giá và giới hạn kho hiện tại. Người mua xem số lượng thêm được trong giỏ trước khi đặt đơn. Khi giá hoặc tồn thay đổi trong lúc thanh toán, khách có thể cập nhật báo giá ngay trên trang và giữ thông tin giao hàng đã nhập.
- Sau khi cập nhật, nếu đơn giá thay đổi, khách xem giá cũ và giá mới rồi chọn **Đồng ý giá mới**. Khi thiếu hàng, khách có thể giảm về số lượng còn bán, đổi sang phiên bản đủ hàng hoặc bỏ chọn dòng đó nếu đơn có nhiều phiên bản. **Để lại trong giỏ** giữ nguyên số lượng đã lưu. Với **Mua ngay**, thay đổi số lượng hoặc phiên bản chỉ cập nhật lượt mua hiện tại. Nếu tiền hàng sau điều chỉnh dưới 10 triệu đồng, khách cần gỡ mã MOBI200 hoặc chọn thêm máy.
- Thêm vào giỏ và báo giá chưa giữ hàng. Giới hạn 40 dòng, 1–10 máy mỗi phiên bản. Không cho phép lặp cùng phiên bản trong yêu cầu, mua bằng tài khoản chủ, sửa giá hoặc mua máy bị ẩn.

## Báo giá và đặt đơn

Một lượt mua tạo một đơn. Vận chuyển tiêu chuẩn dự kiến 3–5 ngày, miễn phí. Giao nhanh dự kiến 1–2 ngày, phí 50.000 đồng cho cả đơn. Nhận tại cửa hàng không tính phí giao. Mã MOBI200 giảm một lần 200.000 đồng khi tổng tiền hàng từ 10 triệu đồng. Mức giảm, ngưỡng, thời gian giao và đổi trả là chính sách mẫu cần xác nhận trước khi bán thật.

**Tổng phải trả = tổng số lượng × đơn giá từng dòng − giảm giá + phí vận chuyển.**

Khi giao tận nhà, hệ thống giữ hàng tối đa 15 phút để khách cọc 10% tổng đơn bằng payOS. Sau khi nhận đúng số tiền, đơn chuyển sang chờ cửa hàng xác nhận. Thời gian giao dự kiến tính từ lúc cửa hàng xác nhận. Khách thanh toán phần còn lại khi nhận. Ví dụ, đơn 18.850.000 đồng cần cọc 1.885.000 đồng và trả 16.965.000 đồng khi nhận.

Máy chủ xác nhận lại người mua, điện thoại, địa chỉ, giá và tồn. Khi đặt, máy chủ khóa các dòng theo thứ tự mã hàng, ghi đơn, lưu giá và tên phiên bản tại thời điểm mua rồi trừ kho trong cùng giao dịch. Một dòng lỗi khiến toàn bộ lần đặt thất bại. Mỗi lượt thanh toán có UUID gắn với tài khoản. Gửi lại cùng nội dung và UUID nhận lại mã đơn cũ, dùng UUID cũ cho nội dung khác bị từ chối.

Nếu mất phản hồi, trang thanh toán tra cứu các mã đơn của chính người mua theo UUID. Tải lại trong cùng thẻ vẫn khôi phục được lượt vừa gửi. Trình duyệt chỉ lưu mã lượt và danh sách mã hàng kèm số lượng đã chọn, không lưu biểu mẫu giao hàng trong dữ liệu khôi phục. Nếu tìm thấy đơn, trang chuyển sang lịch sử để khách kiểm tra và tiếp tục payOS nếu cần. Chỉ xóa các dòng đã mua khi mã hàng và số lượng được chọn vẫn khớp với yêu cầu đã gửi. Các dòng bỏ chọn được giữ lại. Khi đổi thiết bị hoặc đóng thẻ, hãy xem lịch sử trước khi mua lại.

Sau khi đặt đơn trả tiền khi nhận, khách xem phiếu xác nhận với từng phiên bản, số lượng, giá theo đơn, giảm giá, phí giao và tổng tiền. Máy chủ chỉ trả phiếu cho đúng người mua. Chọn **Theo dõi đơn hàng** để mở lịch sử đã lọc theo mã vừa đặt. Nếu chưa tải được chi tiết, hãy tải lại phiếu hoặc xem lịch sử đơn.

Nếu chưa nhận phản hồi đặt hàng, trình duyệt tạm ẩn biểu mẫu để kiểm tra mã lượt mua. Khi máy chủ chưa ghi nhận đơn, biểu mẫu hiện lại với thông tin đã nhập, kể cả ghi chú và yêu cầu hóa đơn, miễn là khách vẫn ở trang thanh toán và chưa tải lại trang.

### Nhận tại cửa hàng

- Chủ cửa hàng vào **Quản lý cửa hàng → Điểm nhận hàng** để thêm hoặc sửa tên, địa chỉ và giờ mở cửa. Chọn **Mở điểm nhận** hoặc **Đóng điểm nhận** trên từng thẻ để thay đổi nơi nhận đơn mới. Có thể tìm theo địa chỉ, tên và lọc theo trạng thái.
- Khách xem các điểm đang nhận đơn ở **Cửa hàng** cuối trang. Khi thanh toán, chọn **Nhận tại cửa hàng**, chọn địa chỉ và kiểm tra giờ nhận. Đóng một điểm không hủy lượt giữ đã tạo ở đó.
- Tại bước thanh toán có thể tìm điểm nhận theo tên hoặc địa chỉ không dấu. Nếu kết quả tìm kiếm không còn điểm đã chọn, khách cần chọn lại trước khi đặt.
- Cơ sở dữ liệu demo mới có ba điểm mô phỏng tại Bến Thành, Hoàn Kiếm và Hải Châu. Các điểm này chỉ dùng để thử đặt hàng. Khi khởi động lại, ứng dụng giữ nguyên mọi chỉnh sửa và trạng thái của quản trị viên. Với cơ sở dữ liệu đã có sẵn, quản trị viên tự thêm điểm nhận.
- Báo giá và đặt đơn kiểm tra phiên bản thông tin điểm nhận. Nếu địa chỉ hoặc giờ mở cửa thay đổi trong lúc thanh toán, khách cần xác nhận lại. Tên, địa chỉ và giờ của đơn cũ được giữ theo thời điểm đặt.
- Hai cách giao nhận trừ cùng tổng tồn bán. Trong **Tồn từng kho**, chủ cửa hàng và nhân viên kho xem số máy của kho chính và từng quầy. Kho chính bằng tổng tồn bán trừ số máy còn bán tại các quầy. Ban đầu toàn bộ số dư thuộc kho chính. Khu vực hẹn trả máy không phải là kho vật lý.
- **Điều chuyển** có hai cách ghi. Chọn **Đã nhận đủ** khi hai bên đã bàn giao. Hệ thống cập nhật cùng lúc số dư hai nơi, tổng không đổi. Chọn **Gửi đi** khi máy đang vận chuyển. Hệ thống trừ ngay số máy vừa xuất khỏi kho gửi và tổng có thể bán. Chỉ kho chính và quầy đang hoạt động mới được nhận máy.
- Trong **Ghi nhận máy**, nhân viên chỉ cộng số máy đã kiểm vào kho đích. Nếu máy đã quay về nơi gửi, chọn **Trả về nơi gửi**, ghi lý do và số thực nhận. Phiếu còn mở cho đến hết số máy đang chuyển. Mỗi lần ghi có người, giờ, nơi nhận và số lượng. Gửi lại phiếu cũ bị từ chối. Không đóng quầy khi còn máy, còn máy đã phân cho đơn chưa xử lý xong hoặc còn phiếu đang chuyển liên quan.
- Ví dụ, xuất hai trong năm máy, còn ba máy có thể bán. Khi quầy nhận một máy, tổng có thể bán tăng lên bốn. Chiếc còn lại chưa được bán cho đến khi quầy nhận hoặc kho gửi thực nhận lại. Nhập và xuất lẻ tác động kho chính. Khi sửa tổng tồn hoặc nhập Excel, tổng mới phải đủ cho số máy đã phân về quầy và không bao gồm máy đang chuyển.
- Nếu máy hỏng hoặc thất lạc, nhân viên kho hoặc chủ cửa hàng chọn **Báo sự cố** trên phiếu đang chuyển, ghi số lượng và mô tả. Số máy này chuyển từ đang vận chuyển sang chờ xử lý, không được bán và không được coi là hàng sắp về. Nếu chưa rõ nguyên nhân nhận thiếu, tiếp tục giữ phần chưa nhận trên phiếu.
- Chỉ chủ cửa hàng được **Xử lý sự cố** theo từng phần. Khi có căn cứ kiểm máy đạt, chọn nhập tại đích hoặc trả về nơi gửi theo nơi thực nhận. Chọn **Ghi nhận tổn thất** khi đã đối chiếu và không thể thu hồi. Thao tác này kết thúc phần số lượng tương ứng, không trừ tồn lần hai và không ghi bút toán tiền. Không thể đảo ngược tổn thất trên chính phiếu đó.
- Một phiếu chỉ hoàn tất khi không còn máy đang chuyển và không còn máy chờ xử lý. Mỗi lần nhận, báo sự cố và xử lý đều đối chiếu với số dư hiện tại. Không thể đổi tên, địa chỉ hoặc đóng quầy liên quan khi còn phiếu mở. Lịch sử hiển thị 30 phiếu hoàn tất theo mã giảm dần. Tra theo mã để xem cả phiếu cũ. Đổi tên quầy sau bàn giao vẫn giữ tên cũ trong lịch sử.
- Khi báo giá nhận tại quầy, khách biết quầy có đủ số lượng hay cần chuẩn bị từ nơi khác. Chỉ khi đặt thành công hệ thống mới trừ số máy. Đơn nhận tại quầy ưu tiên đúng điểm nhận, sau đó kho chính và các quầy khác theo mã tăng dần. Đơn giao tận nhà ưu tiên kho chính. Trong Đơn bán, nhân viên xem nguồn từng dòng nếu có hàng từ quầy. Khi hủy hợp lệ hoặc xác nhận giao thất bại và đã thu hồi hàng, hệ thống trả số máy về nguồn đã giữ. Máy khách trả sau bàn giao cần kiểm định trước khi nhập lại.
- **Gợi ý nhập hàng** lấy số máy giao trong 28 ngày trọn vẹn gần nhất theo giờ Việt Nam, loại đơn nội bộ, đơn thử và đơn đã hoàn tiền. Chỉ tính phiên bản đang bán có lượt giao. Chọn 7, 14 hoặc 30 ngày, lấy số đã giao nhân số ngày chia 28 và làm tròn lên. Trừ số máy còn bán và số đang chuyển giữa các kho, chặn ở 0. Ví dụ giao 8, còn 1, kỳ 14 ngày thì dự kiến bán 4 và gợi ý nhập 3. Màn hình tách số ngày có dữ liệu khỏi số ngày tồn cuối ngày bằng 0, dùng số dư cuối đã biết cho ngày không biến động. Ví dụ, đã giao 80 máy trong 28 ngày thì dự kiến bán 86 máy trong 30 ngày. Có 17 máy sẵn bán và một máy đang chuyển thì cần nhập 68. Nếu máy đó hỏng, gợi ý tăng lên 69 và chỉ giảm về 68 khi nhập lại máy đạt kiểm tra. Số liệu chưa tính nhu cầu bị bỏ lỡ khi hết hàng. Hệ thống không tự tạo phiếu mua.
- Với đơn mới thanh toán tại quầy, thời hạn chuẩn bị là 48 giờ từ lúc tạo đơn, kể cả khi cửa hàng không yêu cầu cọc cho đơn giao tận nhà. Xác nhận đơn không gia hạn giữ máy. Khi báo **Sẵn sàng nhận tại cửa hàng**, thời hạn nhận máy là 24 giờ tính từ lúc báo. Đơn đã trả trước qua payOS không tự hủy theo hai mốc này.
- Khách và nhân viên thấy thời hạn theo giờ Việt Nam. Bộ lọc **Giữ tại quầy · Gần hết hạn trước** sắp xếp các lượt còn hiệu lực theo hạn gần nhất. Khi máy sẵn sàng, khách mang mã đơn và số điện thoại đến quầy, nhân viên đối chiếu số tiền trước khi bàn giao.
- Khách có thể hủy lượt giữ máy đang chờ xác nhận hoặc đã sẵn sàng. Lượt hết hạn tự hủy và trả lại tồn đúng một lần.

## Trả góp và hóa đơn điện tử

- Khách chọn phiên bản còn hàng, trả góp qua thẻ tín dụng hoặc công ty tài chính, kỳ hạn và khoản trả trước dự kiến. Chủ cửa hàng lấy báo giá của đối tác và nhập số tiền trả trước, số tiền từng kỳ, phí cùng tổng chi phí để khách xác nhận. Sau khi có phê duyệt và đối soát đủ tiền hàng, cửa hàng ghi nhận mã đối soát để hệ thống tạo đơn. [Trả góp CellphoneS](https://cellphones.com.vn/tra-gop)
- Khách yêu cầu hóa đơn cá nhân hoặc doanh nghiệp tại trang thanh toán hay trong lịch sử đơn. Với doanh nghiệp, khách điền tên, mã số thuế, địa chỉ xuất hóa đơn và email nhận. Chủ cửa hàng gắn đường dẫn của hóa đơn đã phát hành sau khi bàn giao. Khách mở hóa đơn từ đơn hàng.
- Hóa đơn đã phát hành qua payOS có thể đồng bộ và tải PDF với giao dịch thanh toán toàn bộ cho đúng một đơn. Khoản cọc không dùng để đồng bộ hóa đơn cho toàn giá trị đơn. Việc phát hành hóa đơn cần cấu hình và tài khoản của nhà cung cấp. [API payOS](https://payos.vn/docs/api/) · [Hóa đơn mua hàng CellphoneS](https://cellphones.com.vn/quy-dinh-ve-hoa-don-mua-hang)

## Thu cũ đổi mới và tư vấn

- Khách đăng nhập gửi tên, dung lượng và tình trạng thiết bị, có thể chọn mẫu máy muốn đổi lên. Khách xem yêu cầu của mình ở mục Thu cũ đổi mới. Mỗi lượt gửi có mã chống tạo trùng khi cần thử lại.
- Chủ cửa hàng mở **Quản lý thu cũ** để báo giá dự kiến hoặc từ chối kèm lý do. Khách chọn tiếp tục kiểm tra máy hoặc rút yêu cầu.
- Sau khi kiểm tra thực tế, chủ cửa hàng gửi giá chốt kèm nhận xét. Khách đồng ý giá chốt hoặc rút hồ sơ. Chủ cửa hàng kết thúc hồ sơ đã được đồng ý sau khi bàn giao và đối soát bên ngoài. Giá dự kiến và giá chốt được lưu riêng. MobiGo chưa tự trừ giá thu vào đơn mua máy mới.
- Chat tư vấn hỏi ngân sách và nhu cầu, có thể lọc thêm theo hãng hoặc hệ điều hành. Khi đề xuất, chat kiểm tra giá và tồn kho mới nhất từ danh mục, chọn tối đa ba mẫu rồi so sánh giá, chip, màn hình, camera và dung lượng. Khi có ít mẫu, chat hiển thị đúng số mẫu tìm thấy. Nội dung chat chỉ tồn tại trong trang hiện tại.

## Vòng đời đơn

| Trạng thái hiện tại | Người thực hiện | Bước hợp lệ tiếp theo | Tồn kho và tiền |
| --- | --- | --- | --- |
| Chờ thanh toán | Hệ thống | Chữ ký, mã, số tiền và liên kết payOS hợp lệ | Chuyển đơn sang chờ xác nhận, giữ nguyên tồn |
| Chờ thanh toán | Hệ thống | Chưa mở được liên kết sau 15 phút hoặc payOS xác nhận đã hủy, hết hạn, thất bại và số đã thu bằng 0 | Hủy đơn và hoàn kho đúng một lần |
| Chờ xác nhận | Khách hoặc cửa hàng | Hủy đơn chưa thanh toán hoặc yêu cầu hủy và hoàn cọc | Khách có thể bỏ trống lý do khi hủy sớm. Nhân viên phải ghi lý do. Đơn cọc chờ xác nhận hoàn tiền |
| Chờ xác nhận | Chủ cửa hàng hoặc nhân viên bán hàng | Xác nhận | Giữ số lượng đã trừ |
| Đã xác nhận | Chủ cửa hàng hoặc nhân viên bán hàng | Kiểm tra từng phiên bản, bàn giao vận chuyển hoặc báo sẵn sàng nhận tại quầy | Khách có thể yêu cầu hoàn cọc trước khi bắt đầu giao |
| Chờ hoàn cọc | Chủ cửa hàng | Xác nhận đã hoàn đúng khoản cọc, kèm mã đối soát | Hoàn kho đúng một lần |
| Đang giao | Chủ cửa hàng | Xác nhận bàn giao và đã thu số tiền còn lại | Đơn đã đối soát đủ qua đối tác không có số dư phải thu |
| Đang giao | Chủ cửa hàng | Xác nhận giao thất bại và đã nhận lại máy | Hoàn kho, không thu COD |
| Giao thất bại, đã trả payOS | Chủ cửa hàng | Ghi mã đối soát sau khi đã hoàn tiền bên ngoài | Chỉ ghi nhận cho đơn này, không hoàn kho lần hai |
| Đã giao | Khách | Yêu cầu trả toàn đơn trong 7 ngày | Chờ chủ cửa hàng kiểm tra |
| Đang yêu cầu trả | Chủ cửa hàng | Từ chối kèm lý do hoặc xác nhận đã hoàn tiền kèm mã đối soát | Hoàn tiền bằng nghiệp vụ ngoài hệ thống. Kiểm định máy trước khi nhập kho thủ công |

Mỗi bước có lịch sử thời gian, người thực hiện và lý do nếu cần. Trang đơn mua hiển thị tiến trình theo hình thức giao hoặc nhận tại quầy. Khi đã nhận máy, khách thấy hạn yêu cầu trả hàng theo giờ Việt Nam và lý do tạm ngừng nhận yêu cầu nếu hồ sơ bảo hành còn mở. Khách đã nhận được hàng mới có thể đánh giá, mỗi dòng một lần.

### Đóng gói và bàn giao

Trong **Đơn bán**, chọn **Chuẩn bị hàng** rồi **Bắt đầu giao**. Đối chiếu đúng người nhận, địa chỉ, ghi chú, màu, dung lượng và số lượng của từng dòng. Chọn MobiGo tự giao để sử dụng mã đơn làm mã giao hàng, hoặc nhập tên đối tác và mã vận đơn. Một mã vận đơn chỉ dùng một lần cho mỗi đơn vị vận chuyển. Khi xác nhận, máy chủ kiểm tra quyền, trạng thái và danh sách máy trước khi lưu vận đơn, thời điểm bàn giao và trạng thái trong cùng giao dịch. Đơn nhận tại quầy và đơn thử nghiệm không tạo vận đơn.

Khách và cửa hàng có thể tìm đơn bằng mã vận đơn. Khoảng ngày nhận dự kiến tính từ thời điểm cửa hàng xác nhận đơn, theo giờ Việt Nam. Khi có cấu hình, MobiGo tự tra cứu các vận đơn GHN và GHTK ở trạng thái Đang giao theo đợt 5 phút, tối đa 24 vận đơn mỗi đợt. Nhân viên bán hàng có thể bấm **Đồng bộ vận đơn**. Kết quả của hãng hiển thị riêng cho khách và nhân viên. Hệ thống kiểm tra mã vận đơn, loại phản hồi cũ hơn, mốc thời gian vượt quá giờ máy chủ trên 5 phút và trạng thái mâu thuẫn cùng thời điểm. Khi mất kết nối, hệ thống giữ kết quả gần nhất. Nhân viên phải kiểm tiền thực thu hoặc nhận lại máy trước khi xác nhận kết quả trên đơn. Trạng thái của hãng không tự ghi doanh thu, hoàn tiền hoặc hoàn kho. Với hãng khác và khi không có cấu hình kết nối, nhân viên đối chiếu thủ công.

Màn hình **Đơn bán** cộng các khoản thu theo bộ lọc hiện tại và loại trừ đơn thử nghiệm, đơn nội bộ. Tiền chờ thu chỉ tính đơn đang giao hoặc sẵn sàng nhận, trừ phần đã cọc. Đơn đã thanh toán đủ qua đối tác không phải thu thêm. Các khoản hoàn cần đối soát được trình bày riêng.

### Đối chiếu với hai báo cáo TMĐT

| Tài liệu tham khảo | Cách áp dụng vào cửa hàng điện thoại |
| --- | --- |
| OneShop, mục 3.1, 3.2, 4.1–4.6 và 5.1 | Chọn dòng trong giỏ, kiểm tra ưu đãi, phân loại đơn, kiểm tra đóng gói, ghi nhận bên giao và tra cứu tiến trình. MobiGo có một người bán nên chỉ tính ưu đãi một lần cho đơn. |
| Website bán đồ công nghệ, mục 2.3, 4.3, 4.6 và 4.7 | So sánh, lưu phiên bản yêu thích, đổi thông tin nhận hàng, xem chi phí trước khi chốt, hủy đơn trước xác nhận và theo dõi bảo hành theo máy. |

Bộ lọc **Cần đối soát hoàn tiền** hiển thị đơn đang chờ hoàn cọc và đơn đã thanh toán trước bị giao thất bại. Quản trị viên kiểm tra giao dịch gốc, số tiền cần hoàn và chứng từ hoàn bên ngoài trước khi ghi mã nội bộ. Mã xuất hiện trong lịch sử đơn nên không chứa dữ liệu cá nhân hoặc ngân hàng.

## Hồ sơ bảo hành

Từ đơn đã nhận, khách chọn **Yêu cầu bảo hành** ở đúng dòng máy, điền IMEI hoặc số sê-ri và mô tả tình trạng. Khách tra cứu hồ sơ theo mã đơn, mã hồ sơ, tên máy hoặc mã thiết bị trong tài khoản. Hồ sơ và mã thiết bị chỉ hiển thị với khách sở hữu đơn và chủ cửa hàng.

Chủ cửa hàng xác minh thiết bị và điều kiện bảo hành lúc tiếp nhận. Chủ cửa hàng ghi nhận đã nhận máy, đang kiểm tra, kết quả và đã bàn giao lại máy. Khách có thể rút yêu cầu trước bước nhận máy. Một mã thiết bị chỉ có một hồ sơ đang mở trên cùng dòng đơn. Khi còn hồ sơ bảo hành đang xử lý, đơn chưa thể chuyển sang quy trình trả hàng.

## Phạm vi kiểm thử

| Nhóm | Kết quả trên máy phát triển |
| --- | --- |
| Spring Boot và MySQL | Kiểm tra điểm nhận, giá thu cũ sau kiểm tra, quyền và vòng đời hồ sơ bảo hành, nhập danh mục, thay đổi giá, tranh mua máy cuối, gửi lại đơn, đối soát, hoàn kho và chữ ký payOS |
| Chrome và API | Dữ liệu thử cho giao tận nơi, nhận tại cửa hàng, bảo hành, thu cũ, khôi phục đặt đơn sau mất mạng, mua ngay, quản lý kho, COD, hủy đơn, đổi trả và hoàn tiền mô phỏng |
| Hiển thị | Kiểm tra trang chủ ở 320, 390, 768, 1024 và 1440 pixel. Kiểm tra luồng đặt hàng ở 390 pixel |

## Trước khi vận hành thương mại

Ứng dụng đang chạy trên một máy chủ. Trước khi bán thật, chủ cửa hàng cần xác nhận danh mục, giá, tồn kho, ảnh có quyền sử dụng, điểm nhận, điều kiện giao nhận và chính sách hoàn tiền. Chuẩn bị sao lưu, thử khôi phục và đánh giá chịu tải.

Chủ cửa hàng đối soát đơn giao thu số dư, cọc thiếu, thừa hoặc đến muộn và khoản hoàn tiền thực hiện ngoài website. Công ty tài chính, ngân hàng, đơn vị vận chuyển và dịch vụ phát hành hóa đơn vẫn do cửa hàng làm việc trực tiếp.

## Tổng quan kinh doanh

Chỉ chủ cửa hàng được mở **Tổng quan**. Chọn tháng để xem từng ngày hoặc chọn năm để xem từng tháng. Báo cáo dùng giờ Việt Nam. Kỳ hiện tại tính đến lúc cập nhật và tự làm mới sau 30 giây khi trang đang mở.

| Chỉ số | Cách ghi nhận |
| --- | --- |
| Doanh thu thuần | Cộng tiền hàng sau giảm giá vào ngày giao hoặc bàn giao tại quầy. Trừ tiền hàng vào ngày xác nhận hoàn của đơn đã giao. Loại phí vận chuyển. Giá trị có thể âm khi tiền hoàn vượt tiền hàng giao trong kỳ. |
| Đơn đặt mới | Đếm một lần theo ngày tạo, kể cả đơn hủy sau đó. Các cột giao thành công, hủy hoặc giao lỗi, trả hàng tính theo ngày phát sinh từng sự kiện. |
| Tồn cuối kỳ | Số máy còn trong kho sau khi trừ máy đang giữ, gồm cả phiên bản ẩn. Dùng số dư cuối ngày cuối cùng của kỳ, hoặc hiện tại đối với kỳ đang diễn ra. Không cộng số dư các ngày lại. |

Số liệu bán hàng bao gồm đơn cũ thuộc phạm vi cửa hàng đang quản lý. Đơn nội bộ, đơn thử nghiệm và đơn mẫu không tính vào doanh thu hoặc số đơn. Thu cọc, hoàn cọc và hoàn tiền đơn chưa giao không làm phát sinh doanh thu bán máy. Mục **Đơn bán** theo dõi khoản thu khi giao trên các đơn đã lọc theo ngày đặt nên số tiền có thể khác báo cáo doanh thu.

Số dư kho được ghi từ lúc khởi động phiên bản có báo cáo. Mỗi lần nhập, xuất, sửa tồn, nhập Excel, đặt máy hoặc hoàn kho, hệ thống cập nhật số dư của phiên bản trong cùng giao dịch. Ngày không biến động giữ số dư gần nhất. Kho bán thật chỉ tính tồn đầu kỳ hoặc số máy đã kiểm, tách riêng kho mô phỏng và hạn mức đặt trực tuyến. Các kỳ trước khi bắt đầu theo dõi hiển thị dấu gạch ngang ở cột tồn và để trống khi xuất CSV.

## Quản lý kho, đơn bán và phân quyền

Chủ cửa hàng vào **Quản lý cửa hàng → Nhân viên** để cấp, đổi hoặc thu hồi một vai trò theo email tài khoản đã đăng ký. Quyền được kiểm tra lại ở mỗi yêu cầu. Tải lại trang để cập nhật menu.

| Vai trò | Công việc |
| --- | --- |
| Kho hàng | Xem tồn, nhập hoặc xuất máy, tra lịch sử điều chỉnh, nhập giá và tồn qua Excel |
| Bán hàng | Xác nhận, giao và bàn giao máy, ghi chú nội bộ, xử lý hủy hoặc giao không thành công |
| Chăm sóc khách hàng | Xử lý hồ sơ bảo hành |
| Chủ cửa hàng | Toàn quyền, bao gồm phân quyền, xử lý trả hàng và xác nhận hoàn tiền |

Máy chủ kiểm tra quyền khi nhận từng yêu cầu. Trang đang mở tự kiểm tra lại vai trò sau mỗi 10 giây và khi nhân viên quay lại tab. Nếu mất quyền ở màn hình làm việc, nhân viên được đưa về mục đơn mua của mình.

Nhân viên không được duyệt đơn hoặc bảo hành của chính mình. Chỉ chủ cửa hàng được sửa thông tin kinh doanh, điểm nhận, mẫu máy, cấu hình hiển thị và quản lý hóa đơn, trả góp, thu cũ.

### Kiểm kho và điều chỉnh số máy

- Trong **Kho hàng**, tìm theo tên, hãng, màu, dung lượng hoặc nhập dấu # kèm mã phiên bản. Chọn **Sắp hết** để xem các phiên bản đang bán còn từ 1 đến 3 máy.
- **Có thể bán** là số dư sau khi trừ đơn đã giữ máy. **Đang giữ** đếm số máy còn dành cho đơn chưa bàn giao, kể cả máy chờ kiểm nội bộ và máy chờ hoàn cọc. Máy đã giao cho đơn vị vận chuyển ra khỏi số đang giữ. Hủy hợp lệ trả máy về tồn bán. Không xuất thủ công lần nữa khi giao hàng.
- Chủ cửa hàng bấm số máy ở cột **Đang giữ** để xem các đơn liên quan. Nhân viên kho chỉ thấy số lượng. Trong **Đơn bán**, mở **Chi tiết** rồi **Xem kho** để kiểm tra từng phiên bản.
- Chọn **Nhập / xuất**, chọn chiều điều chỉnh, nhập số nguyên dương và lý do từ 3 đến 250 ký tự. Kiểm tra số dư dự kiến trước khi lưu. Số dư mới phải nằm trong khoảng 0–100.000 máy. Nếu có giao dịch khác đã đổi kho, tải lại và đối chiếu trước khi thực hiện lại. Khi bán thật, phải xác nhận giá và tồn ban đầu trước khi điều chỉnh từng lần.
- Lịch sử hiển thị tối đa 30 thay đổi tồn thủ công gần nhất của phiên bản, gồm lượt nhập Excel có thay đổi số lượng, đăng bán, sửa tồn và nhập hoặc xuất lẻ. Hệ thống lưu người thực hiện, thời điểm và số lượng trước, sau. Các lần sửa trực tiếp trước khi có nhật ký không được dựng lại.

### Xử lý đơn và bàn giao giữa các ca

- Chọn **Cần xử lý** để lọc đơn mà tài khoản hiện tại có thể xử lý tiếp. Đơn đang chờ khách thanh toán không nằm trong nhóm này. Kết hợp cách nhận, trạng thái, thanh toán, tìm kiếm và sắp xếp. Lọc **Giữ tại quầy** luôn ưu tiên hạn gần nhất. Bộ lọc ngày tính theo ngày tạo đơn tại Việt Nam, gồm cả hôm nay. Số tiền tổng hợp dùng cùng bộ lọc, kể cả khi thu tiền vào ngày khác.
- Trước khi **Xác nhận đơn**, đối chiếu người nhận, địa chỉ, số lượng từng phiên bản, ghi chú bàn giao gần nhất và số tiền cần thu khi giao máy.
- Dùng **Ghi chú** để bàn giao công việc cho ca sau. Nội dung dài 3–500 ký tự, lưu kèm người viết và thời điểm. Chỉ chủ cửa hàng và nhân viên bán hàng được xem hoặc thêm ghi chú trên đơn của người khác. Lịch sử gửi khách tách riêng, nên lý do đổi trạng thái vẫn phải phù hợp để khách đọc.

### Cập nhật nhiều phiên bản qua Excel

1. Chọn **Tải file Excel** tại trang quản lý để lấy toàn bộ phiên bản mới nhất.
2. Chỉ nhập số nguyên vào F (giá bán 100.000–500.000.000 đồng) và G (số máy có thể bán 0–100.000, đã trừ lượt giữ máy). Đây là số dư cuối, không phải số cộng thêm. Chưa kiểm kho lần nào thì phải điền cả hai. Ô trống giữ nguyên giá trị đã kiểm. Cột giá tham khảo không tự chuyển thành giá bán.
3. Lưu một trang tính .xlsx, tối đa 2 MB và 2.000 dòng, không dùng công thức. Chọn **Nhập Excel** và kiểm tra trước khi xác nhận. Nếu trùng mã, sai thông tin hoặc kho thay đổi, hệ thống không ghi dòng nào. Khi phiên bản kho thay đổi, tải mẫu mới rồi đối chiếu số dư.
4. Giá bán thay đổi sẽ đặt lại giá niêm yết bằng giá bán, tránh giảm giá ngoài ý muốn. Cập nhật riêng tồn kho vẫn giữ giá niêm yết. File không thay đổi trạng thái ẩn máy hoặc tự mở cửa hàng. Hệ thống lưu người thực hiện, thời gian và dữ liệu trước, sau của từng dòng.

## Tồn đầu kỳ và kiểm hàng

Mỗi phiên bản có một số tồn bán trong `offers.stock`. Khi chuyển từ danh mục nhận đơn online, hệ thống chép số lượng mở bán và giá đã cấu hình cho từng phiên bản chưa kiểm kho. Phiên bản đã kiểm được giữ nguyên. Giỏ hàng chưa trừ kho. Khi đặt thành công, máy được trừ trong cùng giao dịch với đơn. Đơn bị hủy hoặc hết hạn hoàn kho đúng một lần. Yêu cầu cũ vẫn có thể được trả lời, không thay đổi số tồn mới.

Bốn đơn nội bộ đầu kỳ dành cho kiểm tra máy. Mỗi đơn giữ một máy, không có khách mua, tiền thu, hóa đơn hoặc đánh giá. Trong **Đơn bán**, chọn **Nhận kiểm hàng** rồi **Hoàn tất và trả về kho**, hoặc hủy đơn để hoàn máy. Hoàn tất một đơn kiểm hàng không xác nhận cả lô.

Với giao tận nhà có máy chưa kiểm đếm, cửa hàng có 48 giờ xác nhận đủ máy. Khách có 24 giờ mở cọc từ **Đơn hàng**. Cửa sổ payOS 15 phút chỉ bắt đầu khi khách bấm đặt cọc. Nếu không đủ hàng, hủy trước khi mở cọc. Với máy đã kiểm và cập nhật trong kho, khách có thể cọc ngay khi đặt giao. Chỉ xác nhận thanh toán theo kết quả đối soát payOS.

Bến Thành, Hoàn Kiếm và Hải Châu nhận giữ máy theo lịch hẹn. Nhân viên phải nhập địa chỉ quầy đã thống nhất với khách trước khi báo sẵn sàng. Quản trị viên có thể mở thêm quầy có địa chỉ cố định trong **Điểm nhận hàng**.

## Chế độ trải nghiệm chỉ dành cho kiểm thử cục bộ

Các chức năng bên dưới cần cơ sở dữ liệu riêng và biến môi trường `MOBIGO_RELEASE_CATALOG=false`. Không dùng trên AWS.

Khi cửa hàng chưa mở và chưa có máy nào được xác nhận, trang hiển thị giá và số lượng minh họa cho mỗi phiên bản. Dữ liệu được lưu trong bảng sample_inventory, tách biệt với tồn kho và giá bán thật. Nếu có giá tham khảo thì dùng giá đó, còn lại dùng giá khởi tạo của danh mục. Số lượng và mức giảm giá trong chế độ này đều là mô phỏng.

- Chủ cửa hàng vào **Quản lý cửa hàng → Tắt dữ liệu mẫu** để ẩn. Mở bán thật tự động tắt chế độ này và tạm ngừng bán sau đó không tự bật lại.
- Khi bật dữ liệu mẫu, mục nhập Excel mặc định chọn **Kho mô phỏng**. Tải mẫu riêng của kho này, điền giá mới ở F hoặc số lượng còn có thể đặt ở G. Để trống ô muốn giữ nguyên. Xem lại và xác nhận để cập nhật cho đơn mẫu. Khách đặt máy làm giảm số lượng, hủy đơn trả lại số lượng. Nếu có thay đổi kể từ khi tải file, hãy tải mẫu mới và đối chiếu lại.
- Chọn **Kho thật** và tải mẫu riêng trước khi nhập hàng đã kiểm kê. Hai cột L và M chỉ để tham khảo số liệu mô phỏng. Máy đã xác nhận sẽ không hiển thị số liệu mẫu. Mỗi kho có lịch sử riêng và không nhận file của kho kia.
- Nút **Đặt thử** yêu cầu đăng nhập. Khách chọn một trong 6 điểm nhận mẫu hoặc giao tận nhà. Giỏ chưa gửi lưu trên thiết bị. Sau khi gửi, MySQL lưu đơn, sản phẩm, lịch sử và số lượng còn lại lần lượt trong `sample_orders`, `sample_order_lines`, `sample_order_events` và `sample_order_stock`. Đơn mô phỏng không trừ kho thật, ghi doanh thu, gửi hóa đơn hay tạo thanh toán payOS.
- Khách theo dõi đơn của mình trong **Đơn hàng → Đơn mẫu** trên mọi thiết bị và có thể hủy khi chờ xác nhận. Với đơn nhận tại quầy, khách cũng có thể hủy khi máy đã sẵn sàng và còn trong thời hạn giữ máy. Các bản ghi cũ lưu riêng trong trình duyệt thiếu mã phiên bản và thông tin xác thực người đặt nên không tự nhập vào hệ thống.
- Chủ cửa hàng và nhân viên bán hàng vào **Đơn bán → Đơn mẫu** để tìm kiếm, xác nhận và xử lý. Không ai được tự duyệt đơn của mình. Giao tận nhà đi qua bước đang giao, nhận tại quầy đi qua bước sẵn sàng nhận. Lượt giữ máy của khách có hạn 48 giờ kể từ lúc đặt, kể cả khi đã xác nhận. Khi báo sẵn sàng, thời hạn chuyển thành 24 giờ tính từ thời điểm đó. Hủy, giao thất bại hoặc hết hạn đều hoàn số lượng từng phiên bản đúng một lần.
- Danh sách đơn cập nhật mỗi 10 giây. Khi mở danh mục, trang sản phẩm, yêu thích, so sánh hoặc giỏ hàng, trang kiểm tra lại số máy có thể mua mỗi 15 giây. Trang kiểm tra lại khi quay về thẻ và tạm dừng khi thẻ ẩn hoặc đang mở hộp thoại. Máy chủ luôn kiểm tra tồn trước khi đặt.
- Khi kho mẫu được bật lúc khởi tạo và chưa có đơn mẫu, hệ thống chuẩn bị hai đơn **MAU-GIU-MAY** và **MAU-GIAO-NHANH** nếu đủ máy. Chỉ bộ phận bán hàng thấy các đơn này, với tên **Khách minh họa**. Hệ thống không tạo tài khoản, tự khôi phục đơn đã hủy hoặc đặt lại trạng thái khi triển khai bản mới.
- Sau khi tắt dữ liệu mẫu, cửa hàng ngừng nhận đơn mẫu mới. Đơn đã gửi vẫn tra cứu và xử lý được ở thẻ riêng bên cạnh **Đơn thật**.
- Khách chưa đăng nhập thấy ví dụ ở mục **Xem đơn mẫu**. Sau khi đăng nhập, các hồ sơ mẫu và lịch sử xử lý được lưu trong MySQL tại `sample_service_cases` và `sample_service_events`. Chỉ dùng thông tin giả lập. Khi tắt chế độ mẫu, hệ thống ngừng nhận và xử lý các hồ sơ này.

### Dịch vụ trong chế độ trải nghiệm

Khách vào **Đơn hàng → Đơn mẫu → Yêu cầu trả hàng mẫu** trong 7 ngày kể từ lúc nhận hàng. Yêu cầu áp dụng cho toàn đơn và cần lý do. Nếu đang có hồ sơ bảo hành hoặc yêu cầu lập hóa đơn chưa xử lý, cần giải quyết hồ sơ đó trước. Sau khi yêu cầu trả hàng bị từ chối, khách có thể tiếp tục dùng dịch vụ bảo hành và hóa đơn.

1. Nhân viên bán hàng hoặc chủ cửa hàng chọn **Tiếp nhận máy trả**, ghi nhận số máy và tình trạng. Chưa cộng vào kho bán.
2. Chủ cửa hàng từ chối kèm lý do hoặc xác nhận hoàn tiền mẫu khi đã nhận máy. Không giao dịch tiền thật. Việc hoàn tiền chưa thay đổi tồn.
3. Sau kiểm định, chủ cửa hàng chọn **Nhập lại kho mẫu** nếu toàn bộ máy đủ điều kiện bán lại. Nếu còn máy cần kiểm tra, chọn **Tách riêng máy trả** để toàn bộ lô nằm ngoài số lượng có thể bán. Đây là quyết định cuối cho cả lô. Lịch sử ghi người xử lý, thời gian và ghi chú.

| Dịch vụ | Thao tác của khách | Thao tác của cửa hàng |
|---|---|---|
| Trả góp | Chọn phiên bản còn hàng, kỳ hạn, số tiền trả trước, kiểm tra tổng chi phí rồi đồng ý hoặc rút yêu cầu | Chủ cửa hàng gửi tổng báo giá gồm phí. Khi khách đồng ý, chủ cửa hàng có thể tạo một đơn giao tiêu chuẩn trong kho mẫu. Hệ thống kiểm tra lại giá và giữ đúng một máy. |
| Hóa đơn | Chọn một đơn mẫu đã nhận và xem chi tiết đơn sau khi cửa hàng xử lý | Chủ cửa hàng lập bản minh họa có số HD-MAU, danh sách máy, giảm giá, phí giao và tổng cộng. Mỗi đơn chỉ có một bản. |
| Thu cũ đổi mới | Chọn máy muốn đổi lên, mô tả máy cũ, yêu cầu kiểm tra sau khi có giá dự kiến và xác nhận giá chốt | Chủ cửa hàng báo giá dự kiến, gửi giá chốt sau kiểm tra và xác nhận hoàn tất. |
| Bảo hành | Chọn đúng máy đã nhận, mô tả lỗi và theo dõi lịch sử | Chủ cửa hàng hoặc nhân viên chăm sóc khách hàng xác nhận nhận máy, kiểm tra, nhập kết quả và xác nhận trả máy. Nhân viên không thể xử lý hồ sơ của chính mình. |

Không có khoản vay, hóa đơn hợp lệ, thu chi hay thay đổi tồn kho thật trong các bước trên. Các hồ sơ thật vẫn dùng quy trình riêng.
