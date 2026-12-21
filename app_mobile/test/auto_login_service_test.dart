import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/core/storage/auth_storage.dart';
import 'package:my_flutter_app/features/login/data/model/auto_login_result.dart';
import 'package:my_flutter_app/features/login/data/service/auto_login_service.dart';

const _sessionA = 'a9c62262-bdd5-43a9-8a3b-f89bc0c3a870';

String _jwt(int adminId, String sessionId, String type, String jti) {
  String encode(Object value) => base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${encode({'alg': 'test'})}.${encode({
    'sub': '$adminId',
    'client': 'MOBILE',
    'session_id': sessionId,
    'token_type': type,
    'jti': jti,
    'exp': 4102444800,
  })}.test-signature';
}

AuthSession _session(String refreshLabel, {String version = 'old'}) => AuthSession(
      adminId: 7,
      accessToken: _jwt(7, _sessionA, 'ACCESS', 'access-$version'),
      refreshToken: _jwt(7, _sessionA, 'REFRESH', refreshLabel),
    );

Map<String, String> _pair(String version) => {
      'accessToken': _jwt(7, _sessionA, 'ACCESS', 'access-$version'),
      'refreshToken': _jwt(7, _sessionA, 'REFRESH', 'refresh-$version'),
    };

class _Reply {
  const _Reply.response(this.statusCode, this.body) : networkFailure = false;
  const _Reply.networkFailure()
      : statusCode = null,
        body = null,
        networkFailure = true;

  final int? statusCode;
  final String? body;
  final bool networkFailure;
}

class _Adapter implements HttpClientAdapter {
  final replies = <_Reply>[];
  final requests = <RequestOptions>[];

  void respond(int statusCode, Map<String, dynamic> body) =>
      replies.add(_Reply.response(statusCode, jsonEncode(body)));

  void failNetwork() => replies.add(const _Reply.networkFailure());

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final reply = replies.removeAt(0);
    if (reply.networkFailure) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      );
    }
    return ResponseBody.fromString(
      reply.body!,
      reply.statusCode!,
      headers: {Headers.contentTypeHeader: ['application/json']},
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio _client(_Adapter adapter) => Dio(BaseOptions(
      baseUrl: 'https://example.invalid/api/mobile',
      validateStatus: (status) => status != null && status < 500,
    ))..httpClientAdapter = adapter;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('access-token auto-login uses POST and matches server account identity', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client);
    addTearDown(() => client.close());

    adapter.respond(200, {'success': true, 'data': {'adminId': 7}});
    final access = _session('refresh-old').accessToken;
    expect(await service.loginByAccessToken(access, expectedAdminId: 7), isA<AutoLoginSuccess>());
    expect(adapter.requests.single.method, 'POST');
    expect(adapter.requests.single.path, '/admin/auth/login/auto/access-token');
    expect(adapter.requests.single.headers['Authorization'], 'Bearer $access');
    expect(adapter.requests.single.headers.containsKey('Idempotency-Key'), isFalse);
    expect(adapter.requests.single.data, isNull);

    adapter.respond(200, {'success': true, 'data': {'adminId': 8}});
    expect(await service.loginByAccessToken(access, expectedAdminId: 7), isA<AutoLoginFailure>());

    adapter.respond(401, {'success': false, 'data': null});
    expect(await service.loginByAccessToken(access, expectedAdminId: 7), isA<AutoLoginUnauthorized>());
    expect(adapter.requests.last.method, 'POST');
    expect(adapter.requests.last.headers['Authorization'], 'Bearer $access');

    adapter.failNetwork();
    expect(await service.loginByAccessToken(access, expectedAdminId: 7), isA<AutoLoginFailure>());
    expect(adapter.requests.last.method, 'POST');
  });

  test('access-token auto-login rejects a stored-account mismatch before HTTP', () async {
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client);
    addTearDown(() => client.close());

    final result = await service.loginByAccessToken(
      _session('refresh-old').accessToken,
      expectedAdminId: 8,
    );
    expect(result, isA<AutoLoginFailure>());
    expect(adapter.requests, isEmpty);
  });

  test('refresh retries ambiguous response with same idempotency key after restart', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final authStorage = AuthStorage(storage: const FlutterSecureStorage());
    final current = _session('refresh-old');
    await authStorage.saveSession(current);
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client, authStorage: authStorage);
    addTearDown(() => client.close());
    final expectedKey = await authStorage.getOrCreateRefreshIdempotencyKey(current.refreshToken);

    adapter.failNetwork(); // the server may have rotated before the reply was lost
    adapter.respond(200, {'success': true, 'data': {'adminId': 7, ..._pair('new')}});

    final result = await service.loginByRefreshToken(current.refreshToken, adminId: 7);
    expect(result, isA<AutoLoginSuccess>());
    final success = result as AutoLoginSuccess;
    expect(success.newSession?.adminId, 7);
    expect(success.newSession?.accessToken, _pair('new')['accessToken']);
    expect(success.newSession?.refreshToken, _pair('new')['refreshToken']);

    expect(adapter.requests, hasLength(2));
    for (final request in adapter.requests) {
      expect(request.method, 'POST');
      expect(request.path, '/admin/auth/login/auto/refresh-token');
      expect(request.headers['Authorization'], 'Bearer ${current.refreshToken}');
      expect(request.headers['Idempotency-Key'], expectedKey);
      expect(request.data, isNull);
    }

    // Simulate restart before the rotated pair was committed. The complete
    // versioned record keeps the old refresh token and replay ID together.
    final restartedAuthStorage = AuthStorage(storage: const FlutterSecureStorage());
    expect(await restartedAuthStorage.getOrCreateRefreshIdempotencyKey(current.refreshToken), expectedKey);
    adapter.respond(200, {'success': true, 'data': {'adminId': 7, ..._pair('new')}});
    final replay = await AutoLoginService(dio: client, authStorage: restartedAuthStorage)
        .loginByRefreshToken(current.refreshToken, adminId: 7);
    expect(replay, isA<AutoLoginSuccess>());
    expect(adapter.requests.last.headers['Idempotency-Key'], expectedKey);
  });

  test('refresh rejects a server pair for a different account or session', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final authStorage = AuthStorage(storage: const FlutterSecureStorage());
    final current = _session('refresh-old');
    await authStorage.saveSession(current);
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client, authStorage: authStorage);
    addTearDown(() => client.close());

    final List<Map<String, dynamic>> invalidBodies = [
      {
        'success': true,
        'data': {
          'adminId': 8,
          'accessToken': _jwt(8, _sessionA, 'ACCESS', 'access-other-admin'),
          'refreshToken': _jwt(8, _sessionA, 'REFRESH', 'refresh-other-admin'),
        },
      },
      {
        'success': true,
        'data': {
          'adminId': 7,
          'accessToken': _jwt(7, _sessionA, 'ACCESS', 'access-current'),
          'refreshToken': _jwt(7, 'b9c62262-bdd5-43a9-8a3b-f89bc0c3a870', 'REFRESH', 'refresh-other-session'),
        },
      },
    ];
    for (final body in invalidBodies) {
      // 200 responses with an invalid binding are ambiguous; replay must use
      // the exact same idempotency key and still never produce a session.
      adapter.respond(200, body);
      adapter.respond(200, body);
      expect(await service.loginByRefreshToken(current.refreshToken, adminId: 7),
          isA<AutoLoginFailure>());
    }
    expect(adapter.requests, hasLength(4));
    expect(adapter.requests[0].headers['Idempotency-Key'],
        adapter.requests[1].headers['Idempotency-Key']);
    expect(adapter.requests[2].headers['Idempotency-Key'],
        adapter.requests[3].headers['Idempotency-Key']);
    expect((await authStorage.readSession())?.refreshToken, current.refreshToken);
  });

  test('refresh 401 is not retried and network retry reuses its ID', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final authStorage = AuthStorage(storage: const FlutterSecureStorage());
    var current = _session('revoked-refresh');
    await authStorage.saveSession(current);
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client, authStorage: authStorage);
    addTearDown(() => client.close());

    adapter.respond(401, {'success': false, 'data': null});
    expect(await service.loginByRefreshToken(current.refreshToken, adminId: 7),
        isA<AutoLoginUnauthorized>());
    expect(adapter.requests, hasLength(1));

    current = _session('offline-refresh', version: 'offline');
    await authStorage.saveSession(current);
    adapter.failNetwork();
    adapter.failNetwork();
    expect(await service.loginByRefreshToken(current.refreshToken, adminId: 7),
        isA<AutoLoginFailure>());
    expect(adapter.requests, hasLength(3));
    expect(adapter.requests[1].headers['Idempotency-Key'],
        adapter.requests[2].headers['Idempotency-Key']);
  });
}
