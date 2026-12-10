import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/network/signature_interceptor.dart';
import 'package:app_mobile/core/security/api_signature_service.dart';

const _secret = '0123456789abcdef0123456789abcdef-32-chars';

/// Chặn request sau khi [ApiSignatureInterceptor] chạy để đọc headers đã gắn.
class _SpyInterceptor extends Interceptor {
  RequestOptions? captured;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    captured = options;
    handler.reject(DioException(requestOptions: options, type: DioExceptionType.cancel));
  }
}

Future<RequestOptions?> _signRequest(RequestOptions options) async {
  final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:8080/api/mobile'));
  final spy = _SpyInterceptor();
  dio.interceptors
    ..add(ApiSignatureInterceptor())
    ..add(spy);
  try {
    await dio.fetch(options);
  } on DioException catch (_) {
    // spy chặn có chủ đích
  }
  return spy.captured;
}

String _expectedSignature(String canonical) =>
    Hmac(sha256, utf8.encode(_secret)).convert(utf8.encode(canonical)).toString();

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('ApiSignatureInterceptor', () {
    setUp(() => ApiSignatureService.configureClientSecretKey(_secret));
    tearDown(() => ApiSignatureService.clear());

    test('không ký khi chưa cấu hình khóa', () async {
      ApiSignatureService.clear();
      final captured = await _signRequest(
        RequestOptions(path: '/admin/auth/login', method: 'POST', data: {'adminId': 1}),
      );
      expect(captured, isNotNull);
      expect(captured!.headers.containsKey('X-Signature'), isFalse);
    });

    test('POST được ký và body là đúng chuỗi đã ký', () async {
      final captured = await _signRequest(
        RequestOptions(
            path: '/admin/auth/login', method: 'POST', data: {'adminId': 2500021775}),
      );
      expect(captured!.headers['X-Signature'], isNotNull);
      expect(captured.headers['X-Nonce'], isNotNull);
      expect(captured.headers['X-Timestamp'], isNotNull);
      expect(captured.data, '{"adminId":2500021775}',
          reason: 'Ký xong phải gửi đúng chuỗi đã ký, không để Dio encode lại.');
    });

    test('chữ ký phủ URI path đầy đủ (gồm /api)', () async {
      final captured = await _signRequest(
        RequestOptions(path: '/admin/auth/login', method: 'POST', data: <String, dynamic>{}),
      );
      final canonical = 'POST|/api/mobile/admin/auth/login|'
          '${captured!.headers['X-Timestamp']}|${captured.headers['X-Nonce']}|{}';
      expect(captured.headers['X-Signature'], _expectedSignature(canonical));
    });

    test('GET không bị ký', () async {
      final captured =
          await _signRequest(RequestOptions(path: '/chat/conversations', method: 'GET'));
      expect(captured!.headers.containsKey('X-Signature'), isFalse);
    });

    test('DELETE không body ký chuỗi rỗng', () async {
      final captured = await _signRequest(
        RequestOptions(path: '/chat/conversations/1', method: 'DELETE'),
      );
      expect(captured!.headers['X-Signature'], isNotNull);
      expect(captured.data, '');
      final canonical = 'DELETE|/api/mobile/chat/conversations/1|'
          '${captured.headers['X-Timestamp']}|${captured.headers['X-Nonce']}|';
      expect(captured.headers['X-Signature'], _expectedSignature(canonical));
    });
  });
}
