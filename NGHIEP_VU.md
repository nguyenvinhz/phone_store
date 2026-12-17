# Quy trình nghiệp vụ MobiGo

## Cơ sở thiết kế

MobiGo dùng mô hình một danh mục máy chuẩn và nhiều gian hàng chào bán. Khách chọn phiên bản rồi đối chiếu giá từng nơi. Thông tin dòng máy tách khỏi giá, màu, dung lượng, người bán và tồn kho.

- Quy trình chọn máy, khai báo thông tin người nhận và COD tham khảo [hướng dẫn đặt hàng CellphoneS](https://cellphones.com.vn/huong-dan-mua-hang-online) và [chính sách giao hàng](https://cellphones.com.vn/chinh-sach-giao-hang).
- Việc tách giao hàng và quản lý tồn riêng tham khảo [Shopify về xử lý đơn tại nhiều địa điểm](https://help.shopify.com/en/manual/fulfillment/setup/order-routing/setting-up-order-routing) và [xử lý hủy đơn, hoàn kho](https://help.shopify.com/en/manual/fulfillment/managing-orders/canceling-orders). MobiGo tách theo gian hàng do khách chọn.
- Cách thể hiện tùy chọn và đặc tính máy tham khảo [iPhone 17 Pro Max](https://support.apple.com/vi-vn/125091), [Galaxy S25 Ultra](https://www.samsung.com/vn/smartphones/galaxy-s25-ultra/specs/) và [các tùy chọn bán lẻ](https://cellphones.com.vn/iphone-17-pro-max.html).
- Mức giảm, ngưỡng giá, thời gian dự kiến, số lượng tối đa, thời hạn đổi trả và cam kết bảo hành dưới đây là giả định để kiểm thử dự án, cần được chủ sàn phê duyệt trước khi dùng thật.

## Phân quyền

| Tác nhân | Quyền |
| --- | --- |
| Khách chưa đăng nhập | Tìm, lọc, so sánh tối đa ba mẫu, lưu yêu thích và giỏ tại trình duyệt |
| Người mua | Đặt đơn, xem đơn của mình, lưu địa chỉ, đổi mật khẩu, hủy đúng hạn, yêu cầu trả hàng, đánh giá, xin mở gian hàng |
| Chờ duyệt | Tiếp tục mua hàng trong khi chờ admin duyệt hoặc từ chối |
| Người bán | Mở hoặc ẩn phiên bản, đặt giá và tồn trong gian hàng, xử lý đơn bán của mình, mua từ nơi khác |
| Quản trị | Xét duyệt gian hàng, thêm hoặc ẩn mẫu máy, xem và điều chỉnh hàng đăng bán, xử lý đơn trên sàn |

API kiểm tra người dùng trong phiên và tra lại vai trò trong MySQL. Đăng ký công khai luôn tạo người mua. Phiên dùng cookie HttpOnly, SameSite=Lax. Yêu cầu ghi cần header `X-MobiGo: 1`. Mật khẩu băm PBKDF2-HMAC-SHA256 với muối ngẫu nhiên từng tài khoản. Đổi mật khẩu làm mất hiệu lực phiên cũ ở lần gọi tiếp theo.

## Danh mục và giỏ

- Mỗi phiên bản chào bán là duy nhất theo gian hàng, mẫu máy, dung lượng và màu. Một gian hàng không thể sửa dòng của gian hàng khác. Cập nhật kho phải khớp số phiên bản hiện tại để tránh ghi đè thay đổi do vừa bán máy.
- Giá hiển thị ưu tiên lựa chọn còn hàng rẻ nhất trong phạm vi lọc. Giá niêm yết không nhỏ hơn giá bán. Tiền dùng số nguyên đồng. Một mẫu có thể tạm hết hàng.
- Đặt từ giỏ mua tất cả dòng hợp lệ. Mua ngay chỉ mua phiên bản đang chọn, giữ nguyên giỏ. Giỏ và danh sách yêu thích lưu riêng theo người dùng trên trình duyệt. Khi đăng nhập, giỏ khách được hợp nhất. Chưa đồng bộ giỏ giữa thiết bị.
- Thêm vào giỏ và báo giá chưa giữ hàng. Giới hạn 40 dòng, 1–10 máy mỗi phiên bản. Không cho phép lặp cùng phiên bản trong yêu cầu, mua từ chính gian hàng của mình, sửa giá hoặc mua máy bị ẩn.

## Báo giá và đặt đơn

Giỏ được nhóm theo người bán. Mỗi nhóm có một đơn và một số tiền thu khi giao. Vận chuyển tiêu chuẩn dự kiến 3–5 ngày, miễn phí. Giao nhanh dự kiến 1–2 ngày, phí 50.000 đồng mỗi đơn. Mã MOBI200 giảm 200.000 đồng cho từng nhóm có tiền hàng ít nhất 10.000.000 đồng. Nếu không nhóm nào đủ điều kiện thì không nhận mã.

**Giá trị mỗi đơn = tổng số lượng × đơn giá từng dòng − giảm giá của nhóm + phí vận chuyển.**

COD được thu riêng theo gian hàng. Với payOS, một mã thanh toán bao gồm tất cả đơn của lần đặt. Tiền chuyển vào tài khoản nhận của kênh MobiGo. Việc chia tiền cho gian hàng và hoàn tiền do người vận hành đối soát thủ công.

Ví dụ, hai gian hàng có tiền hàng 10.000.000 và 9.000.000 đồng. Với giao nhanh và MOBI200, khách trả lần lượt 9.850.000 và 9.050.000 đồng. Tổng cộng 18.900.000 đồng.

Máy chủ xác nhận lại người mua, điện thoại, địa chỉ, giá và tồn. Khi đặt, máy chủ khóa các dòng theo thứ tự mã hàng, ghi đơn, lưu giá và tên phiên bản tại thời điểm mua rồi trừ kho trong cùng giao dịch. Một dòng lỗi khiến toàn bộ lần đặt thất bại. Mỗi lượt thanh toán có UUID gắn với tài khoản. Gửi lại cùng nội dung và UUID nhận lại mã đơn cũ, dùng UUID cũ cho nội dung khác bị từ chối.

Nếu mất phản hồi, trang thanh toán tra cứu các mã đơn của chính người mua theo UUID. Tải lại trong cùng thẻ vẫn khôi phục được lượt vừa gửi. Trình duyệt chỉ lưu mã lượt và danh sách mã hàng kèm số lượng của giỏ, không lưu biểu mẫu giao hàng trong dữ liệu khôi phục. Nếu tìm thấy đơn, trang chuyển sang lịch sử để khách kiểm tra và tiếp tục payOS nếu cần. Chỉ xóa giỏ khi nội dung vẫn trùng khớp với giỏ đã gửi. Khi đổi thiết bị hoặc đóng thẻ, hãy xem lịch sử trước khi mua lại.

## Vòng đời đơn

| Trạng thái hiện tại | Người thực hiện | Bước hợp lệ tiếp theo | Tồn kho và tiền |
| --- | --- | --- | --- |
| Chờ thanh toán | Hệ thống | Chữ ký, mã, số tiền và liên kết payOS hợp lệ | Chuyển cả nhóm sang chờ xác nhận, giữ nguyên tồn |
| Chờ thanh toán | Hệ thống | Chưa mở được liên kết sau 15 phút hoặc payOS xác nhận đã hủy, hết hạn, thất bại và số đã thu bằng 0 | Hủy nhóm và hoàn kho đúng một lần |
| Chờ xác nhận | Khách, gian hàng hoặc admin | Hủy đơn COD và nhập lý do | Hoàn kho đúng một lần |
| Chờ xác nhận | Gian hàng hoặc admin | Xác nhận | Giữ số lượng đã trừ |
| Đã xác nhận | Gian hàng hoặc admin | Giao hàng hoặc hủy COD kèm lý do | Hủy thì hoàn kho |
| Đang giao | Gian hàng hoặc admin | Xác nhận giao và thu tiền nếu là COD | Không thu thêm với payOS |
| Đang giao | Gian hàng hoặc admin | Xác nhận giao thất bại và đã nhận lại máy | Hoàn kho, không thu COD |
| Giao thất bại, đã trả payOS | Quản trị viên không phải người mua | Ghi mã đối soát sau khi đã hoàn tiền bên ngoài | Chỉ ghi nhận cho đơn của gian hàng này, không hoàn kho lần hai |
| Đã giao | Khách | Yêu cầu trả toàn đơn trong 7 ngày | Chờ gian hàng kiểm tra |
| Đang yêu cầu trả | Gian hàng hoặc admin | Từ chối kèm lý do hoặc xác nhận đã hoàn tiền kèm mã đối soát | Hoàn tiền bằng nghiệp vụ ngoài hệ thống. Kiểm định máy trước khi nhập kho thủ công |

Mỗi bước có lịch sử thời gian, người thực hiện và lý do nếu cần. Khách đã nhận được hàng mới có thể đánh giá, mỗi dòng một lần. Chính sách mẫu có bảo hành hãng 12 tháng, chưa có quản lý tiếp nhận bảo hành hay IMEI.

Bộ lọc **Cần đối soát hoàn tiền** hiển thị những đơn đã trả payOS, giao thất bại và đã nhập lại hàng. Quản trị viên kiểm tra giao dịch gốc, số tiền của từng đơn và chứng từ hoàn bên ngoài trước khi ghi mã nội bộ. Mã xuất hiện trong lịch sử đơn nên không chứa dữ liệu cá nhân hoặc ngân hàng. Việc xác nhận giữ nguyên trạng thái thu tiền của lần thanh toán chung và không thay đổi đơn của gian hàng khác.

## Phạm vi kiểm thử

| Nhóm | Kết quả trên máy phát triển |
| --- | --- |
| Spring Boot và MySQL | 19 bài đạt. Có tranh mua máy cuối, gửi lại khi giao dịch trước vừa hoàn tất, khôi phục theo đúng người mua, tách lịch sử từng đơn, giá giả, mã sai, kho thiếu, đơn nhiều shop, quyền truy cập, cập nhật kho cũ, hủy lặp, giao thất bại, giới hạn trả hàng, đánh giá, địa chỉ, đổi mật khẩu, chữ ký webhook, đối soát, hoàn kho và xác nhận hoàn tiền từng đơn payOS |
| Chrome và API | Đạt luồng tìm kiếm, lọc, so sánh, yêu thích, đăng ký, giao nhanh, mã giảm, khôi phục hai đơn khi mất phản hồi và tải lại trang, xử lý COD, hủy, đánh giá, yêu cầu trả, lưu địa chỉ, đổi mật khẩu, mua ngay không thay đổi giỏ, duyệt gian hàng và đăng bán |
| Hiển thị | Kiểm tra trang chủ ở 320, 390, 768, 1024 và 1440 pixel. Kiểm tra luồng đặt hàng ở 390 pixel |

## Trước khi vận hành thương mại

Đây là môi trường phát triển một máy. Cần thay dữ liệu mẫu bằng danh mục, ảnh có quyền sử dụng, thông số và giá đã xác minh. Tách tài khoản mẫu khỏi môi trường thật, bổ sung xác thực liên hệ, khôi phục mật khẩu, giới hạn tần suất, HTTPS, quản lý bí mật, theo dõi, sao lưu và thử phục hồi. Cần đánh giá chịu tải, phân trang danh mục và đơn, di chuyển lược đồ theo phiên bản và kiểm thử bảo mật trước khi mở truy cập ngoài máy.

Cần chốt thỏa thuận người bán, xác minh gian hàng, trách nhiệm bảo hành, khiếu nại, dữ liệu cá nhân, thuế, hóa đơn, quy trình pháp lý và đối soát tiền. Phần mềm hiện chưa kết nối vận chuyển, gửi SMS/email, chia hoa hồng, tự động hoàn tiền hay tính công nợ. COD và xác nhận hoàn tiền hiện do người bán hoặc quản trị ghi nhận thủ công. Nếu thanh toán thiếu, thừa, đến muộn, hoặc một đơn trả trước giao thất bại, cần kiểm tra trực tiếp trên payOS trước khi xử lý tiền.
