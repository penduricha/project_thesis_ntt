import 'package:flutter/foundation.dart';

/// Dịch vụ ghi log và báo cáo lỗi tập trung (Error Logging & Crashlytics/Sentry abstraction).
/// Tự động làm sạch (sanitize) dữ liệu nhạy cảm trước khi ghi log hoặc gửi lên Crash Reporting.
class ErrorLogger {
  ErrorLogger._();

  static String _sanitize(Object? error) {
    if (error == null) return '';
    final text = error.toString();
    return text
        .replaceAll(RegExp(r'Bearer\s+[A-Za-z0-9\-._~+/]+=*', caseSensitive: false), 'Bearer [REDACTED]')
        .replaceAll(RegExp(r'(password|secret|token|credential|api_key)=[^&\s,]+', caseSensitive: false), r'$1=[REDACTED]');
  }

  /// Ghi log lỗi Flutter Framework (UI rendering errors, build phase errors).
  static void logFlutterError(FlutterErrorDetails details) {
    final sanitizedMessage = _sanitize(details.exception);
    if (kDebugMode) {
      FlutterError.presentError(details);
    } else {
      debugPrint('[ErrorLogger] Framework Error: $sanitizedMessage');
    }
  }

  /// Ghi log ngoại lệ bất đồng bộ (Uncaught Async Exceptions / PlatformDispatcher errors).
  static void logError(Object error, StackTrace stackTrace, {String? reason}) {
    final sanitizedError = _sanitize(error);
    if (kDebugMode) {
      debugPrint('[ErrorLogger] Uncaught Async Error (${reason ?? 'No reason'}): $sanitizedError');
      debugPrint(stackTrace.toString());
    } else {
      debugPrint('[ErrorLogger] Production Uncaught Error: $sanitizedError');
    }
  }
}
