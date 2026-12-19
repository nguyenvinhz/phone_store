# Quy trình nghiệp vụ MobiGo

## Tham chiếu quy trình bán lẻ

| Luồng công khai tham khảo | Cách vận hành tại MobiGo |
| --- | --- |
| Chọn giao tận nơi hoặc nhận tại cửa hàng, thanh toán khi nhận hoặc trực tuyến. [Hướng dẫn mua hàng CellphoneS](https://cellphones.com.vn/huong-dan-mua-hang-online) | Khách chọn điểm nhận được chủ cửa hàng mở, dùng thanh toán khi nhận hoặc payOS, và đến nhận sau khi đơn sẵn sàng. |
| Chọn tình trạng máy, xem giá dự kiến, kiểm tra máy và chốt giá thu. [Thu cũ đổi mới CellphoneS](https://cellphones.com.vn/thu-cu-doi-moi) | Chủ cửa hàng lưu riêng hai mức giá. Khách xác nhận mức chốt trước khi hai bên bàn giao và đối soát. |
| Tra cứu và xử lý bảo hành theo IMEI hoặc số sê-ri. [Tra cứu bảo hành CellphoneS](https://cellphones.com.vn/kiem-tra-thoi-han-bao-hanh) | Khách mở hồ sơ từ sản phẩm đã nhận và tra cứu trong tài khoản. Chủ cửa hàng xác minh máy và ghi lại từng bước tiếp nhận, kiểm tra và trả máy. |

MobiGo áp dụng quy trình bán lẻ trên với thiết kế và điều kiện kinh doanh của cửa hàng. Trả góp, phát hành hóa đơn điện tử và thông báo từ đơn vị vận chuyển cần tích hợp với đối tác tương ứng.

## Cửa hàng và phân quyền

MobiGo bán điện thoại trực tiếp. Chủ cửa hàng quản lý danh mục, giá, kho, đơn hàng và đối soát. Khách đăng ký được mua hàng, lưu địa chỉ, đổi mật khẩu, xem đơn của mình, hủy theo điều kiện, yêu cầu trả hàng và đánh giá những máy đã nhận.

| Tác nhân | Thao tác |
| --- | --- |
| Khách vãng lai | Tìm, lọc, so sánh tối đa ba mẫu, thêm vào giỏ và lưu yêu thích trên trình duyệt |
| Khách đã đăng nhập | Đặt hàng, thanh toán và quản lý thông tin cùng đơn mua của chính mình |
| Chủ cửa hàng | Thêm hoặc ẩn mẫu máy, đăng bán phiên bản, chỉnh giá và kho, xử lý đơn bán và xác nhận hoàn tiền bên ngoài |

Mọi quyền quản trị yêu cầu tài khoản chủ có mã 1 và vai trò ADMIN. Đăng ký công khai chỉ tạo khách mua hàng. Không có API đăng ký hay duyệt người bán. Hai tài khoản bán hàng mẫu cũ bị chặn đăng nhập. Những tài khoản khác từng có quyền bán chỉ còn quyền mua hàng. Phiên dùng cookie HttpOnly, SameSite=Lax. Thay đổi mật khẩu làm mất hiệu lực phiên cũ ở lần gọi tiếp theo.

Khi cập nhật dữ liệu cũ, mỗi tổ hợp mẫu máy, dung lượng và màu của kho mẫu được chuyển sang kho chủ một lần. Ưu tiên phiên bản đang bán, còn hàng, giá thấp hơn rồi mã nhỏ hơn. Bỏ qua tổ hợp đã có ở kho chủ, kể cả bản đã ẩn. Không cộng tồn kho trùng. Các dòng cũ được giữ để tra cứu lịch sử và đối soát. Giỏ cũ tham chiếu phiên bản đã ngừng bán cần xóa dòng đó rồi chọn lại.

## Danh mục và giỏ

- Một phiên bản được xác định bằng mẫu máy, dung lượng và màu. Cập nhật kho phải khớp số phiên bản hiện tại để tránh ghi đè thay đổi khi vừa bán máy.
- Chủ cửa hàng có thể chỉnh thông số và ảnh của mẫu máy, tìm phiên bản theo tên, màu và dung lượng, lọc phiên bản sắp hết hoặc hết hàng. Ngưỡng sắp hết là từ 1 đến 3 máy. Tên và đơn giá trên đơn đã đặt được lưu theo thời điểm mua.
- Giá hiển thị ưu tiên lựa chọn còn hàng rẻ nhất trong phạm vi lọc. Giá niêm yết không nhỏ hơn giá bán. Tiền dùng số nguyên đồng. Một mẫu có thể tạm hết hàng.
- Đặt từ giỏ mua tất cả dòng hợp lệ. Mua ngay chỉ mua phiên bản đang chọn, giữ nguyên giỏ. Giỏ và danh sách yêu thích lưu riêng theo người dùng trên trình duyệt. Khi đăng nhập, giỏ khách được hợp nhất. Chưa đồng bộ giỏ giữa thiết bị.
- Mua lại từ lịch sử thêm những phiên bản còn hàng theo giá và giới hạn kho hiện tại. Người mua xem số lượng thêm được trong giỏ trước khi đặt đơn. Khi giá hoặc tồn thay đổi trong lúc thanh toán, khách có thể cập nhật báo giá ngay trên trang và giữ thông tin giao hàng đã nhập.
- Thêm vào giỏ và báo giá chưa giữ hàng. Giới hạn 40 dòng, 1–10 máy mỗi phiên bản. Không cho phép lặp cùng phiên bản trong yêu cầu, mua bằng tài khoản chủ, sửa giá hoặc mua máy bị ẩn.

## Báo giá và đặt đơn

Một lượt mua tạo một đơn. Vận chuyển tiêu chuẩn dự kiến 3–5 ngày, miễn phí. Giao nhanh dự kiến 1–2 ngày, phí 50.000 đồng cho cả đơn. Nhận tại cửa hàng không tính phí giao. Mã MOBI200 giảm một lần 200.000 đồng khi tổng tiền hàng từ 10 triệu đồng. Mức giảm, ngưỡng, thời gian giao và đổi trả là chính sách mẫu cần xác nhận trước khi bán thật.

**Tổng phải trả = tổng số lượng × đơn giá từng dòng − giảm giá + phí vận chuyển.**

COD được thu khi giao. Với payOS, một mã thanh toán ứng với toàn bộ đơn. Ví dụ, hai máy giá 10 triệu và 9 triệu đồng, giao nhanh và áp dụng MOBI200 thì tổng thanh toán là 18.850.000 đồng.

Máy chủ xác nhận lại người mua, điện thoại, địa chỉ, giá và tồn. Khi đặt, máy chủ khóa các dòng theo thứ tự mã hàng, ghi đơn, lưu giá và tên phiên bản tại thời điểm mua rồi trừ kho trong cùng giao dịch. Một dòng lỗi khiến toàn bộ lần đặt thất bại. Mỗi lượt thanh toán có UUID gắn với tài khoản. Gửi lại cùng nội dung và UUID nhận lại mã đơn cũ, dùng UUID cũ cho nội dung khác bị từ chối.

Nếu mất phản hồi, trang thanh toán tra cứu các mã đơn của chính người mua theo UUID. Tải lại trong cùng thẻ vẫn khôi phục được lượt vừa gửi. Trình duyệt chỉ lưu mã lượt và danh sách mã hàng kèm số lượng của giỏ, không lưu biểu mẫu giao hàng trong dữ liệu khôi phục. Nếu tìm thấy đơn, trang chuyển sang lịch sử để khách kiểm tra và tiếp tục payOS nếu cần. Chỉ xóa giỏ khi nội dung vẫn trùng khớp với giỏ đã gửi. Khi đổi thiết bị hoặc đóng thẻ, hãy xem lịch sử trước khi mua lại.

### Nhận tại cửa hàng

- Chủ cửa hàng vào **Quản lý cửa hàng → Điểm nhận hàng**, nhập tên, địa chỉ và giờ mở cửa, rồi bật nhận đơn tại điểm đó. Chỉ điểm đang hoạt động xuất hiện khi thanh toán. Bản thử nghiệm không tự tạo địa chỉ bán lẻ.
- Báo giá và đặt đơn kiểm tra phiên bản thông tin điểm nhận. Nếu địa chỉ hoặc giờ mở cửa thay đổi trong lúc thanh toán, khách cần xác nhận lại. Tên, địa chỉ và giờ của đơn cũ được giữ theo thời điểm đặt.
- MobiGo quản lý kho chung. Chủ cửa hàng chỉ báo **Sẵn sàng nhận tại cửa hàng** khi đã chuẩn bị máy đúng điểm nhận. Khách theo dõi trạng thái và mang mã đơn khi đến nhận. Chủ cửa hàng xác nhận bàn giao và ghi nhận tiền tại quầy nếu khách chưa trả trước.
- Với đơn nhận tại cửa hàng đã sẵn sàng, khách có thể hủy nếu trả tại quầy. Khi khách không đến, chủ cửa hàng có thể kết thúc giữ hàng để trả tồn đúng một lần. Đơn đã trả qua payOS được đưa vào danh sách cần đối soát hoàn tiền.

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
| Chờ xác nhận | Khách hoặc chủ cửa hàng | Hủy đơn COD và nhập lý do | Hoàn kho đúng một lần |
| Chờ xác nhận | Chủ cửa hàng | Xác nhận | Giữ số lượng đã trừ |
| Đã xác nhận | Chủ cửa hàng | Giao hàng hoặc hủy COD kèm lý do | Hủy thì hoàn kho |
| Đang giao | Chủ cửa hàng | Xác nhận giao và thu tiền nếu là COD | Không thu thêm với payOS |
| Đang giao | Chủ cửa hàng | Xác nhận giao thất bại và đã nhận lại máy | Hoàn kho, không thu COD |
| Giao thất bại, đã trả payOS | Chủ cửa hàng | Ghi mã đối soát sau khi đã hoàn tiền bên ngoài | Chỉ ghi nhận cho đơn này, không hoàn kho lần hai |
| Đã giao | Khách | Yêu cầu trả toàn đơn trong 7 ngày | Chờ chủ cửa hàng kiểm tra |
| Đang yêu cầu trả | Chủ cửa hàng | Từ chối kèm lý do hoặc xác nhận đã hoàn tiền kèm mã đối soát | Hoàn tiền bằng nghiệp vụ ngoài hệ thống. Kiểm định máy trước khi nhập kho thủ công |

Mỗi bước có lịch sử thời gian, người thực hiện và lý do nếu cần. Khách đã nhận được hàng mới có thể đánh giá, mỗi dòng một lần.

Bộ lọc **Cần đối soát hoàn tiền** hiển thị những đơn đã trả payOS, giao thất bại và đã nhập lại hàng. Quản trị viên kiểm tra giao dịch gốc, số tiền của từng đơn và chứng từ hoàn bên ngoài trước khi ghi mã nội bộ. Mã xuất hiện trong lịch sử đơn nên không chứa dữ liệu cá nhân hoặc ngân hàng. Việc xác nhận giữ nguyên trạng thái thu tiền của lần thanh toán chung và không thay đổi các đơn khác.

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

Đây là môi trường phát triển một máy. Cần thay dữ liệu mẫu bằng danh mục, ảnh có quyền sử dụng, thông số và giá đã xác minh. Tách tài khoản mẫu khỏi môi trường thật, bổ sung xác thực liên hệ, khôi phục mật khẩu, giới hạn tần suất, HTTPS, quản lý bí mật, theo dõi, sao lưu và thử phục hồi. Cần đánh giá chịu tải, phân trang danh mục và đơn, di chuyển lược đồ theo phiên bản và kiểm thử bảo mật trước khi mở truy cập ngoài máy.

Cần chốt trách nhiệm bảo hành, khiếu nại, dữ liệu cá nhân, thuế, hóa đơn, quy trình pháp lý và đối soát tiền. Phần mềm hiện chưa kết nối vận chuyển, gửi SMS/email, tự động hoàn tiền hay tính công nợ. COD và xác nhận hoàn tiền hiện do chủ cửa hàng ghi nhận thủ công. Nếu thanh toán thiếu, thừa, đến muộn, hoặc một đơn trả trước giao thất bại, cần kiểm tra trực tiếp trên payOS trước khi xử lý tiền.
