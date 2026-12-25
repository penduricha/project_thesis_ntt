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
  final String? adminName;

  /// Correlation marker only; this does not verify a JWT signature.
  /// The server remains the sole authority for authentication and authorization.
  String get identity => tokenIdentity(
        accessToken,
        adminId: adminId,
        tokenType: 'ACCESS',
      ) ?? 'token:$accessToken';

  /// Reject mixed/corrupt pairs before they become a persisted session.
  bool get hasCorrelatedTokenPair => areTokensCorrelated(
        adminId: adminId,
        accessToken: accessToken,
        refreshToken: refreshToken,
      );

  /// A client-side structural/correlation check, never a substitute for server verification.
  static bool areTokensCorrelated({
    required int adminId,
    required String accessToken,
    required String refreshToken,
  }) {
    if (adminId <= 0 || accessToken.isEmpty || refreshToken.isEmpty) return false;
    final access = _MobileJwtClaims.tryParse(accessToken);
    final refresh = _MobileJwtClaims.tryParse(refreshToken);
    return access != null && refresh != null &&
        access.adminId == adminId && refresh.adminId == adminId &&
        access.tokenType == 'ACCESS' && refresh.tokenType == 'REFRESH' &&
        access.client == 'MOBILE' && refresh.client == 'MOBILE' &&
        access.sessionId == refresh.sessionId;
  }

  /// Return a stable identity only for a structurally valid token of the expected account/type.
  static String? tokenIdentity(
    String token, {
    required int adminId,
    required String tokenType,
  }) {
    final claims = _correlatedClaims(token, adminId: adminId, tokenType: tokenType);
    return claims == null ? null : jsonEncode([claims.subject, claims.client, claims.sessionId]);
  }

  static String? sessionIdForToken(
    String token, {
    required int adminId,
    required String tokenType,
  }) => _correlatedClaims(token, adminId: adminId, tokenType: tokenType)?.sessionId;

  static _MobileJwtClaims? _correlatedClaims(
    String token, {
    required int adminId,
    required String tokenType,
  }) {
    if (adminId <= 0) return null;
    final claims = _MobileJwtClaims.tryParse(token);
    if (claims == null || claims.adminId != adminId || claims.tokenType != tokenType ||
        claims.client != 'MOBILE') return null;
    return claims;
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

class _MobileJwtClaims {
  const _MobileJwtClaims({
    required this.subject,
    required this.adminId,
    required this.client,
    required this.sessionId,
    required this.tokenType,
  });

  static final RegExp _uuid = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );

  final String subject;
  final int adminId;
  final String client;
  final String sessionId;
  final String tokenType;

  static _MobileJwtClaims? tryParse(String token) {
    // Bound parsing work and reject malformed/opaque values. Decoding claims is
    // only a local consistency check; signature, expiry and revocation are server checks.
    if (token.isEmpty || token.length > 32768) return null;
    try {
      final parts = token.split('.');
      if (parts.length != 3 || parts[0].isEmpty || parts[1].isEmpty || parts[2].isEmpty) return null;
      final payload = utf8.decode(base64Url.decode(base64Url.normalize(parts[1])));
      final value = jsonDecode(payload);
      if (value is! Map) return null;
      final subject = value['sub'];
      final client = value['client'];
      final sessionId = value['session_id'];
      final tokenType = value['token_type'];
      final expiry = value['exp'];
      if (subject is! String || !RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(subject) ||
          client is! String || client != 'MOBILE' ||
          sessionId is! String || !_uuid.hasMatch(sessionId) ||
          tokenType is! String || !{'ACCESS', 'REFRESH'}.contains(tokenType) ||
          expiry is! num || !expiry.isFinite || expiry <= 0) return null;
      final adminId = int.tryParse(subject);
      if (adminId == null || adminId <= 0 || adminId.toString() != subject) return null;
      return _MobileJwtClaims(
        subject: subject,
        adminId: adminId,
        client: client,
        sessionId: sessionId.toLowerCase(),
        tokenType: tokenType,
      );
    } catch (_) {
      return null;
    }
  }
}

/// Lưu phiên đăng nhập cục bộ trong flutter_secure_storage (Android Keystore / iOS Keychain).
/// Toàn bộ phiên, bao gồm cặp token và metadata refresh replay, nằm trong MỘT record có version.
class AuthStorage {
  AuthStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  /// Canonical, versioned record. Never split a live session over multiple keys.
  static const String sessionRecordKey = 'auth_session_record_v2';

  /// Legacy keys are read only during one-time migration, then deleted.
  @Deprecated('Legacy migration key; use AuthStorage.readSession()')
  static const String adminIdKey = 'admin_id';
  @Deprecated('Legacy migration key; use AuthStorage.readSession()')
  static const String adminNameKey = 'admin_name';
  @Deprecated('Legacy migration key; use AuthStorage.readSession()')
  static const String accessTokenKey = 'access_token';
  @Deprecated('Legacy migration key; use AuthStorage.readSession()')
  static const String refreshTokenKey = 'refresh_token';
  static const String _legacyRefreshRequestStateKey = 'refresh_request_state';
  static const int _recordVersion = 2;

  static const List<String> _legacyKeys = [
    adminIdKey,
    adminNameKey,
    accessTokenKey,
    refreshTokenKey,
    _legacyRefreshRequestStateKey,
  ];

  // A single in-memory snapshot for UI/runtime use. Persistent storage is canonical.
  static AuthSession? _cachedSession;
  static int _loginGeneration = 0;
  static int beginLogin() => ++_loginGeneration;
  static void invalidatePendingLogins() { _loginGeneration++; }
  static int beginLogout() => ++_loginGeneration;
  static bool isTransitionCurrent(int generation) => generation == _loginGeneration;
  static int get transitionGeneration => _loginGeneration;
  static AuthSession? get cachedSession => _cachedSession;
  static int? get cachedAdminId => _cachedSession?.adminId;
  static String? get cachedAdminName => _cachedSession?.adminName;

  final FlutterSecureStorage _storage;

  // Serializes operations across all AuthStorage instances in this isolate.
  // The versioned single-record layout is still the crash-consistency boundary;
  // this queue alone is not treated as a storage transaction.
  static Future<void> _pending = Future<void>.value();
  static Future<T> _serialized<T>(Future<T> Function() task) {
    final result = Completer<T>();
    _pending = _pending.then((_) async {
      try {
        result.complete(await task());
      } catch (error, stack) {
        result.completeError(error, stack);
      }
    });
    return result.future;
  }

  Future<void> saveSession(AuthSession session) {
    invalidatePendingLogins();
    return _serialized(() => _writeActive(_StoredAuthSession(session)));
  }

  /// Save only the newest login attempt. A later intent cannot leave an older
  /// session installed even if it arrives while the secure-storage write awaits.
  Future<bool> saveLoginIfCurrent(int generation, AuthSession session) => _serialized(() async {
        if (!isTransitionCurrent(generation)) return false;
        _validateSession(session);
        final previous = await _readStoredSession();
        if (!isTransitionCurrent(generation)) return false;
        await _writeActive(_StoredAuthSession(session));
        if (isTransitionCurrent(generation)) return true;
        if (previous == null) {
          await _writeSignedOut();
        } else {
          await _writeActive(previous);
        }
        return false;
      });

  /// Reuse one random request ID for retries of the same refresh token, even
  /// after process restart. The marker is committed in the same record as tokens.
  Future<String> getOrCreateRefreshIdempotencyKey(String refreshToken) => _serialized(() async {
        final stored = await _readStoredSession();
        final session = stored?.session;
        if (stored == null || session == null || session.refreshToken != refreshToken) {
          _cachedSession = null;
          throw StateError('Refresh token is not the current session token');
        }
        final fingerprint = refreshTokenFingerprint(refreshToken);
        if (stored.refreshFingerprint == fingerprint &&
            isValidRefreshIdempotencyKey(stored.refreshRequestId)) {
          return stored.refreshRequestId!;
        }
        final requestId = newRefreshIdempotencyKey();
        await _writeActive(stored.withRefreshRequest(fingerprint, requestId));
        return requestId;
      });

  /// Commit a rotation only if the old refresh token and the stable session
  /// identity still match. A late response cannot install a different session.
  Future<bool> saveSessionIfCurrent(String expectedRefresh, AuthSession session) => _serialized(() async {
        _validateSession(session);
        final current = await _readStoredSession();
        final currentSession = current?.session;
        if (currentSession == null || currentSession.refreshToken != expectedRefresh ||
            currentSession.identity != session.identity || currentSession.adminId != session.adminId) {
          return false;
        }
        await _writeActive(_StoredAuthSession(session));
        return true;
      });

  Future<bool> clearSessionIfCurrent(String expectedRefresh) => _serialized(() async {
        final current = await _readStoredSession();
        if (current?.session?.refreshToken != expectedRefresh) return false;
        await _writeSignedOut();
        return true;
      });

  /// Clear only the session and logout intent observed before the server call.
  Future<bool> clearForLogout(int generation, String? expectedIdentity) => _serialized(() async {
        if (!isTransitionCurrent(generation)) return false;
        final current = await _readStoredSession();
        if (!isTransitionCurrent(generation) || current?.session?.identity != expectedIdentity) return false;
        await _writeSignedOut();
        return isTransitionCurrent(generation);
      });

  /// Update display metadata without splitting it from the token pair.
  Future<void> saveAdminNameIfCurrent(String expectedRefresh, String adminName) => _serialized(() async {
        final current = await _readStoredSession();
        final session = current?.session;
        if (current == null || session == null || session.refreshToken != expectedRefresh) return;
        await _writeActive(current.withSession(session.withAdminName(adminName)));
      });

  /// Read a coherent session snapshot and populate the in-memory cache.
  Future<AuthSession?> readSession() => _serialized(() async {
        try {
          return (await _readStoredSession())?.session;
        } catch (_) {
          _cachedSession = null;
          rethrow;
        }
      });

  Future<AuthSession?> readSessionForIdentity(String expectedIdentity) => _serialized(() async {
        try {
          final current = await _readStoredSession();
          final session = current?.session;
          if (session == null) {
            _cachedSession = null;
            return null;
          }
          // A stale caller must not erase the cache for the valid replacement session.
          if (session.identity != expectedIdentity || _cachedSession?.identity != expectedIdentity) {
            return null;
          }
          return session;
        } catch (_) {
          _cachedSession = null;
          rethrow;
        }
      });

  Future<int?> readAdminId() async {
    final session = _cachedSession ?? await readSession();
    return session?.adminId;
  }

  /// A signed-out tombstone prevents incomplete legacy keys from being imported
  /// again after logout or a corrupt/partial legacy session.
  Future<void> clearSession() {
    invalidatePendingLogins();
    return _serialized(_writeSignedOut);
  }

  Future<_StoredAuthSession?> _readStoredSession() async {
    try {
      final raw = await _storage.read(key: sessionRecordKey);
      if (raw != null) {
        try {
          final record = _decodeRecord(raw);
          if (record.signedOut) {
            _cachedSession = null;
            await _deleteLegacyKeysBestEffort();
            return null;
          }
          _cachedSession = record.session;
          await _deleteLegacyKeysBestEffort();
          return record;
        } on _UnsupportedAuthStorageVersion {
          _cachedSession = null;
          rethrow;
        } catch (_) {
          // A present but invalid canonical record must never fall back to stale
          // legacy token keys. Tombstone first, then best-effort remove old keys.
          await _writeSignedOut();
          return null;
        }
      }
      return _migrateLegacySession();
    } catch (_) {
      _cachedSession = null;
      rethrow;
    }
  }

  Future<_StoredAuthSession?> _migrateLegacySession() async {
    final adminIdRaw = await _storage.read(key: adminIdKey);
    final adminName = await _storage.read(key: adminNameKey);
    final accessToken = await _storage.read(key: accessTokenKey);
    final refreshToken = await _storage.read(key: refreshTokenKey);
    final oldRefreshState = await _storage.read(key: _legacyRefreshRequestStateKey);
    final hasLegacyData = [adminIdRaw, adminName, accessToken, refreshToken, oldRefreshState]
        .any((value) => value != null);
    if (!hasLegacyData) {
      _cachedSession = null;
      return null;
    }

    final adminId = int.tryParse(adminIdRaw ?? '');
    if (adminId == null || adminId <= 0 || accessToken == null || refreshToken == null) {
      await _writeSignedOut();
      return null;
    }
    final session = AuthSession(
      adminId: adminId,
      adminName: adminName,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
    if (!session.hasCorrelatedTokenPair) {
      await _writeSignedOut();
      return null;
    }

    final marker = _decodeLegacyRefreshState(oldRefreshState, refreshToken);
    if (oldRefreshState != null && marker == null) {
      // An unreadable replay marker may mean the old refresh token was already
      // consumed. Do not migrate a session whose retry state cannot be proven.
      await _writeSignedOut();
      return null;
    }
    final migrated = _StoredAuthSession(
      session,
      refreshFingerprint: marker?.$1,
      refreshRequestId: marker?.$2,
    );
    await _writeActive(migrated);
    return migrated;
  }

  Future<void> _writeActive(_StoredAuthSession stored) async {
    final session = stored.session;
    if (stored.signedOut || session == null) throw StateError('Active session is required');
    _validateSession(session);
    if (!_validRefreshState(stored)) throw StateError('Invalid refresh retry state');
    final raw = jsonEncode({
      'version': _recordVersion,
      'state': 'active',
      'adminId': session.adminId,
      'adminName': session.adminName,
      'accessToken': session.accessToken,
      'refreshToken': session.refreshToken,
      'refreshRequest': stored.refreshRequestId == null
          ? null
          : {
              'fingerprint': stored.refreshFingerprint,
              'id': stored.refreshRequestId,
            },
    });

    // Invalidate the cache before I/O; on any failed/ambiguous write, callers
    // must not keep issuing requests from a stale in-memory snapshot.
    _cachedSession = null;
    await _storage.write(key: sessionRecordKey, value: raw);
    final persisted = await _storage.read(key: sessionRecordKey);
    if (persisted != raw) throw StateError('Secure session write could not be verified');
    final verified = _decodeRecord(persisted!);
    if (verified.signedOut || verified.session?.identity != session.identity ||
        verified.session?.accessToken != session.accessToken ||
        verified.session?.refreshToken != session.refreshToken) {
      throw StateError('Secure session record did not match the committed session');
    }
    _cachedSession = verified.session;
    await _deleteLegacyKeysBestEffort();
  }

  Future<void> _writeSignedOut() async {
    _cachedSession = null;
    const signedOut = '{"version":2,"state":"signed_out"}';
    await _storage.write(key: sessionRecordKey, value: signedOut);
    if (await _storage.read(key: sessionRecordKey) != signedOut) {
      throw StateError('Signed-out state could not be verified');
    }
    await _deleteLegacyKeysBestEffort();
  }

  Future<void> _deleteLegacyKeysBestEffort() async {
    for (final key in _legacyKeys) {
      try {
        await _storage.delete(key: key);
      } catch (_) {
        // The active record/tombstone is authoritative, so stale legacy keys
        // can never be imported while this marker remains present.
      }
    }
  }

  _StoredAuthSession _decodeRecord(String raw) {
    final decoded = jsonDecode(raw);
    if (decoded is! Map) throw const FormatException('Invalid auth record');
    final version = decoded['version'];
    if (version is int && version > _recordVersion) {
      throw _UnsupportedAuthStorageVersion(version);
    }
    if (version != _recordVersion) throw const FormatException('Unsupported auth record version');
    if (decoded['state'] == 'signed_out') {
      return const _StoredAuthSession.signedOut();
    }
    if (decoded['state'] != 'active') throw const FormatException('Invalid auth record state');

    final adminId = decoded['adminId'];
    final accessToken = decoded['accessToken'];
    final refreshToken = decoded['refreshToken'];
    final adminName = decoded['adminName'];
    if (adminId is! int || adminId <= 0 || accessToken is! String || refreshToken is! String ||
        (adminName != null && adminName is! String)) {
      throw const FormatException('Incomplete auth record');
    }
    final session = AuthSession(
      adminId: adminId,
      adminName: adminName as String?,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
    _validateSession(session);

    String? fingerprint;
    String? requestId;
    final refreshRequest = decoded['refreshRequest'];
    if (refreshRequest != null) {
      if (refreshRequest is! Map || refreshRequest['fingerprint'] is! String ||
          refreshRequest['id'] is! String) {
        throw const FormatException('Invalid refresh retry state');
      }
      fingerprint = refreshRequest['fingerprint'] as String;
      requestId = refreshRequest['id'] as String;
    }
    final stored = _StoredAuthSession(
      session,
      refreshFingerprint: fingerprint,
      refreshRequestId: requestId,
    );
    if (!_validRefreshState(stored)) throw const FormatException('Invalid refresh retry state');
    return stored;
  }

  static bool _validRefreshState(_StoredAuthSession stored) {
    final fingerprint = stored.refreshFingerprint;
    final requestId = stored.refreshRequestId;
    final session = stored.session;
    if (fingerprint == null && requestId == null) return true;
    if (stored.signedOut || session == null || fingerprint == null) return false;
    return RegExp(r'^[0-9a-f]{64}$').hasMatch(fingerprint) &&
        fingerprint == refreshTokenFingerprint(session.refreshToken) &&
        isValidRefreshIdempotencyKey(requestId);
  }

  static (String, String)? _decodeLegacyRefreshState(String? raw, String refreshToken) {
    if (raw == null) return null;
    final separator = raw.indexOf(':');
    if (separator != 64 || raw.indexOf(':', separator + 1) != -1) return null;
    final fingerprint = raw.substring(0, separator);
    final requestId = raw.substring(separator + 1);
    if (fingerprint != refreshTokenFingerprint(refreshToken) ||
        !isValidRefreshIdempotencyKey(requestId)) return null;
    return (fingerprint, requestId);
  }

  static void _validateSession(AuthSession session) {
    if (!session.hasCorrelatedTokenPair) {
      throw const FormatException('Access and refresh tokens do not identify one valid MOBILE session');
    }
  }
}

class _StoredAuthSession {
  const _StoredAuthSession(
    this.session, {
    this.refreshFingerprint,
    this.refreshRequestId,
  }) : signedOut = false;

  const _StoredAuthSession.signedOut()
      : session = null,
        refreshFingerprint = null,
        refreshRequestId = null,
        signedOut = true;

  final AuthSession? session;
  final String? refreshFingerprint;
  final String? refreshRequestId;
  final bool signedOut;

  _StoredAuthSession withRefreshRequest(String fingerprint, String requestId) =>
      _StoredAuthSession(session!, refreshFingerprint: fingerprint, refreshRequestId: requestId);

  _StoredAuthSession withSession(AuthSession value) => _StoredAuthSession(
        value,
        refreshFingerprint: refreshFingerprint,
        refreshRequestId: refreshRequestId,
      );
}

class _UnsupportedAuthStorageVersion implements Exception {
  const _UnsupportedAuthStorageVersion(this.version);
  final int version;
}
