import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/features/login/data/model/admin_account.dart';
import 'package:my_flutter_app/features/login/data/model/login_result.dart';
import 'package:my_flutter_app/features/login/data/service/login_service.dart';

const _sid = 'a9c62262-bdd5-43a9-8a3b-f89bc0c3a870';

String _jwt(int adminId, String sessionId, String type, String jti) {
  String encode(Object value) => base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${encode({'alg': 'test'})}.${encode({
    'sub': '$adminId', 'client': 'MOBILE', 'session_id': sessionId,
    'token_type': type, 'jti': jti, 'exp': 4102444800,
  })}.test-signature';
}

class _Adapter implements HttpClientAdapter {
  _Adapter(this.body);
  final Map<String, dynamic> body;
  int requests = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests++;
    return ResponseBody.fromString(jsonEncode(body), 200,
        headers: {Headers.contentTypeHeader: ['application/json']});
  }

  @override
  void close({bool force = false}) {}
}

Dio _client(_Adapter adapter) => Dio(BaseOptions(
      baseUrl: 'https://example.invalid/api/mobile',
      validateStatus: (status) => status != null && status < 500,
    ))..httpClientAdapter = adapter;

AdminLogin _request() => const AdminLogin(
      adminId: 7,
      password: 'test-password',
      deviceName: 'test',
      platform: 'TEST',
    );

void main() {
  test('login accepts only a correlated ACCESS/REFRESH pair for the requested account', () async {
    final adapter = _Adapter({
      'success': true,
      'data': {
        'adminId': 7,
        'adminName': 'Test Admin',
        'accessToken': _jwt(7, _sid, 'ACCESS', 'access-1'),
        'refreshToken': _jwt(7, _sid, 'REFRESH', 'refresh-1'),
      },
    });
    final dio = _client(adapter);
    addTearDown(() => dio.close());

    final result = await LoginService(dio: dio).login(_request());
    expect(result, isA<LoginSuccess>());
    final session = (result as LoginSuccess).session;
    expect(session.hasCorrelatedTokenPair, isTrue);
    expect(session.adminId, 7);
    expect(session.adminName, 'Test Admin');
  });

  test('login rejects server account mismatch and split token sessions', () async {
    for (final body in <Map<String, dynamic>>[
      {
        'success': true,
        'data': {
          'adminId': 8,
          'accessToken': _jwt(8, _sid, 'ACCESS', 'access-1'),
          'refreshToken': _jwt(8, _sid, 'REFRESH', 'refresh-1'),
        },
      },
      {
        'success': true,
        'data': {
          'adminId': 7,
          'accessToken': _jwt(7, _sid, 'ACCESS', 'access-1'),
          'refreshToken': _jwt(7, 'b9c62262-bdd5-43a9-8a3b-f89bc0c3a870', 'REFRESH', 'refresh-1'),
        },
      },
      {
        'success': true,
        'data': {
          'adminId': 7,
          'accessToken': _jwt(7, _sid, 'REFRESH', 'wrong-type'),
          'refreshToken': _jwt(7, _sid, 'REFRESH', 'refresh-1'),
        },
      },
      {
        'success': true,
        'data': {
          'accessToken': _jwt(7, _sid, 'ACCESS', 'access-1'),
          'refreshToken': _jwt(7, _sid, 'REFRESH', 'refresh-1'),
        },
      },
    ]) {
      final adapter = _Adapter(body);
      final dio = _client(adapter);
      final result = await LoginService(dio: dio).login(_request());
      expect(result, isA<LoginFailure>());
      expect(adapter.requests, 1);
      dio.close();
    }
  });
}
