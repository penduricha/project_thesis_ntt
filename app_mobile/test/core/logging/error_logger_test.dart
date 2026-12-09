import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/logging/error_logger.dart';

void main() {
  group('ErrorLogger Sanitization Tests', () {
    test('che Bearer token', () {
      final out = ErrorLogger.sanitize(
        'Error with token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def',
      );
      expect(out, isNot(contains('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')));
      expect(out, contains('[REDACTED]'));
    });

    test('che password/secret dạng key=value', () {
      final out = ErrorLogger.sanitize(
        'Login failed with password=SecretPassword123 and secret=Base32SecretKeyABC',
      );
      expect(out, isNot(contains('SecretPassword123')));
      expect(out, isNot(contains('Base32SecretKeyABC')));
      expect(out, contains('password='));
    });

    test('che vé WebSocket trong URL (FL-14)', () {
      final out = ErrorLogger.sanitize(
        'WebSocketException: wss://qbank.example.edu/api/mobile/chat/ws?ticket=9f2c1e7a-88b',
      );
      expect(out, isNot(contains('9f2c1e7a-88b')));
    });

    test('che refresh token / access token', () {
      final out = ErrorLogger.sanitize(
        'refreshToken=eyJhbGciOiJIUzI1Ni0000.aaa.bbb failed after retry',
      );
      expect(out, isNot(contains('eyJhbGciOiJIUzI1Ni0000')));
    });

    test('che mã TOTP 6 chữ số trong câu mô tả', () {
      final out = ErrorLogger.sanitize('TOTP code 482913 không hợp lệ');
      expect(out, isNot(contains('482913')));
    });

    test('log lỗi không ném exception', () {
      expect(
        () => ErrorLogger.logError('Error with token Bearer abc.def.ghi', StackTrace.empty),
        returnsNormally,
      );
    });
  });
}
