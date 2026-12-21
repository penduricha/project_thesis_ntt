import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/core/storage/auth_storage.dart';
import 'package:my_flutter_app/features/login/data/model/auto_login_result.dart';
import 'package:my_flutter_app/features/login/data/service/auto_login_service.dart';
import 'package:my_flutter_app/features/login/presentation/controller/auto_login_controller.dart';

const _sessionA = 'a9c62262-bdd5-43a9-8a3b-f89bc0c3a870';
const _sessionB = 'b9c62262-bdd5-43a9-8a3b-f89bc0c3a870';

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

AuthSession _session(int adminId, String sessionId, String version, {String? name}) => AuthSession(
      adminId: adminId,
      adminName: name,
      accessToken: _jwt(adminId, sessionId, 'ACCESS', 'access-$version'),
      refreshToken: _jwt(adminId, sessionId, 'REFRESH', 'refresh-$version'),
    );

class _FakeAutoLoginService extends AutoLoginService {
  _FakeAutoLoginService({required this.access, required this.refresh}) : super(dio: Dio());

  final Future<AutoLoginResult> Function(String token, int adminId) access;
  final Future<AutoLoginResult> Function(String token, int adminId) refresh;

  @override
  Future<AutoLoginResult> loginByAccessToken(
    String accessToken, {
    required int expectedAdminId,
  }) => access(accessToken, expectedAdminId);

  @override
  Future<AutoLoginResult> loginByRefreshToken(
    String refreshToken, {
    required int adminId,
  }) => refresh(refreshToken, adminId);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('late access-token success cannot open a replacement session', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'old', name: 'Admin 7');
    final replacement = _session(8, _sessionB, 'new', name: 'Admin 8');
    await storage.saveSession(original);
    final service = _FakeAutoLoginService(
      access: (_, __) async {
        await storage.saveSession(replacement);
        return const AutoLoginSuccess();
      },
      refresh: (_, __) async => const AutoLoginFailure(),
    );

    final result = await AutoLoginController(
      autoLoginService: service,
      authStorage: storage,
    ).resolveStartDestination();
    expect(result, StartDestination.login);
    expect((await storage.readSession())?.adminId, replacement.adminId);
  });

  test('late refresh success cannot rotate or overwrite a replacement session', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'old', name: 'Admin 7');
    final rotated = _session(7, _sessionA, 'rotated');
    final replacement = _session(7, _sessionB, 'new', name: 'New Session');
    await storage.saveSession(original);
    final service = _FakeAutoLoginService(
      access: (_, __) async => const AutoLoginUnauthorized(),
      refresh: (_, __) async {
        await storage.saveSession(replacement);
        return AutoLoginSuccess(newSession: rotated);
      },
    );

    final result = await AutoLoginController(
      autoLoginService: service,
      authStorage: storage,
    ).resolveStartDestination();
    expect(result, StartDestination.login);
    expect((await storage.readSession())?.identity, replacement.identity);
    expect((await storage.readSession())?.refreshToken, replacement.refreshToken);
  });

  test('refresh response for a different session is rejected before commit', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'old', name: 'Admin 7');
    final wrongSession = _session(7, _sessionB, 'other');
    await storage.saveSession(original);
    final service = _FakeAutoLoginService(
      access: (_, __) async => const AutoLoginUnauthorized(),
      refresh: (_, __) async => AutoLoginSuccess(newSession: wrongSession),
    );

    final result = await AutoLoginController(
      autoLoginService: service,
      authStorage: storage,
    ).resolveStartDestination();
    expect(result, StartDestination.login);
    expect((await storage.readSession())?.identity, original.identity);
    expect((await storage.readSession())?.refreshToken, original.refreshToken);
  });

  test('refresh unauthorized for an old session cannot clear the current one', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'old');
    final replacement = _session(7, _sessionB, 'new');
    await storage.saveSession(original);
    final service = _FakeAutoLoginService(
      access: (_, __) async => const AutoLoginUnauthorized(),
      refresh: (_, __) async {
        await storage.saveSession(replacement);
        return const AutoLoginUnauthorized();
      },
    );

    final result = await AutoLoginController(
      autoLoginService: service,
      authStorage: storage,
    ).resolveStartDestination();
    expect(result, StartDestination.login);
    expect((await storage.readSession())?.identity, replacement.identity);
  });

  test('successful refresh commits only the matched token pair and preserves admin name', () async {
    final storage = AuthStorage();
    final original = _session(7, _sessionA, 'old', name: 'Admin 7');
    final rotated = _session(7, _sessionA, 'rotated');
    await storage.saveSession(original);
    final service = _FakeAutoLoginService(
      access: (_, __) async => const AutoLoginUnauthorized(),
      refresh: (_, __) async => AutoLoginSuccess(newSession: rotated),
    );

    final result = await AutoLoginController(
      autoLoginService: service,
      authStorage: storage,
    ).resolveStartDestination();
    expect(result, StartDestination.home);
    final committed = await storage.readSession();
    expect(committed?.accessToken, rotated.accessToken);
    expect(committed?.refreshToken, rotated.refreshToken);
    expect(committed?.adminName, 'Admin 7');
  });
}
