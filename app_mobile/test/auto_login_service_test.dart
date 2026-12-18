import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/core/storage/auth_storage.dart';
import 'package:my_flutter_app/features/login/data/model/auto_login_result.dart';
import 'package:my_flutter_app/features/login/data/service/auto_login_service.dart';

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
  test('access-token auto-login uses POST and maps 200 / 401', () async {
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client);
    addTearDown(() => client.close());

    adapter.respond(200, {'success': true, 'data': {'adminId': 7}});
    expect(await service.loginByAccessToken('access-token'), isA<AutoLoginSuccess>());
    expect(adapter.requests.single.method, 'POST');
    expect(adapter.requests.single.path, '/admin/auth/login/auto/access-token');
    expect(adapter.requests.single.headers['Authorization'], 'Bearer access-token');
    expect(adapter.requests.single.headers.containsKey('Idempotency-Key'), isFalse);
    expect(adapter.requests.single.data, isNull);

    adapter.respond(401, {'success': false, 'data': null});
    expect(await service.loginByAccessToken('expired-access'), isA<AutoLoginUnauthorized>());
    expect(adapter.requests.last.method, 'POST');
    expect(adapter.requests.last.headers['Authorization'], 'Bearer expired-access');

    adapter.failNetwork();
    expect(await service.loginByAccessToken('offline-access'), isA<AutoLoginFailure>());
    expect(adapter.requests.last.method, 'POST');
    expect(adapter.requests.last.path, '/admin/auth/login/auto/access-token');
    expect(adapter.requests.last.headers['Authorization'], 'Bearer offline-access');
  });

  test('refresh uses POST and retries an ambiguous response with the same idempotency key', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final authStorage = AuthStorage(storage: const FlutterSecureStorage());
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client, authStorage: authStorage);
    addTearDown(() => client.close());
    final expectedKey = await authStorage.getOrCreateRefreshIdempotencyKey('refresh-old');

    adapter.failNetwork(); // the server may have rotated the token before the reply was lost
    adapter.respond(200, {
      'success': true,
      'data': {'accessToken': 'access-new', 'refreshToken': 'refresh-new'},
    });

    final result = await service.loginByRefreshToken('refresh-old', adminId: 7);
    expect(result, isA<AutoLoginSuccess>());
    final success = result as AutoLoginSuccess;
    expect(success.newSession?.adminId, 7);
    expect(success.newSession?.accessToken, 'access-new');
    expect(success.newSession?.refreshToken, 'refresh-new');

    expect(adapter.requests, hasLength(2));
    for (final request in adapter.requests) {
      expect(request.method, 'POST');
      expect(request.path, '/admin/auth/login/auto/refresh-token');
      expect(request.headers['Authorization'], 'Bearer refresh-old');
      expect(request.headers['Idempotency-Key'], expectedKey);
      expect(request.data, isNull);
    }

    // Simulate process restart before the new pair was committed locally: the
    // secure-storage request ID remains stable, so the server can replay it.
    final restartedAuthStorage = AuthStorage(storage: const FlutterSecureStorage());
    expect(await restartedAuthStorage.getOrCreateRefreshIdempotencyKey('refresh-old'), expectedKey);
    adapter.respond(200, {
      'success': true,
      'data': {'accessToken': 'access-new', 'refreshToken': 'refresh-new'},
    });
    final replay = await AutoLoginService(dio: client, authStorage: restartedAuthStorage)
        .loginByRefreshToken('refresh-old', adminId: 7);
    expect(replay, isA<AutoLoginSuccess>());
    expect(adapter.requests.last.headers['Idempotency-Key'], expectedKey);
  });

  test('refresh 401 is not retried and network failure remains a failure', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final authStorage = AuthStorage(storage: const FlutterSecureStorage());
    final adapter = _Adapter();
    final client = _client(adapter);
    final service = AutoLoginService(dio: client, authStorage: authStorage);
    addTearDown(() => client.close());

    adapter.respond(401, {'success': false, 'data': null});
    expect(await service.loginByRefreshToken('revoked-refresh', adminId: 7),
        isA<AutoLoginUnauthorized>());
    expect(adapter.requests, hasLength(1));

    adapter.failNetwork();
    adapter.failNetwork();
    expect(await service.loginByRefreshToken('offline-refresh', adminId: 7),
        isA<AutoLoginFailure>());
    expect(adapter.requests, hasLength(3));
    expect(adapter.requests[1].headers['Idempotency-Key'],
        adapter.requests[2].headers['Idempotency-Key']);
  });
}
