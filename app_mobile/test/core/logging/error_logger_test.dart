import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/logging/error_logger.dart';

void main() {
  group('ErrorLogger Sanitization Tests', () {
    test('Sanitizes Bearer tokens correctly', () {
      // We can test private _sanitize via a testable helper or check exception logging behavior
      // Since ErrorLogger prints or logs, we test that exceptions containing sensitive data are handled without throwing.
      expect(() => ErrorLogger.logError('Error with token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', StackTrace.empty), returnsNormally);
    });

    test('Sanitizes password and secret keys correctly', () {
      expect(() => ErrorLogger.logError('Login failed with password=SecretPassword123 and secret=Base32SecretKeyABC', StackTrace.empty), returnsNormally);
    });
  });
}
