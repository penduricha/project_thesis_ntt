import 'package:flutter/foundation.dart';

/// Ghi log và bắt lỗi tập trung.
///
/// FL-14 (đã sửa): bản cũ tự nhận là "Crashlytics/Sentry abstraction" nhưng chỉ `debugPrint`
/// — release build không gửi đi đâu cả. Giữ nguyên phạm vi (chưa có backend báo lỗi) nhưng
/// đổi tên tài liệu cho ĐÚNG và mở rộng danh sách che dữ liệu nhạy cảm: ngoài Bearer JWT,
/// còn `?ticket=` của WebSocket, mã TOTP, refresh token — những thứ lọt vào log qua
/// stack trace của Dio/Uri là rủi ro thật.
///
/// Khi nào cần crash report thật: thêm `sentry_flutter` và nối [_reportRemote] ở một chỗ.
class ErrorLogger {
  ErrorLogger._();

  static final List<RegExp> _patterns = [
    // Authorization: Bearer xxx
    RegExp(r'Bearer\s+[A-Za-z0-9\-._~+/]+=*', caseSensitive: false),
    // JWT thô xuất hiện đơn lẻ (3 segment base64url) — hay lọt trong message của DioException.
    RegExp(r'eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{4,}'),
    // key=value trong query/form: token, ticket, password, secret, otp, totp, code...
    RegExp(
      r'(password|secret|token|ticket|credential|api[_-]?key|otp|totp|code|refresh[_-]?token|access[_-]?token)'
      r'\s*[=:]\s*[^&\s,;]+',
      caseSensitive: false,
    ),
    // Mã số 6 chữ số đứng một cạnh chữ "code"/"OTP" trong câu mô tả lỗi tiếng Việt/Anh.
    RegExp(r'(?i)\b(mã|ma|otp|code|totp)\b[^0-9]{0,12}\b\d{6}\b'),
  ];

  /// Công khai để test được hành vi che dữ liệu (trước đây chỉ có assert "returnsNormally").
  @visibleForTesting
  static String sanitize(Object? error) {
    if (error == null) return '';
    var text = error.toString();
    for (final pattern in _patterns) {
      text = text.replaceAllMapped(pattern, (m) {
        final matched = m.group(0)!;
        // Giữ lại tên key (password=) nếu có, chỉ bỏ giá trị.
        final keyPrefix = RegExp(r'^[A-Za-z_\-]+\s*[=:]').firstMatch(matched)?.group(0);
        return keyPrefix == null ? '[REDACTED]' : '${keyPrefix.trimRight()}[REDACTED]';
      });
    }
    return text;
  }

  /// Log lỗi Flutter framework (rendering, build phase).
  static void logFlutterError(FlutterErrorDetails details) {
    final sanitizedMessage = sanitize(details.exception);
    if (kDebugMode) {
      FlutterError.presentError(details);
    } else {
      debugPrint('[ErrorLogger] Framework Error: $sanitizedMessage');
    }
  }

  /// Log ngoại lệ bất đồng bộ (Uncaught Async / PlatformDispatcher).
  static void logError(Object error, StackTrace stackTrace, {String? reason}) {
    final sanitizedError = sanitize(error);
    if (kDebugMode) {
      debugPrint('[ErrorLogger] Uncaught Async Error (${reason ?? 'No reason'}): $sanitizedError');
      debugPrint(stackTrace.toString());
    } else {
      // Stack trace ở release không che được gì thêm và vẫn có thể chứa URL đầy query
      // -> chỉ in dòng lỗi đã sanitize.
      debugPrint('[ErrorLogger] Production Uncaught Error: $sanitizedError');
    }
  }
}
