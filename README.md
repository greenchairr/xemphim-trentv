# TV Cinema — Giao diện 10-Foot & Điều hướng Remote D-Pad

Ứng dụng xem phim tối ưu chuyên biệt cho màn hình TV (Smart TV Browser, Android TV, Tizen, webOS) và điều khiển từ xa (D-Pad).

## Các nâng cấp chính
1. **Lõi điều hướng D-Pad (`js/tv-nav.js`)**:
   - **Focus Stack**: Ghi nhớ chính xác vị trí thẻ phim/nút bấm trước khi mở Modal hoặc Player, tự động trả focus về đúng chỗ khi bấm `Back`.
   - **Focus Trap theo vùng**: Khóa vùng di chuyển bên trong Modal/Player đang mở, triệt tiêu hoàn toàn lỗi rớt focus ra nền.
   - **Chuẩn hóa phím Remote TV**: Hỗ trợ đầy đủ phím mũi tên, `Enter/OK`, `Back/Esc/Backspace` (bao gồm mã phím Tizen `10009`, webOS `461`) và các phím media (`Play/Pause`, `FastForward`, `Rewind`).
2. **Giao diện chuẩn rạp phim 10-Foot (`index.html`, `css/style.css`)**:
   - **Vùng an toàn Overscan**: Chừa lề an toàn xung quanh màn hình để không bị cắt góc trên TV đời cũ.
   - **Live Spotlight Preview**: Tự động hiển thị thông tin chi tiết (tên gốc, năm, chất lượng, số tập) ngay khi di chuyển D-Pad qua từng poster.
   - **Bộ lọc thân thiện Remote**: Thay thế hoàn toàn thẻ `<select>` gốc của trình duyệt bằng lưới chọn nhanh (`#filter-modal`), tránh kẹt phím trên TV.
   - **Tìm kiếm nhanh**: Lưu từ khóa tìm kiếm gần đây và gợi ý thể loại phổ biến để chọn bằng 1 lần bấm OK.
3. **Trình phát Video nâng cao (`js/player.js`, `js/storage.js`)**:
   - **Thanh tiến trình tua trực quan**: Hỗ trợ tua nhanh/lùi `±15s` bằng phím Trái/Phải cả khi ẩn lẫn hiện OSD, kèm thông báo Toast tức thì.
   - **Lưu & tiếp tục xem đúng mốc thời gian**: Tự động lưu giây đang xem dở và khôi phục khi mở lại phim.
   - **Đổi Server ngay trong Player & Tự chuyển tập tiếp theo**: Chuyển server dự phòng mà không cần thoát trình phát; tự động gợi ý chuyển tập ở 25 giây cuối.

## Chạy thử trên máy tính (Local Server)
```bash
cd tv-cinema-app
python -m http.server 8080
```
Mở `http://localhost:8080` và điều khiển bằng bàn phím: `▲ ▼ ◄ ►` (D-Pad), `Enter` (OK), `Backspace` / `Esc` (Back), `Space` (Play/Pause).

Link: https://greenchairr.github.io/xemphim-trentv/
