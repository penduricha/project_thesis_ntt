# QBank Mobile – Secure Admin & Authenticator App

Ứng dụng di động Flutter doanh nghiệp cung cấp hệ thống xác thực hai yếu tố (TOTP Authenticator), nhắn tin thời gian thực (Real-time Chat), và quản lý phiên đăng nhập an toàn kết nối với Spring Boot Backend.

---

## 🚀 Tính năng chính

1. **Xác thực Hai yếu tố (TOTP Authenticator):**
   * Quản lý mã OTP 6 chữ số theo thời gian thực với hiệu ứng vòng tròn đếm ngược (`_CountdownRing`).
   * Hỗ trợ kích hoạt khóa bí mật (Secret Key) trực tiếp từ server thông qua quy trình 3 bước bảo mật.
   * Tự động sinh và đính kèm mã TOTP khi đăng nhập giúp trải nghiệm 1 bước (Seamless 1-step Login).
   * Hỗ trợ vuốt trái để xóa (`Swipe-to-delete`) và khóa sinh trắc học (Biometric Lock).

2. **Nhắn tin Thời gian thực (Real-time Chat):**
   * Hỗ trợ chat 1-1 và chat nhóm, đồng bộ tin nhắn qua WebSocket sử dụng vé xác thực dùng một lần (`?ticket=...`).
   * Biểu tượng cảm xúc động (Animated Emoji Reactions), tạo nhóm, quản lý thành viên.
   * Giao diện tinh chỉnh chuẩn di động: phân cách thụt lề (`indent: 76`), cuộn quán tính mượt mà (`BouncingScrollPhysics`).

3. **Bảo mật Tối đa (Enterprise Security):**
   * Lưu trữ mã hóa phần cứng qua `FlutterSecureStorage` (Android Keystore / iOS Keychain) với cơ chế cô lập dữ liệu theo từng `adminId`.
   * Chống chụp màn hình và ẩn bản xem trước trong Task Switcher (`FLAG_SECURE`).
   * Ép buộc HTTPS ở chế độ Release, chặn cleartext traffic (`usesCleartextTraffic="false"`), chống ADB backup (`allowBackup="false"`).

4. **Đa ngôn ngữ & Tùy chỉnh (Multi-language & Theme):**
   * Hỗ trợ hoàn hảo **6 ngôn ngữ**: Tiếng Việt (`vi`), Tiếng Anh (`en`), Tiếng Trung (`zh`), Tiếng Hàn (`ko`), Tiếng Nhật (`ja`), Tiếng Tây Ban Nha (`es`).
   * Tùy chỉnh giao diện Sáng / Tối / Theo hệ thống (Light / Dark / System) đồng bộ với bảng màu `UI_Accept_v11.html`.

---

## 🛠️ Cấu trúc Dự án (Project Architecture)

Áp dụng mô hình **Feature-First Clean Architecture**:
* `lib/core/`: Tầng lõi (Appearance, Localization, Network, Security, Storage, Utils).
* `lib/features/authenticator/`: Module quản lý khóa TOTP và kích hoạt 2FA.
* `lib/features/chat/`: Module nhắn tin REST API & WebSocket.
* `lib/features/login/`: Module đăng nhập, xử lý lỗi, 2FA prompt.
* `lib/features/main_shell/`: Khung điều hướng chính (Nested Navigators qua `AppTabBar`, Drawer).
* `lib/features/settings/`: Cài đặt giao diện, ngôn ngữ và tùy chọn bảo mật.

---

## ⚙️ Hướng dẫn Cài đặt & Chạy ứng dụng

1. **Tạo file cấu hình môi trường:**
   Sao chép file mẫu `.env.example` thành `.env` tại thư mục gốc:
   ```bash
   cp .env.example .env
   ```
   Điều chỉnh cấu hình kết nối Spring Boot trong `.env` nếu cần.

2. **Cài đặt thư viện:**
   ```bash
   flutter pub get
   ```

3. **Khởi chạy ứng dụng:**
   * **Chạy trên Web (Chrome):**
     ```bash
     flutter run -d chrome --web-port 3000
     ```
   * **Chạy trên Máy ảo Android (Android Emulator):**
     ```bash
     flutter run
     ```
