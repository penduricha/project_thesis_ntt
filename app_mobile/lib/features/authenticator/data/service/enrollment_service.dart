import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../../core/storage/auth_storage.dart';
import '../../../../core/localization/mobile_server_messages.dart';
import '../../../../core/network/server_connection.dart';
import '../../../../core/network/network_configuration.dart';
import '../../presentation/screens/totp_generator.dart';
import '../model/auth_account.dart';
import 'account_store.dart';

// ============================================================================
//  KÍCH HOẠT 2FA TỪ MOBILE  (giai đoạn 3 của luồng Spring Boot)
//
//  Web đã bấm "Kích hoạt" -> server ghi khóa (đã mã hóa AES-GCM) vào MariaDB với
//  confirmed = false. Mobile làm 3 việc, theo đúng thứ tự:
//
//    1. GET  /api/mobile/admin/2fa/enrollment/pending
//         -> { algorithm: "HmacSHA256", digits: 6, periodSeconds: 15|30|45|60, ... }
//         Server KHÔNG trả khóa. Khóa chỉ có do người dùng nhập trong popup.
//    2. Sinh mã từ (khóa người dùng nhập, thông số ở bước 1, giờ hiện tại).
//    3. POST /api/mobile/admin/2fa/enrollment/confirm   { "code": "123456" }
//         Server tự giải mã khóa của mình, tính mã, so khớp (lệch tối đa ±1 chu kỳ).
//         Đúng -> confirmed = true và totp_enabled = true: 2FA bật hoàn toàn.
//
//  Khóa nhập sai => mã sai => 422. Mỗi lần gọi confirm đều bị đếm; quá 5 lần
//  server xóa phần cài dở và trả 429, admin phải bấm "Kích hoạt" lại trên web.
//
//  TẮT 2FA (nút xóa TOTP trong app):
//    POST /api/mobile/admin/2fa/disable   { "code": "123456" }
//    Mã 6 số sinh từ khóa đang lưu trong app. Server đúng mới xóa credential + totp_enabled = false.
//    404 không xác định được đúng credential; phải giữ khóa và báo lỗi.
// ============================================================================

// Địa chỉ Spring Boot lấy từ file .env qua [NetworkConfiguration.requestSpringBoot()]
// (cùng nguồn với màn Login / Logout), nên chỉ cần đổi ở MỘT chỗ:
//   SPRING_HOST        để trống = Android emulator dùng 10.0.2.2, nền tảng khác dùng localhost;
//                      máy thật: IP LAN của máy chạy Spring (cùng Wi-Fi)
//   SPRING_PORT        8080
//   SPRING_API_PREFIX  /api/mobile  (= context-path /api của Spring + nhánh /mobile)
// Các path bên dưới chỉ là phần đuôi "/admin/...", khớp @RequestMapping("/mobile/admin") bên Java.
// Trước đây file này tự ghép --dart-define=API_BASE_URL + "/api/mobile/admin/...", lệch nguồn với
// phần còn lại của app: đổi SPRING_HOST trong .env cho máy thật thì 2FA vẫn gọi vào 10.0.2.2.

// ---------------------------------------------------------------------------
//  Thông tin đăng nhập hiện tại của app  (NỐI VÀO MÀN LOGIN CỦA BẠN)
// ---------------------------------------------------------------------------

class AdminProfile {
  const AdminProfile({required this.adminId, required this.name});

  final String adminId; // vd: "2500021775"
  final String name; // vd: "Từ Quang Nhật"
}

/// A temporary refresh failure must not be reported as an expired session.
class AuthenticationUnavailable implements Exception {
  const AuthenticationUnavailable({this.network = false});
  final bool network;
}

/// App cần 2 thứ từ phiên đăng nhập: access token và thông tin admin.
/// Access token phía Java sống 5 phút, nên nếu có cơ chế refresh thì làm trong
/// [accessToken]: luôn trả về token còn hạn (hoặc null nếu phải đăng nhập lại).
abstract class EnrollmentAuth {
  Future<String?> accessToken();
  Future<AdminProfile?> profile();

  /// Đổi refresh token lấy cặp token mới (lưu lại vào máy) rồi trả access token mới.
  /// null = phiên bị từ chối. Sự cố tạm thời ném AuthenticationUnavailable.
  Future<String?> refreshAccessToken() async => null;

  // Implementations must validate the original session *before* doing any
  // refresh I/O. Unknown implementations fail closed rather than adopting a
  // newly logged-in account during an old request's 401 handler.
  Future<String?> accessTokenForSession(String adminId, String identity) async => null;
  Future<String?> refreshTokenForSession(String adminId, String identity) async => null;
}

/// Bản mặc định: mọi token/profile đọc từ một snapshot AuthSession nhất quán.
class SecureStorageEnrollmentAuth implements EnrollmentAuth {
  const SecureStorageEnrollmentAuth({
    FlutterSecureStorage storage = const FlutterSecureStorage(),
  }) : _storage = storage;

  final FlutterSecureStorage _storage;

  /// Đường dẫn làm mới token của Spring (đầy đủ: /api/mobile/admin/auth/login/auto/refresh-token).
  static const String _refreshPath = '/admin/auth/login/auto/refresh-token';

  /// Access token phía Java chỉ sống 5 phút. Còn dưới ngần này thì làm mới trước khi gọi API.
  static const Duration _refreshMargin = Duration(seconds: 60);

  // Single-flight is keyed by the captured session identity, never by a nullable/global token.
  static final Map<String, Future<String?>> _refreshing = {};

  AuthStorage get _authStorage => AuthStorage(storage: _storage);

  Future<AuthSession> _readBoundSession(String expected) async {
    final generation = AuthStorage.transitionGeneration;
    if (AuthStorage.cachedSession?.identity != expected) throw const AuthenticationUnavailable();
    final session = await _authStorage.readSessionForIdentity(expected);
    if (session == null || !AuthStorage.isTransitionCurrent(generation) ||
        AuthStorage.cachedSession?.identity != expected) {
      throw const AuthenticationUnavailable();
    }
    return session;
  }

  @override
  Future<String?> accessToken() async {
    final expected = AuthStorage.cachedSession?.identity;
    if (expected == null) return null;
    final session = await _readBoundSession(expected);
    if (!_expiresSoon(session.accessToken)) return session.accessToken;
    final fresh = await _refreshFor(expected);
    if (AuthStorage.cachedSession?.identity != expected) throw const AuthenticationUnavailable();
    return fresh;
  }

  @override
  Future<String?> refreshAccessToken() {
    final expected = AuthStorage.cachedSession?.identity;
    return expected == null ? Future<String?>.value(null) : _refreshFor(expected);
  }

  Future<(String, String, int)?> _guardedToken(String adminId, String identity) async {
    final generation = AuthStorage.transitionGeneration;
    final initial = AuthStorage.cachedSession;
    if (initial == null || initial.adminId.toString() != adminId ||
        EnrollmentService._tokenIdentity(initial.accessToken, adminId) != identity) return null;
    final session = await _readBoundSession(initial.identity);
    final token = session.accessToken;
    if (!AuthStorage.isTransitionCurrent(generation) ||
        AuthStorage.cachedSession?.identity != initial.identity || session.adminId.toString() != adminId ||
        token.isEmpty || EnrollmentService._tokenIdentity(token, adminId) != identity) return null;
    return (token, initial.identity, generation);
  }

  Future<String?> _guardedAccess(String adminId, String identity, {required bool forceRefresh}) async {
    final guarded = await _guardedToken(adminId, identity);
    if (guarded == null) return null;
    final (token, expected, generation) = guarded;
    if (!forceRefresh && !_expiresSoon(token)) return token;
    final fresh = await _refreshFor(expected);
    if (!AuthStorage.isTransitionCurrent(generation) || AuthStorage.cachedSession?.identity != expected ||
        fresh == null || EnrollmentService._tokenIdentity(fresh, adminId) != identity) return null;
    return fresh;
  }

  @override
  Future<String?> accessTokenForSession(String adminId, String identity) =>
      _guardedAccess(adminId, identity, forceRefresh: false);

  @override
  Future<String?> refreshTokenForSession(String adminId, String identity) =>
      _guardedAccess(adminId, identity, forceRefresh: true);

  Future<String?> _refreshFor(String expected) {
    final pending = _refreshing[expected];
    if (pending != null) return pending;
    late final Future<String?> next;
    next = _refresh(expected).whenComplete(() {
      if (identical(_refreshing[expected], next)) _refreshing.remove(expected);
    });
    _refreshing[expected] = next;
    return next;
  }

  Future<String?> _refresh(String expected) async {
    try {
      final generation = AuthStorage.transitionGeneration;
      final session = await _readBoundSession(expected);
      final requestId = await _authStorage.getOrCreateRefreshIdempotencyKey(session.refreshToken);
      if (!AuthStorage.isTransitionCurrent(generation) || AuthStorage.cachedSession?.identity != expected) {
        throw const AuthenticationUnavailable();
      }

      final dio = Dio(
        BaseOptions(
          baseUrl: NetworkConfiguration.requestSpringBoot(),
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 10),
          headers: {'Accept': 'application/json'},
          validateStatus: (s) => s != null && s < 500,
        ),
      );
      dio.interceptors.add(ServerConnection.interceptor());
      final res = await dio.post<Map<String, dynamic>>(
        _refreshPath,
        options: Options(headers: {
          'Authorization': 'Bearer ${session.refreshToken}',
          'Idempotency-Key': requestId,
        }),
      );
      if (!AuthStorage.isTransitionCurrent(generation) || AuthStorage.cachedSession?.identity != expected) {
        throw const AuthenticationUnavailable();
      }
      final data = res.data?['data'];
      final access = data is Map ? data['accessToken'] : null;
      final refresh = data is Map ? data['refreshToken'] : null;
      final responseAdminId = data is Map ? _parseAdminId(data['adminId']) : null;
      if (res.statusCode == 401) return null;
      if (res.statusCode != 200 || responseAdminId != session.adminId ||
          access is! String || refresh is! String || access.isEmpty || refresh.isEmpty) {
        throw const AuthenticationUnavailable();
      }
      final rotated = session.withTokens(accessToken: access, refreshToken: refresh);
      if (!rotated.hasCorrelatedTokenPair || rotated.identity != expected) {
        throw const AuthenticationUnavailable();
      }
      final saved = await _authStorage.saveSessionIfCurrent(session.refreshToken, rotated);
      if (!saved || !AuthStorage.isTransitionCurrent(generation) ||
          AuthStorage.cachedSession?.identity != expected) return null;
      return access;
    } on AuthenticationUnavailable {
      rethrow;
    } on DioException catch (error) {
      throw AuthenticationUnavailable(network: error.response == null && ServerConnection.isConnectivityFailure(error));
    } catch (_) {
      throw const AuthenticationUnavailable();
    }
  }

  static int? _parseAdminId(Object? value) {
    if (value is int) return value > 0 ? value : null;
    if (value is num && value.isFinite && value.toInt() == value && value > 0) return value.toInt();
    if (value is String) {
      final parsed = int.tryParse(value);
      return parsed != null && parsed > 0 && parsed.toString() == value ? parsed : null;
    }
    return null;
  }

  /// exp is an untrusted scheduling hint, never proof of token validity.
  /// If it cannot be parsed, refresh/reauthenticate instead of treating it as fresh.
  static bool _expiresSoon(String jwt) {
    try {
      final parts = jwt.split('.');
      if (parts.length != 3 || parts[1].isEmpty) return true;
      final payload = utf8.decode(base64Url.decode(base64Url.normalize(parts[1])));
      final claims = jsonDecode(payload);
      if (claims is! Map) return true;
      final exp = claims['exp'];
      if (exp is! num || !exp.isFinite || exp <= 0) return true;
      final expiresAt = DateTime.fromMillisecondsSinceEpoch(exp.toInt() * 1000);
      return DateTime.now().isAfter(expiresAt.subtract(_refreshMargin));
    } catch (_) {
      return true;
    }
  }

  @override
  Future<AdminProfile?> profile() async {
    final expected = AuthStorage.cachedSession?.identity;
    if (expected == null) return null;
    final session = await _readBoundSession(expected);
    final name = session.adminName;
    return AdminProfile(
      adminId: session.adminId.toString(),
      name: (name == null || name.isEmpty) ? 'Admin' : name,
    );
  }
}

// ---------------------------------------------------------------------------
//  Kết quả và lỗi
// ---------------------------------------------------------------------------

/// Kết quả khi server đã bật 2FA: thông số thật để app sinh mã về sau.
class EnrolledKey {
  const EnrolledKey({
    required this.adminId,
    required this.adminName,
    required this.credentialId,
    required this.periodSeconds,
    required this.digits,
    required this.algorithm,
  });

  final String adminId;
  final String adminName;
  final int credentialId;
  final int periodSeconds;
  final int digits;
  final TotpAlgorithm algorithm;
}

/// Lỗi đã được dịch sang câu ngắn gọn để hiện dưới ô nhập khóa.
class EnrollmentException implements Exception {
  const EnrollmentException(this.message, {this.messageKey, this.params = const {}});

  /// Original diagnostic text remains available to callers.
  final String message;
  final String? messageKey;
  final Map<String, Object> params;
  String get userMessage => messageKey == null
      ? message
      : MobileServerMessages.lookup(messageKey!, params: params) ?? message;

  @override
  String toString() => message;
}

/// Kết quả tắt 2FA được server xác nhận rõ ràng.
enum DisableOutcome {
  disabled,
}

class _PendingParams {
  const _PendingParams({
    required this.credentialId,
    required this.algorithm,
    required this.digits,
    required this.periodSeconds,
  });

  final int credentialId;
  final TotpAlgorithm algorithm;
  final int digits;
  final int periodSeconds;
}

// ---------------------------------------------------------------------------
//  Service
// ---------------------------------------------------------------------------

class EnrollmentService {
  EnrollmentService({required EnrollmentAuth auth, Dio? dio,
    bool useIdempotentConfirm = const bool.fromEnvironment('TOTP_CONFIRM_V2', defaultValue: false)})
      : _auth = auth,
        _useIdempotentConfirm = useIdempotentConfirm,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: NetworkConfiguration.requestSpringBoot(),
                connectTimeout: const Duration(seconds: 10),
                receiveTimeout: const Duration(seconds: 10),
                headers: {'Accept': 'application/json'},
              ),
            ) {
    // Keep the existing 401 retry and validateStatus semantics unchanged.
    if (dio == null) _dio.interceptors.add(ServerConnection.interceptor());
    // 401 (access token Java chỉ sống 5 phút) -> làm mới token rồi gửi lại ĐÚNG MỘT LẦN.
    // An toàn cho cả confirm: server kiểm tra token trước khi đếm số lần nhập sai.
    _dio.interceptors.add(
      InterceptorsWrapper(
        onError: (err, handler) async {
          final req = err.requestOptions;
          if (err.response?.statusCode == 401 && req.extra['authRetried'] != true) {
            // Request này gửi token CŨ nhưng máy đã có token mới hơn (lần làm mới trước đó đã lưu):
            // dùng luôn token mới, KHÔNG làm mới lần nữa. Server xoay vòng refresh token, làm mới
            // liên tiếp rất dễ bị từ chối.
            try {
              final expectedAdmin = req.extra['expectedAdminId'];
              if (expectedAdmin is! String || (await _auth.profile())?.adminId != expectedAdmin) {
                return handler.next(err);
              }
              final sent = req.headers['Authorization'];
              final expectedIdentity = req.extra['expectedTokenIdentity'];
              if (expectedIdentity is! String) return handler.next(err);
              final current = await _auth.accessTokenForSession(expectedAdmin, expectedIdentity);
              if (current == null || current.isEmpty || (await _auth.profile())?.adminId != expectedAdmin ||
                  _tokenIdentity(current, expectedAdmin) != expectedIdentity) {
                return handler.next(err);
              }
              final expectedSession = req.extra['expectedSessionId'];
              if (expectedSession != null && (expectedSession is! String ||
                  _sessionFromToken(current, expectedAdmin) != expectedSession)) {
                return handler.next(err);
              }
              final String? fresh = 'Bearer $current' != sent
                  ? current
                  : await _auth.refreshTokenForSession(expectedAdmin, expectedIdentity);
              if (fresh != null && fresh.isNotEmpty &&
                  (await _auth.profile())?.adminId == expectedAdmin &&
                  _tokenIdentity(fresh, expectedAdmin) == expectedIdentity &&
                  (expectedSession == null || (expectedSession is String &&
                      _sessionFromToken(fresh, expectedAdmin) == expectedSession))) {
                req.extra['authRetried'] = true;
                req.headers['Authorization'] = 'Bearer $fresh';
                try {
                  return handler.resolve(await _dio.fetch<dynamic>(req));
                } on DioException catch (e) {
                  return handler.next(e);
                }
              }
            } on AuthenticationUnavailable catch (failure) {
              return handler.next(DioException(
                requestOptions: req,
                type: failure.network ? DioExceptionType.connectionError : DioExceptionType.badResponse,
                response: failure.network ? null : Response<dynamic>(requestOptions: req, statusCode: 503),
              ));
            } catch (_) {
              return handler.next(DioException(
                requestOptions: req,
                type: DioExceptionType.badResponse,
                response: Response<dynamic>(requestOptions: req, statusCode: 503),
              ));
            }
          }
          handler.next(err);
        },
      ),
    );
  }

  final EnrollmentAuth _auth;
  final Dio _dio;
  final bool _useIdempotentConfirm;

  // JWT decoding here is only a local mismatch guard, never authentication. The
  // server must still verify the signature, token type, current session and account.
  static String? _sessionFromToken(String token, String adminId) {
    final parsedAdminId = int.tryParse(adminId);
    if (parsedAdminId == null || parsedAdminId <= 0 || parsedAdminId.toString() != adminId) return null;
    return AuthSession.sessionIdForToken(token, adminId: parsedAdminId, tokenType: 'ACCESS');
  }

  // Opaque/legacy tokens must match exactly; they cannot safely follow rotation.
  // This is correlation only; the server remains responsible for authentication.
  static String _tokenIdentity(String token, String adminId) =>
      _sessionFromToken(token, adminId) ?? 'token:$token';

  static String _randomRequestId() {
    final random = Random.secure();
    return List.generate(32, (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  }

  static bool _attemptWithinWindow(ConfirmAttempt attempt) {
    final age = DateTime.now().millisecondsSinceEpoch - attempt.createdAtMs;
    // Conservative local limit, shorter than the server's 24-hour receipt TTL.
    return age >= 0 && age < const Duration(hours: 23).inMilliseconds;
  }

  // Đầy đủ: /api/mobile/admin/2fa/... (phần /api/mobile nằm trong baseUrl).
  static const String _pendingPath = '/admin/2fa/enrollment/pending';
  static const String _confirmPath = '/admin/2fa/enrollment/confirm';
  static const String _disablePath = '/admin/2fa/disable';

  static const String _msgSession = 'Session expired. Please sign in again.';
  static const String _msgNetwork = 'Cannot reach the server. Check your connection.';
  static const String _msgServer = 'Server error. Please try again.';

  Future<String?> _accessToken() async {
    try {
      return await _auth.accessToken();
    } on AuthenticationUnavailable catch (failure) {
      throw EnrollmentException(failure.network ? _msgNetwork : _msgServer,
          messageKey: failure.network ? 'network' : 'server');
    }
  }

  /// Gửi khóa người dùng nhập lên để kích hoạt. Ném [EnrollmentException] nếu thất bại.
  /// Mỗi lần gọi = đúng MỘT request confirm (không tự thử lại, vì server đếm từng lần sai).
  Future<EnrolledKey> activate(String secret) async {
    final generation = AuthStorage.transitionGeneration;
    final token = await _accessToken();
    if (token == null || token.isEmpty) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }

    // Kiểm tra TRƯỚC khi gọi confirm: không để server bật 2FA mà app thiếu thông tin tạo tài khoản.
    final profile = await _auth.profile();
    if (profile == null) {
      throw const EnrollmentException('Admin info not found. Please sign in again.', messageKey: 'adminMissing');
    }
    if (!AuthStorage.isTransitionCurrent(generation)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }

    final originalIdentity = _tokenIdentity(token, profile.adminId);
    final pending = await _fetchPending(token, profile.adminId);
    final afterPending = await _accessToken();
    if (afterPending == null || _tokenIdentity(afterPending, profile.adminId) != originalIdentity ||
        (await _auth.profile())?.adminId != profile.adminId || !AuthStorage.isTransitionCurrent(generation)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }

    final String code;
    try {
      code = TotpGenerator.generate(
        secret,
        period: pending.periodSeconds,
        digits: pending.digits,
        algorithm: pending.algorithm,
      );
    } on FormatException {
      throw const EnrollmentException('Invalid key format.', messageKey: 'invalidKey');
    }

    final candidate = AuthAccount(
      id: 'admin_${profile.adminId}', issuer: profile.name, account: profile.adminId,
      secret: secret, periodSeconds: pending.periodSeconds, digits: pending.digits,
      algorithm: pending.algorithm, enrolled: true, credentialId: pending.credentialId,
    );
    final store = AccountStore(adminId: profile.adminId);
    try {
      await store.stage(pending.credentialId, candidate);
    } catch (_) {
      // Never confirm if the key could not be securely saved and read back.
      throw const EnrollmentException('Could not safely save the pending key on this device.');
    }
    final currentProfile = await _auth.profile();
    if (currentProfile?.adminId != profile.adminId) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    // Never fall back to an old token after logout or a failed refresh.
    final confirmToken = await _accessToken();
    if (confirmToken == null || confirmToken.isEmpty ||
        _tokenIdentity(confirmToken, profile.adminId) != originalIdentity ||
        (await _auth.profile())?.adminId != profile.adminId || !AuthStorage.isTransitionCurrent(generation)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    if (_useIdempotentConfirm) {
      final session = _sessionFromToken(confirmToken, profile.adminId);
      if (session == null || pending.digits != 6) {
        throw const EnrollmentException(_msgSession, messageKey: 'session');
      }
      final ConfirmAttempt attempt;
      try {
        attempt = await store.prepareConfirmAttempt(pending.credentialId, candidate,
          ConfirmAttempt(requestId: _randomRequestId(), sessionId: session,
            createdAtMs: DateTime.now().millisecondsSinceEpoch));
      } catch (_) {
        throw const EnrollmentException('Could not safely save the confirmation attempt.');
      }
      // Storage may have taken long enough for logout, refresh, or an account switch.
      final latest = await _accessToken();
      if (latest == null || _sessionFromToken(latest, profile.adminId) != attempt.sessionId ||
          (await _auth.profile())?.adminId != profile.adminId || !_attemptWithinWindow(attempt)) {
        throw const EnrollmentException(_msgSession, messageKey: 'session');
      }
      await _confirmV2(latest, candidate, attempt);
    } else {
      // Never silently fall back to the old confirm for an unresolved v2 attempt.
      if (await store.loadConfirmAttempt(pending.credentialId) != null) {
        throw const EnrollmentException('An earlier confirmation must be reconciled first.');
      }
      await _confirm(confirmToken, code, pending.credentialId, profile.adminId);
    }

    if (!AuthStorage.isTransitionCurrent(generation)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    return EnrolledKey(
      adminId: profile.adminId,
      adminName: profile.name,
      credentialId: pending.credentialId,
      periodSeconds: pending.periodSeconds,
      digits: pending.digits,
      algorithm: pending.algorithm,
    );
  }

  // ---- Bước 1 ----
  Future<_PendingParams> _fetchPending(String token, String expectedAdminId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        _pendingPath,
        options: _bearer(token, expectedAdminId),
      );
      final data = res.data?['data'] as Map<String, dynamic>?;
      if (data == null) throw const EnrollmentException(_msgServer, messageKey: 'server');

      // Ba tham số này quyết định mã đúng/sai, nên phải kiểm trước khi dùng thay vì tin server:
      //  - periodSeconds = 0  -> AuthenticatorScreen tính `ms % (period * 1000)` = chia cho 0
      //    => crash ngay khi mở tab Xác thực (Dart ném IntegerDivisionByZeroException/UnsupportedError).
      //  - digits = 0         -> mã là chuỗi rỗng, người dùng không nhập được gì.
      //  - digits > 9         -> `math.pow(10, digits)` vượt độ chính xác số nguyên của Dart.
      // Assert trong TotpGenerator.generate() KHÔNG cứu được: assert bị bỏ ở bản release.
      final credentialId = data['credentialId'];
      if (credentialId is! int || credentialId <= 0) {
        throw const EnrollmentException('Server does not support safe enrollment.', messageKey: 'server');
      }
      final digits = (data['digits'] as num).toInt();
      final periodSeconds = (data['periodSeconds'] as num).toInt();
      if (periodSeconds <= 0) {
        throw const EnrollmentException('Server trả chu kỳ TOTP không hợp lệ.', messageKey: 'invalidPeriod');
      }
      if (digits < 6 || digits > 9) {
        throw const EnrollmentException('Server trả số chữ số TOTP không hợp lệ.', messageKey: 'invalidDigits');
      }

      return _PendingParams(
        credentialId: credentialId,
        algorithm: TotpAlgorithm.parse(data['algorithm'] as String?),
        digits: digits,
        periodSeconds: periodSeconds,
      );
    } on DioException catch (e) {
      throw _map(e);
    } on FormatException {
      throw const EnrollmentException('Unsupported algorithm from server.', messageKey: 'invalidAlgorithm');
    }
  }

  // ---- Bước 3 ----
  Future<void> _confirm(String token, String code, int credentialId, String expectedAdminId) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        _confirmPath,
        data: {'code': code, 'credentialId': credentialId},
        options: _bearer(token, expectedAdminId),
      );
      final data = response.data?['data'];
      if (response.statusCode != 200 || response.data?['success'] != true ||
          data is! Map || data['totpEnabled'] != true || data['credentialId'] != credentialId) {
        throw const EnrollmentException(_msgServer, messageKey: 'server');
      }
    } on DioException catch (e) {
      throw _map(e);
    }
  }

  Future<void> _confirmV2(String token, AuthAccount account, ConfirmAttempt attempt) async {
    final credentialId = account.credentialId;
    if (credentialId == null || credentialId <= 0 || account.digits != 6 ||
        account.periodSeconds <= 0 || !_attemptWithinWindow(attempt) ||
        _sessionFromToken(token, account.account) != attempt.sessionId) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    // Refuse to send if the staged key was lost before the request. This read is
    // not atomic with a network request or with other isolates/OS storage changes.
    if (!await AccountStore(adminId: account.account).matchesPending(credentialId, account)) {
      throw const EnrollmentException('The staged authenticator key is unavailable.');
    }
    // Reproduce the same code using the staged key and original counter; neither
    // the OTP nor an unkeyed hash of it is stored in the local retry metadata.
    final code = TotpGenerator.generate(account.secret, period: account.periodSeconds,
        digits: account.digits, algorithm: account.algorithm,
        at: DateTime.fromMillisecondsSinceEpoch(attempt.createdAtMs, isUtc: true));
    final latest = await _accessToken();
    if (latest == null || _sessionFromToken(latest, account.account) != attempt.sessionId ||
        (await _auth.profile())?.adminId != account.account) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    try {
      final response = await _dio.post<Map<String, dynamic>>('/admin/2fa/enrollment/confirm-v2',
        data: {'code': code, 'credentialId': credentialId, 'requestId': attempt.requestId},
        options: _bearer(latest, account.account, expectedSessionId: attempt.sessionId));
      final data = response.data?['data'];
      if (response.statusCode != 200 || response.data?['success'] != true || data is! Map ||
          data['totpEnabled'] != true || data['credentialId'] != credentialId) {
        throw const EnrollmentException(_msgServer, messageKey: 'server');
      }
    } on DioException catch (e) { throw _map(e); }
  }

  /// Reconcile a staged key without interpreting a failed or ambiguous request as success.
  /// A v2 attempt is retried only in the original session; never fall back to v1.
  Future<bool> isConfirmedCredential(int credentialId, AuthAccount account) async {
    try {
      if (account.credentialId != credentialId) return false;
      final attempt = await AccountStore(adminId: account.account).loadConfirmAttempt(credentialId);
      if (attempt != null && !_useIdempotentConfirm) return false;
      final token = await _accessToken();
      if (token == null || token.isEmpty || (await _auth.profile())?.adminId != account.account) return false;
      if (attempt != null) {
        await _confirmV2(token, account, attempt);
        return true;
      }
      final code = TotpGenerator.generate(account.secret, period: account.periodSeconds,
          digits: account.digits, algorithm: account.algorithm);
      final response = await _dio.post<Map<String, dynamic>>(
        '/admin/2fa/enrollment/receipt/$credentialId', data: {'code': code}, options: _bearer(token, account.account));
      final data = response.data?['data'];
      return response.statusCode == 200 && response.data?['success'] == true &&
          data is Map && data['totpEnabled'] == true && data['credentialId'] == credentialId;
    } on DioException {
      return false;
    } on EnrollmentException {
      return false;
    }
  }

  // ---- Tắt 2FA ----

  /// Tắt 2FA trên server bằng mã TOTP hiện tại sinh từ [secret] đang lưu trong app.
  /// Sau transaction thành công, backend phát invalidation qua WebSocket cho QBank; Flutter vẫn chỉ tin HTTP response.
  /// Ném [EnrollmentException] nếu thất bại (khi đó KHÔNG được xóa khóa cục bộ).
  /// Mỗi lần gọi = đúng MỘT request (không tự thử lại, vì server đếm từng lần sai).
  Future<DisableOutcome> disable({
    required String secret,
    required int periodSeconds,
    required int digits,
    required TotpAlgorithm algorithm,
    int? credentialId,
    String? expectedAdminId,
  }) async {
    final generation = AuthStorage.transitionGeneration;
    final profile = await _auth.profile();
    if (!AuthStorage.isTransitionCurrent(generation) || profile == null ||
        (expectedAdminId != null && profile.adminId != expectedAdminId)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }
    final token = await _accessToken();
    if (token == null || token.isEmpty || (await _auth.profile())?.adminId != profile.adminId ||
        !AuthStorage.isTransitionCurrent(generation)) {
      throw const EnrollmentException(_msgSession, messageKey: 'session');
    }

    final String code;
    try {
      code = TotpGenerator.generate(
        secret,
        period: periodSeconds,
        digits: digits,
        algorithm: algorithm,
      );
    } on FormatException {
      throw const EnrollmentException('Invalid key format.', messageKey: 'invalidKey');
    }

    try {
      final response = await _dio.post<Map<String, dynamic>>(
        _disablePath,
        data: {'code': code, if (credentialId != null) 'credentialId': credentialId},
        options: _bearer(token, profile.adminId),
      );
      final body = response.data;
      final data = body?['data'];
      if (response.statusCode != 200 || body?['success'] != true ||
          data is! Map || data['totpEnabled'] != false ||
          (credentialId != null && data['credentialId'] != credentialId)) {
        // An unrelated or malformed success must not authorize local key deletion.
        throw const EnrollmentException(_msgServer, messageKey: 'server');
      }
      if (!AuthStorage.isTransitionCurrent(generation)) {
        throw const EnrollmentException(_msgSession, messageKey: 'session');
      }
      return DisableOutcome.disabled;
    } on DioException catch (e) {
      // A generic 404 may be a missing route, account or an older server.
      // Without a credential generation it cannot prove this local key is safe to delete.
      throw _mapDisable(e);
    }
  }

  EnrollmentException _mapDisable(DioException e) {
    final status = e.response?.statusCode;
    if (status == null) return const EnrollmentException(_msgNetwork, messageKey: 'network');
    if (status == 401) return const EnrollmentException(_msgSession, messageKey: 'session');
    if (status == 422) {
      final data = e.response?.data;
      final code = (data is Map && data['data'] is Map)
          ? (data['data'] as Map)['code']
          : null;
      if (code == 'TOTP_REPLAYED') {
        return const EnrollmentException(
          'This code was just used. Wait for the next code and try again.',
          messageKey: 'replayed',
        );
      }
      return const EnrollmentException(
        'Code rejected. Check that this device time is correct and try again.',
        messageKey: 'disableInvalid',
      );
    }
    if (status == 429) {
      final data = e.response?.data;
      final seconds = (data is Map && data['data'] is Map)
          ? (data['data'] as Map)['retryAfterSeconds']
          : null;
      final minutes = seconds is num ? (seconds / 60).ceil() : 5;
      return EnrollmentException(
        'Too many wrong attempts. Try again in $minutes minute(s).',
        messageKey: 'disableLocked', params: {'minutes': minutes},
      );
    }
    if (status == 400) return const EnrollmentException('Invalid code.', messageKey: 'invalidCode');
    return const EnrollmentException(_msgServer, messageKey: 'server');
  }

  Options _bearer(String token, String expectedAdminId, {String? expectedSessionId}) =>
      Options(headers: {'Authorization': 'Bearer $token'}, extra: {
        'expectedAdminId': expectedAdminId,
        'expectedTokenIdentity': _tokenIdentity(token, expectedAdminId),
        if (expectedSessionId != null) 'expectedSessionId': expectedSessionId,
      });

  EnrollmentException _map(DioException e) {
    final status = e.response?.statusCode;
    if (status == null) return const EnrollmentException(_msgNetwork, messageKey: 'network');
    if (status == 401) return const EnrollmentException(_msgSession, messageKey: 'session');
    if (status == 404) {
      return const EnrollmentException(
        'Nothing to activate. Tap "Activate 2FA" on the web first.',
        messageKey: 'noPending',
      );
    }
    if (status == 410) {
      return const EnrollmentException(
        'Activation expired (10 minutes). Tap "Activate 2FA" on the web again.',
        messageKey: 'expired',
      );
    }
    if (status == 422) {
      return const EnrollmentException('Incorrect key. Check it and try again.', messageKey: 'wrongKey');
    }
    if (status == 429) {
      // Server đã xóa phần cài dở sau khi nhập sai quá số lần.
      return const EnrollmentException(
        'Too many wrong attempts. Tap "Activate 2FA" on the web to start again.',
        messageKey: 'confirmLocked',
      );
    }
    if (status == 400) return const EnrollmentException('Invalid code.', messageKey: 'invalidCode');
    return const EnrollmentException(_msgServer, messageKey: 'server');
  }
}