# ==============================================================================
# STAGE 1: Build Flutter Web Application
# ==============================================================================
FROM ghcr.io/cirrusci/flutter:3.27.0 AS builder

WORKDIR /app

# Sao chép các tệp cấu hình dependencies trước để tận dụng Docker layer caching
COPY pubspec.yaml pubspec.lock ./
RUN flutter pub get

# Sao chép toàn bộ source code và tệp môi trường
COPY . .

# Khởi tạo build bản Web ở chế độ Release
RUN flutter build web --release

# ==============================================================================
# STAGE 2: Nginx Web Server nhẹ gọn nhẹ để phục vụ Web Client
# ==============================================================================
FROM nginx:alpine

# Sao chép cấu hình Nginx tùy chỉnh cho Flutter Single Page App (SPA)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Sao chép sản phẩm web đã build từ Stage 1 vào thư mục phục vụ của Nginx
COPY --from=builder /app/build/web /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
