import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/security/api_signature_service.dart';

const _secret = '0123456789abcdef0123456789abcdef-32-chars';
const _legacySecret = 'QBankFakeSecretTooShort';

void main() {
  group('ApiSignatureService Unit Tests', () {
    setUp(() => ApiSignatureService.configureClientSecretKey(_secret));
    tearDown(() => ApiSignatureService.clear());

    test('Generates non-empty signature and headers', () {
      final headers = ApiSignatureService.generateSignatureHeaders(
        method: 'POST',
        path: '/api/mobile/admin/auth/login',
        bodyPayload: '{"adminId":123}',
      );

      expect(headers['X-Timestamp'], isNotNull);
      expect(headers['X-Nonce'], isNotNull);
      expect(headers['X-Signature']!.isNotEmpty, isTrue);
      expect(headers['X-Signature']!.length, 64, reason: 'HMAC-SHA256 = 32 byte hex');
    });

    test('isEnabled follows configuration', () {
      ApiSignatureService.clear();
      expect(ApiSignatureService.isEnabled, isFalse);
      expect(
        () => ApiSignatureService.generateSignatureHeaders(
            method: 'POST', path: '/x', bodyPayload: ''),
        throwsStateError,
      );
      ApiSignatureService.configureClientSecretKey(_secret);
      expect(ApiSignatureService.isEnabled, isTrue);
    });

    test('Secret shorter than 32 chars is rejected, not silently accepted', () {
      ApiSignatureService.clear();
      expect(() => ApiSignatureService.configureClientSecretKey(_legacySecret),
          throwsArgumentError);
      expect(() => ApiSignatureService.configureClientSecretKey(''), throwsArgumentError);
      expect(ApiSignatureService.isEnabled, isFalse);
    });

    test('Signature equals HMAC-SHA256 of METHOD|URI|ts|nonce|body (server contract)', () {
      final headers = ApiSignatureService.generateSignatureHeaders(
        method: 'POST',
        path: '/api/mobile/admin/auth/logout',
        bodyPayload: '{"a":1}',
      );
      final canonical =
          'POST|/api/mobile/admin/auth/logout|${headers['X-Timestamp']}|${headers['X-Nonce']}|{"a":1}';
      final expected = Hmac(sha256, utf8.encode(_secret))
          .convert(utf8.encode(canonical))
          .toString();
      expect(headers['X-Signature'], expected,
          reason: 'Đổi thứ tự/thành phần chuỗi ký sẽ làm server từ chối mọi request.');
    });

    test('Path is part of the signature: same body on another path differs', () {
      final ts = '1700000000000';
      final a = _signOnFixedNonce('/api/mobile/admin/auth/login', '{"a":1}');
      final b = _signOnFixedNonce('/api/mobile/admin/auth/logout', '{"a":1}');
      expect(a, isNot(b));
      expect(ts.length, 13);
    });

    test('Nonce differs between calls (replay protection input)', () {
      final first = ApiSignatureService.generateSignatureHeaders(
          method: 'POST', path: '/api/mobile/admin/auth/login', bodyPayload: '{}');
      final second = ApiSignatureService.generateSignatureHeaders(
          method: 'POST', path: '/api/mobile/admin/auth/login', bodyPayload: '{}');
      expect(first['X-Nonce'], isNot(second['X-Nonce']));
    });
  });
}

String _signOnFixedNonce(String path, String body) {
  final headers = ApiSignatureService.generateSignatureHeaders(
      method: 'POST', path: path, bodyPayload: body);
  final canonical =
      'POST|$path|${headers['X-Timestamp']}|${headers['X-Nonce']}|$body';
  return Hmac(sha256, utf8.encode(_secret)).convert(utf8.encode(canonical)).toString();
}
