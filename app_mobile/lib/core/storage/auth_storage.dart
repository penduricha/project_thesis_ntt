import 'dart:async';
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../security/refresh_idempotency.dart';

/// Phiên đăng nhập lưu trên máy: adminId + tên + cặp token do server cấp.
class AuthSession {
  const AuthSession({
    required this.adminId,
    required this.accessToken,
    required this.refreshToken,
    this.adminName,
  });

  final int adminId;
  final String accessToken;
  final String refreshToken;

  /// Tên hiển thị của admin (server trả khi đăng nhập). Có thể null với phiên cũ.
  final String? adminName;

  /// Client-side correlation only, not JWT verification. Refresh preserves session_id.
  /// Opaque/legacy tokens use exact access-token equality (conservative on rotation).
  String get identity {
    try {
      final parts = accessToken.split('.');
      if (parts.length == 3) {
        final claims = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))));
        if (claims is Map && claims['sub']?.toString() == adminId.toString() &&
            claims['client'] == 'MOBILE' && claims['session_id'] is String &&
            (claims['session_id'] as String).isNotEmpty) {
          return jsonEncode([claims['sub'].toString(), claims['client'], claims['session_id']]);
        }
      }
    } catch (_) { /* opaque or malformed token */ }
    return 'token:$accessToken';
  }

  /// Bản sao với cặp token mới, giữ nguyên adminId và adminName (dùng khi refresh token).
  AuthSession withTokens({
    required String accessToken,
    required String refreshToken,
  }) {
    return AuthSession(
      adminId: adminId,
      accessToken: accessToken,
      refreshToken: refreshToken,
      adminName: adminName,
    );
  }

  AuthSession withAdminName(String name) {
    return AuthSession(
      adminId: adminId,
      accessToken: accessToken,
      refreshToken: refreshToken,
      adminName: name,
    );
  }
}

/// Lưu phiên đăng nhập cục bộ (tương đương localStorage ở Web).
///
/// Dùng flutter_secure_storage: dữ liệu được mã hóa bằng Android Keystore /
/// iOS Keychain nên an toàn hơn SharedPreferences (lưu chữ thuần).
/// Muốn đổi cách lưu thì chỉ cần sửa class này.
class AuthStorage {
  AuthStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  static const String adminIdKey = 'admin_id';
  static const String adminNameKey = 'admin_name';
  static const String accessTokenKey = 'access_token';
  static const String refreshTokenKey = 'refresh_token';

  static const String _adminIdKey = adminIdKey;
  static const String _adminNameKey = adminNameKey;
  static const String _accessTokenKey = accessTokenKey;
  static const String _refreshTokenKey = refreshTokenKey;
  static const String _refreshRequestStateKey = 'refresh_request_state';

  // Bản sao trong bộ nhớ, dùng chung toàn app để lấy adminId ngay (đồng bộ),
  // không cần await. Được nạp khi lưu phiên mới hoặc khi gọi readSession().
  static AuthSession? _cachedSession;
  // A later login/logout intent invalidates any earlier in-flight login result.
  static int _loginGeneration = 0;
  static int beginLogin() => ++_loginGeneration;
  static void invalidatePendingLogins() { _loginGeneration++; }
  static int beginLogout() => ++_loginGeneration;
  static bool isTransitionCurrent(int generation) => generation == _loginGeneration;
  static int get transitionGeneration => _loginGeneration;

  /// Phiên hiện tại trong bộ nhớ (null nếu chưa đăng nhập / chưa nạp).
  static AuthSession? get cachedSession => _cachedSession;

  /// adminId hiện tại trong bộ nhớ, dùng ở bất kỳ màn hình nào: AuthStorage.cachedAdminId
  static int? get cachedAdminId => _cachedSession?.adminId;

  /// Tên admin hiện tại trong bộ nhớ (null nếu chưa có).
  static String? get cachedAdminName => _cachedSession?.adminName;

  final FlutterSecureStorage _storage;
  // Serialize session mutations across all instances in this isolate. In particular,
  // a late refresh cannot write after logout has cleared the session.
  static Future<void> _pending = Future<void>.value();
  static Future<T> _serialized<T>(Future<T> Function() task) {
    final result = Completer<T>();
    _pending = _pending.then((_) async {
      try { result.complete(await task()); }
      catch (error, stack) { result.completeError(error, stack); }
    });
    return result.future;
  }

  Future<void> saveSession(AuthSession session) {
    invalidatePendingLogins();
    return _serialized(() => _saveSession(session));
  }

  /// Save only the newest login attempt. If a later intent arrives during
  /// secure-storage I/O, restore the previous session before releasing the queue.
  Future<bool> saveLoginIfCurrent(int generation, AuthSession session) => _serialized(() async {
    if (generation != _loginGeneration) return false;
    final previous = await _readSession();
    if (generation != _loginGeneration) return false;
    await _saveSession(session);
    if (generation == _loginGeneration) return true;
    if (previous == null) {
      await _clearSession();
    } else {
      await _saveSession(previous);
    }
    return false;
  });

  /// Reuse the same unpredictable request ID for retries of one refresh token,
  /// including after an app restart. A newly rotated token gets a new ID.
  Future<String> getOrCreateRefreshIdempotencyKey(String refreshToken) => _serialized(() async {
    final fingerprint = refreshTokenFingerprint(refreshToken);
    final existing = await _storage.read(key: _refreshRequestStateKey);
    if (existing != null) {
      final separator = existing.indexOf(':');
      if (separator == 64 && existing.indexOf(':', separator + 1) == -1) {
        final existingFingerprint = existing.substring(0, separator);
        final existingId = existing.substring(separator + 1);
        if (existingFingerprint == fingerprint && isValidRefreshIdempotencyKey(existingId)) {
          return existingId;
        }
      }
    }
    final requestId = newRefreshIdempotencyKey();
    await _storage.write(
      key: _refreshRequestStateKey,
      value: '$fingerprint:$requestId',
    );
    return requestId;
  });

  /// Commit a refresh only if the same refresh token is still current.
  Future<bool> saveSessionIfCurrent(String expectedRefresh, AuthSession session) => _serialized(() async {
    if (await _storage.read(key: _refreshTokenKey) != expectedRefresh) return false;
    await _saveSession(session);
    return true;
  });

  Future<bool> clearSessionIfCurrent(String expectedRefresh) => _serialized(() async {
    if (await _storage.read(key: _refreshTokenKey) != expectedRefresh) return false;
    await _clearSession();
    return true;
  });

  /// Clear only the session and logout intent observed before the server call.
  /// A new login may start during I/O; it is queued and must never be erased.
  Future<bool> clearForLogout(int generation, String? expectedIdentity) => _serialized(() async {
    if (!isTransitionCurrent(generation)) return false;
    final current = await _readSession();
    if (!isTransitionCurrent(generation) || current?.identity != expectedIdentity) return false;
    if (current != null) await _clearSession();
    return isTransitionCurrent(generation);
  });

  Future<void> _saveSession(AuthSession session) async {
    final adminName = session.adminName;
    await Future.wait([
      _storage.write(key: _adminIdKey, value: session.adminId.toString()),
      _storage.write(key: _accessTokenKey, value: session.accessToken),
      _storage.write(key: _refreshTokenKey, value: session.refreshToken),
      adminName == null
          ? _storage.delete(key: _adminNameKey)
          : _storage.write(key: _adminNameKey, value: adminName),
    ]);
    _cachedSession = session;
    // Keep the old request ID until the new token pair is fully persisted. If
    // the app dies during a partial write, the old refresh token can still use
    // the server's replay slot. Stale metadata is harmless: the fingerprint
    // forces a new ID for the newly persisted refresh token.
    try {
      await _storage.delete(key: _refreshRequestStateKey);
    } catch (_) {
      // Cleanup is best-effort; an old fingerprint cannot match the new token.
    }
  }

  /// Chỉ cập nhật tên admin (dùng khi phiên cũ chưa có tên và vừa lấy được từ server).
  Future<void> saveAdminNameIfCurrent(String expectedRefresh, String adminName) => _serialized(() async {
    if (await _storage.read(key: _refreshTokenKey) != expectedRefresh) return;
    await _storage.write(key: _adminNameKey, value: adminName);
    _cachedSession = _cachedSession?.withAdminName(adminName);
  });

  /// Dùng cho auto login khi mở app. Trả về null nếu thiếu bất kỳ giá trị nào.
  /// Đồng thời nạp phiên vào bộ nhớ để [cachedAdminId] dùng được.
  Future<AuthSession?> readSession() => _serialized(_readSession);

  Future<AuthSession?> _readSession() async {
    final adminId = int.tryParse(await _storage.read(key: _adminIdKey) ?? '');
    final accessToken = await _storage.read(key: _accessTokenKey);
    final refreshToken = await _storage.read(key: _refreshTokenKey);
    final adminName = await _storage.read(key: _adminNameKey);

    if (adminId == null || accessToken == null || refreshToken == null) {
      _cachedSession = null;
      return null;
    }

    final session = AuthSession(
      adminId: adminId,
      accessToken: accessToken,
      refreshToken: refreshToken,
      adminName: adminName,
    );
    _cachedSession = session;
    return session;
  }

  /// Lấy adminId: ưu tiên bản trong bộ nhớ, không có thì đọc từ máy.
  Future<int?> readAdminId() async {
    final session = _cachedSession ?? await readSession();
    return session?.adminId;
  }

  /// Gọi khi đăng xuất (hoặc khi refresh token hết hạn): xóa adminId, tên và 2 token.
  Future<void> clearSession() {
    invalidatePendingLogins();
    return _serialized(_clearSession);
  }

  Future<void> _clearSession() async {
    // Xóa bản trong bộ nhớ trước: dù xóa ở máy có lỗi thì cũng không bao giờ
    // còn dùng lại phiên cũ trong lúc app đang chạy.
    _cachedSession = null;
    await Future.wait([
      _storage.delete(key: _adminIdKey),
      _storage.delete(key: _adminNameKey),
      _storage.delete(key: _accessTokenKey),
      _storage.delete(key: _refreshTokenKey),
      _storage.delete(key: _refreshRequestStateKey),
    ]);
  }
}
