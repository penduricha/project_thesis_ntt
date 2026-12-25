import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/core/security/refresh_idempotency.dart';
import 'package:my_flutter_app/core/storage/auth_storage.dart';

const _sessionA = 'a9c62262-bdd5-43a9-8a3b-f89bc0c3a870';
const _sessionB = 'a9c62262-bdd5-43a9-8a3b-f89bc0c3a871';

String _jwt(int adminId, String sessionId, String tokenType, String jti) {
  String encode(Object value) => base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${encode({'alg': 'test'})}.${encode({
    'sub': '$adminId',
    'client': 'MOBILE',
    'session_id': sessionId,
    'token_type': tokenType,
    'jti': jti,
    'exp': 4102444800,
  })}.test-signature';
}

AuthSession _session(int adminId, String sessionId, String version) => AuthSession(
      adminId: adminId,
      accessToken: _jwt(adminId, sessionId, 'ACCESS', 'a-$version'),
      refreshToken: _jwt(adminId, sessionId, 'REFRESH', 'r-$version'),
      adminName: 'Admin $adminId',
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('late refresh cannot restore a cleared session', () async {
    final storage = AuthStorage();
    final original = _session(1, _sessionA, 'old');
    final rotated = _session(1, _sessionA, 'new');
    await storage.saveSession(original);
    await storage.clearSession();
    expect(await storage.saveSessionIfCurrent(original.refreshToken, rotated), isFalse);
    expect(await storage.readSession(), isNull);
  });

  test('stale refresh rejection cannot clear a newer session', () async {
    final storage = AuthStorage();
    final newer = _session(1, _sessionB, 'new');
    await storage.saveSession(newer);
    expect(await storage.clearSessionIfCurrent(_session(1, _sessionA, 'old').refreshToken), isFalse);
    expect((await storage.readSession())?.refreshToken, newer.refreshToken);
  });

  test('superseded login cannot replace the newer session', () async {
    final storage = AuthStorage();
    final first = AuthStorage.beginLogin();
    final second = AuthStorage.beginLogin();
    final newer = _session(2, _sessionB, 'new');
    expect(await storage.saveLoginIfCurrent(second, newer), isTrue);
    expect(await storage.saveLoginIfCurrent(first, _session(1, _sessionA, 'old')), isFalse);
    expect((await storage.readSession())?.adminId, 2);
  });

  test('logout intent invalidates an in-flight login', () async {
    final storage = AuthStorage();
    final generation = AuthStorage.beginLogin();
    AuthStorage.invalidatePendingLogins();
    expect(await storage.saveLoginIfCurrent(generation, _session(1, _sessionA, 'old')), isFalse);
  });

  test('session and refresh replay metadata use one versioned secure record', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'one');
    await storage.saveSession(original);
    final raw = await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey);
    expect(raw, isNotNull);
    final record = jsonDecode(raw!) as Map<String, dynamic>;
    expect(record['version'], 2);
    expect(record['state'], 'active');
    expect(record['accessToken'], original.accessToken);
    expect(record['refreshToken'], original.refreshToken);
    expect(await const FlutterSecureStorage().read(key: AuthStorage.accessTokenKey), isNull);
    expect(await const FlutterSecureStorage().read(key: AuthStorage.refreshTokenKey), isNull);

    final requestIds = await Future.wait([
      storage.getOrCreateRefreshIdempotencyKey(original.refreshToken),
      AuthStorage().getOrCreateRefreshIdempotencyKey(original.refreshToken),
    ]);
    final requestId = requestIds.first;
    expect(requestIds.toSet(), {requestId});
    final withRequest = jsonDecode(
      (await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey))!,
    ) as Map<String, dynamic>;
    expect((withRequest['refreshRequest'] as Map)['id'], requestId);

    final rotated = _session(7, _sessionA, 'two');
    expect(await storage.saveSessionIfCurrent(original.refreshToken, rotated), isTrue);
    expect(await storage.getOrCreateRefreshIdempotencyKey(rotated.refreshToken), isNot(requestId));
  });

  test('mismatched account/session or token types are rejected before persistence', () async {
    final storage = AuthStorage();
    final a = _session(1, _sessionA, 'a');
    final other = _session(1, _sessionB, 'b');
    await expectLater(
      storage.saveSession(AuthSession(
        adminId: 1,
        accessToken: a.accessToken,
        refreshToken: other.refreshToken,
      )),
      throwsFormatException,
    );
    await expectLater(
      storage.saveSession(AuthSession(
        adminId: 2,
        accessToken: a.accessToken,
        refreshToken: a.refreshToken,
      )),
      throwsFormatException,
    );
    expect(await storage.readSession(), isNull);
    expect(await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey), isNull);
  });

  test('valid legacy keys migrate to the record and are deleted', () async {
    final legacy = _session(9, _sessionA, 'legacy');
    FlutterSecureStorage.setMockInitialValues({
      AuthStorage.adminIdKey: '9',
      AuthStorage.adminNameKey: 'Admin 9',
      AuthStorage.accessTokenKey: legacy.accessToken,
      AuthStorage.refreshTokenKey: legacy.refreshToken,
    });
    final storage = AuthStorage();
    final restored = await storage.readSession();
    expect(restored?.identity, legacy.identity);
    expect(restored?.adminName, 'Admin 9');
    expect(await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey), isNotNull);
    expect(await const FlutterSecureStorage().read(key: AuthStorage.accessTokenKey), isNull);
    expect(await const FlutterSecureStorage().read(key: AuthStorage.refreshTokenKey), isNull);
  });

  test('valid legacy refresh replay state migrates with the token pair', () async {
    final legacy = _session(5, _sessionA, 'legacy');
    final requestId = newRefreshIdempotencyKey();
    FlutterSecureStorage.setMockInitialValues({
      AuthStorage.adminIdKey: '5',
      AuthStorage.accessTokenKey: legacy.accessToken,
      AuthStorage.refreshTokenKey: legacy.refreshToken,
      'refresh_request_state': '${refreshTokenFingerprint(legacy.refreshToken)}:$requestId',
    });

    final storage = AuthStorage();
    expect((await storage.readSession())?.identity, legacy.identity);
    expect(await storage.getOrCreateRefreshIdempotencyKey(legacy.refreshToken), requestId);
    final record = jsonDecode(
      (await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey))!,
    ) as Map<String, dynamic>;
    expect((record['refreshRequest'] as Map)['id'], requestId);
  });

  test('partial or mismatched legacy state is tombstoned and never reused', () async {
    final a = _session(1, _sessionA, 'legacy-a');
    final b = _session(1, _sessionB, 'legacy-b');
    FlutterSecureStorage.setMockInitialValues({
      AuthStorage.adminIdKey: '1',
      AuthStorage.accessTokenKey: a.accessToken,
      AuthStorage.refreshTokenKey: b.refreshToken,
    });
    final storage = AuthStorage();
    expect(await storage.readSession(), isNull);
    final raw = await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey);
    expect(jsonDecode(raw!)['state'], 'signed_out');
    expect(await const FlutterSecureStorage().read(key: AuthStorage.accessTokenKey), isNull);
  });

  test('invalid legacy refresh replay state fails closed despite a correlated token pair', () async {
    final legacy = _session(4, _sessionA, 'legacy');
    FlutterSecureStorage.setMockInitialValues({
      AuthStorage.adminIdKey: '4',
      AuthStorage.accessTokenKey: legacy.accessToken,
      AuthStorage.refreshTokenKey: legacy.refreshToken,
      'refresh_request_state': 'truncated-or-for-another-token',
    });
    expect(await AuthStorage().readSession(), isNull);
    final raw = await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey);
    expect(jsonDecode(raw!)['state'], 'signed_out');
    expect(await const FlutterSecureStorage().read(key: AuthStorage.refreshTokenKey), isNull);
  });

  test('corrupt canonical record cannot fall back to valid but stale legacy keys', () async {
    final legacy = _session(3, _sessionA, 'legacy');
    FlutterSecureStorage.setMockInitialValues({
      AuthStorage.sessionRecordKey: '{broken-json',
      AuthStorage.adminIdKey: '3',
      AuthStorage.accessTokenKey: legacy.accessToken,
      AuthStorage.refreshTokenKey: legacy.refreshToken,
    });
    expect(await AuthStorage().readSession(), isNull);
    final raw = await const FlutterSecureStorage().read(key: AuthStorage.sessionRecordKey);
    expect(jsonDecode(raw!)['state'], 'signed_out');
    expect(await const FlutterSecureStorage().read(key: AuthStorage.accessTokenKey), isNull);
  });

  test('identity-bound reads reject a replaced session', () async {
    final storage = AuthStorage();
    final a = _session(1, _sessionA, 'a');
    final b = _session(1, _sessionB, 'b');
    await storage.saveSession(a);
    await storage.saveSession(b);
    expect(await storage.readSessionForIdentity(a.identity), isNull);
    expect((await storage.readSession())?.identity, b.identity);
  });
}
