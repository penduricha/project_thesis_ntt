import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/security/api_signature_service.dart';

void main() {
  group('ApiSignatureService Unit Tests', () {
    test('Generates non-empty signature and headers', () {
      final headers = ApiSignatureService.generateSignatureHeaders(
        method: 'POST',
        path: '/admin/auth/login',
        bodyPayload: '{"adminId":123}',
      );

      expect(headers['X-Timestamp'], isNotNull);
      expect(headers['X-Nonce'], isNotNull);
      expect(headers['X-Signature'], isNotNull);
      expect(headers['X-Signature']!.isNotEmpty, isTrue);
    });
  });
}
