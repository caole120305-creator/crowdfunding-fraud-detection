# CrowdTrust – Frontend mockup (HTML + CSS)

```
crowdtrust/
├── index.html        Trang chủ (Explorer)
├── graph.html        Đồ thị ví
├── alerts.html       Cảnh báo
├── simulation.html   Mô phỏng tấn công
├── api.html          API & tích hợp
├── detail.html       Chi tiết chiến dịch
├── admin.html        Dashboard Admin
└── css/style.css     Toàn bộ CSS (biến màu ở :root)
```

Mở bằng VS Code + extension Live Server (chuột phải `index.html` → Open with Live Server).

Phần "Thành phần dùng chung" trong `style.css` (.c, .m, .h, .chip, .pb, .sb, .bd, .row) là class đặt tên có nghĩa.
Các class `u1`, `u2`, … là kiểu riêng của từng phần tử được xuất tự động từ mockup, nên đổi tên dần khi refactor.
