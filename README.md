# TV Cinema (v3) — Chuẩn 10-Foot, Song Song D-Pad & Con Trỏ Ảo, Toàn Màn Hình Ẩn URL

Ứng dụng xem phim tối ưu cho trình duyệt Smart TV (Samsung Tizen, LG webOS, Android TV, remote đời cũ chỉ có con trỏ ảo).

## Những điểm đã xử lý & rà soát rủi ro ở bản v3
1. **Song song D-Pad & Con trỏ ảo không xung đột (`js/tv-nav.js`, `js/main.js`)**:
   - **Chống giật/nhảy focus (Focus Ping-Pong):** Tách rõ trạng thái tương tác gần nhất (`keyboard` vs `pointer`). Khi điều hướng bằng phím mũi tên, tự động khóa phản hồi `mouseover` trong 250ms và chỉ nhận chế độ con trỏ khi tọa độ con trỏ thực sự dịch chuyển (`> 6px`).
   - **Tự động cuộn mép màn hình (Edge Auto-Scroll):** Khi dùng remote đời cũ đẩy con trỏ ảo chạm mép trên/dưới (~9% màn hình), ứng dụng tự động cuộn mượt danh sách phim hoặc nội dung bên trong Modal đang mở (tự tắt hoàn toàn khi đang phát video để không ảnh hưởng OSD).
   - **Neo Focus thông minh:** Giữ focus không bị rơi về `body` khi không gõ tìm kiếm hoặc không phát iframe.
2. **Ẩn thanh URL trình duyệt TV khi xem phim (`js/tv-nav.js`, `js/player.js`, `manifest.json`)**:
   - **Fullscreen trên `document.documentElement`:** Khắc phục rủi ro gọi Fullscreen nhầm trên `#app` làm mất lớp `#player-overlay`. Toàn bộ OSD tùy chỉnh, hộp thoại lỗi, gợi ý tập tiếp theo đều hiển thị đầy đủ trên nền toàn màn hình.
   - **Tự động bật Fullscreen khi bấm phát phim** và **nút `⛶ Toàn màn hình`** ngay trên thanh tiêu đề lẫn trong Player OSD. Ghi nhớ xem người dùng bật Fullscreen thủ công hay do Player tự bật để khi bấm `Back` thoát phim không làm mất chế độ toàn màn hình nếu người dùng muốn giữ.
   - **Hỗ trợ PWA (`manifest.json` với `"display": "fullscreen"`):** Ghim ra màn hình chính TV để mở không bao giờ hiện thanh địa chỉ.
3. **Trình phát Video tối ưu cho cả remote đời cũ (`js/player.js`, `css/style.css`)**:
   - Thêm cụm nút tua linh hoạt: **`⏪ -30s`**, **`⏪ -15s`**, **`⏩ +15s`**, **`⏩ +30s`**, thanh tiến trình lớn dễ bấm bằng con trỏ ảo.
   - Bấm vào vùng trống màn hình video để bật/tắt nhanh thanh OSD (có lọc chống xung đột khi bấm vào nút điều khiển).
   - Đổi Server ngay trong Player, lưu tiến độ từng tập và gợi ý tự chuyển tập tiếp theo ở 25 giây cuối.

## Chạy thử trên máy tính (Local Server)
```bash
cd tv-cinema-app
python -m http.server 8080
```
Mở `http://localhost:8080` để test cả chuột (mô phỏng con trỏ ảo TV) và bàn phím (`▲ ▼ ◄ ►`, `Enter`, `Backspace`/`Esc`, `Space`).
