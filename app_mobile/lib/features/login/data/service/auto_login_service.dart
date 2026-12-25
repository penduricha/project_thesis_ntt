import 'package:dio/dio.dart';

import '../../../../core/network/spring_config_header.dart';
import '../../../../core/storage/auth_storage.dart';
import '../model/auto_login_result.dart';

/// Calls Spring auto-login APIs with credentials in the Authorization header:
///  - POST /api/mobile/admin/auth/login/auto/access-token
///  - POST /api/mobile/admin/auth/login/auto/refresh-token
///
/// adminId không cần gửi: server lấy từ chính token. Client có validateStatus < 500
/// nên 401 được đọc như phản hồi bình thường thay vì ném lỗi.
class AutoLoginService {
  AutoLoginService({Dio? dio, AuthStorage? authStorage})
      : _dio = dio ?? SpringConfigHeader().getApiClientNoHeaders(),
        _authStorage = authStorage ?? AuthStorage();

  static const String _accessTokenPath = '/admin/auth/login/auto/access-token';
  static const String _refreshTokenPath = '/admin/auth/login/auto/refresh-token';
  static const Duration _refreshRetryDelay = Duration(seconds: 1);
  static const int _maxRefreshAttempts = 2;

  final Dio _dio;
  final AuthStorage _authStorage;

  Future<AutoLoginResult> loginByAccessToken(
    String accessToken, {
    required int expectedAdminId,
  }) async {
    // Do not send a locally mismatched or malformed credential. Claims are only
    // correlation data; the server still verifies signature, expiry and revocation.
    if (AuthSession.tokenIdentity(accessToken, adminId: expectedAdminId, tokenType: 'ACCESS') == null) {
      return const AutoLoginFailure();
    }
    final response = await _post(_accessTokenPath, accessToken);
    if (response == null) return const AutoLoginFailure();
    return _map(response, onSuccess: (body) {
      final data = body['data'];
      final adminId = data is Map ? _parseAdminId(data['adminId']) : null;
      return adminId == expectedAdminId
          ? const AutoLoginSuccess()
          : const AutoLoginFailure();
    });
  }

  /// [adminId] chỉ dùng để ghép lại phiên mới (phản hồi refresh chỉ chứa token).
  Future<AutoLoginResult> loginByRefreshToken(
    String refreshToken, {
    required int adminId,
  }) async {
    // The key is stable for this old refresh token. A bounded retry is therefore
    // safe: the server either completes the original rotation or replays its
    // cached result instead of consuming the token a second time.
    final String requestId;
    try {
      requestId = await _authStorage.getOrCreateRefreshIdempotencyKey(refreshToken);
    } catch (_) {
      return const AutoLoginFailure();
    }
    for (var attempt = 0; attempt < _maxRefreshAttempts; attempt++) {
      final response = await _post(
        _refreshTokenPath,
        refreshToken,
        idempotencyKey: requestId,
      );
      if (response == null) {
        if (attempt + 1 < _maxRefreshAttempts) {
          await Future<void>.delayed(_refreshRetryDelay);
          continue;
        }
        return const AutoLoginFailure();
      }

      final result = _map(
        response,
        onSuccess: (body) {
          final data = body['data'];
          final responseAdminId = data is Map ? _parseAdminId(data['adminId']) : null;
          final access = data is Map ? data['accessToken'] : null;
          final refresh = data is Map ? data['refreshToken'] : null;
          if (responseAdminId != adminId || access is! String || refresh is! String ||
              access.isEmpty || refresh.isEmpty ||
              !AuthSession.areTokensCorrelated(
                adminId: adminId,
                accessToken: access,
                refreshToken: refresh,
              )) {
            return const AutoLoginFailure();
          }
          return AutoLoginSuccess(
            newSession: AuthSession(
              adminId: adminId,
              accessToken: access,
              refreshToken: refresh,
            ),
          );
        },
      );
      if (result is! AutoLoginFailure) return result;

      // Retry only an ambiguous server result (5xx) or malformed 200 response.
      // A definite 4xx is returned as-is; notably, a 401 is never retried.
      final status = response.statusCode;
      final ambiguous = (status != null && status >= 500) || status == 200;
      if (!ambiguous || attempt + 1 >= _maxRefreshAttempts) return result;
      await Future<void>.delayed(_refreshRetryDelay);
    }
    return const AutoLoginFailure();
  }

  Future<Response<Map<String, dynamic>>?> _post(
    String path,
    String token, {
    String? idempotencyKey,
  }) async {
    try {
      return await _dio.post<Map<String, dynamic>>(
        path,
        options: Options(headers: {
          'Authorization': 'Bearer $token',
          if (idempotencyKey != null) 'Idempotency-Key': idempotencyKey,
        }),
      );
    } on DioException {
      return null;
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

  AutoLoginResult _map(
    Response<Map<String, dynamic>> response, {
    required AutoLoginResult Function(Map<String, dynamic> body) onSuccess,
  }) {
    final body = response.data;
    return switch (response.statusCode) {
      200 when body != null && body['success'] == true => onSuccess(body),
      401 => const AutoLoginUnauthorized(),
      _ => const AutoLoginFailure(),
    };
  }
}
