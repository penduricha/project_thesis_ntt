import 'package:flutter/foundation.dart';

import '../../../../core/storage/auth_storage.dart';
import '../../../chat/application/chat_controller.dart';
import '../../data/model/logout_result.dart';
import '../../data/service/logout_service.dart';

/// Điều phối đăng xuất: lấy token đã lưu -> gọi API -> xóa phiên cục bộ.
/// Giao diện chỉ lắng nghe [isLoading] và nhận [LogoutResult].
class LogoutController extends ChangeNotifier {
  LogoutController({
    LogoutService? logoutService,
    AuthStorage? authStorage,
    ChatController? chat,
  })  : _logoutService = logoutService ?? LogoutService(),
        _authStorage = authStorage ?? AuthStorage(),
        _chat = chat ?? ChatController.instance;

  final LogoutService _logoutService;
  final AuthStorage _authStorage;
  final ChatController _chat;

  bool _isLoading = false;
  bool _isDisposed = false;

  /// true khi đang xử lý API: giao diện dùng để hiện spinner và khóa các nút.
  bool get isLoading => _isLoading;

  Future<LogoutResult> logout({String? expectedIdentity}) async {
    if (expectedIdentity != AuthStorage.cachedSession?.identity) return const LogoutSuperseded();
    final generation = AuthStorage.beginLogout();
    _setLoading(true);
    final result = await _performLogout(generation, expectedIdentity);

    // Thất bại: mở khóa để người dùng thử lại.
    // Thành công: giữ nguyên spinner cho tới khi hộp thoại đóng, tránh chữ
    // "Đăng xuất" nháy lại trong lúc hộp thoại đang mờ dần.
    if (result is! LogoutSuccess) _setLoading(false);
    return result;
  }

  /// Không bao giờ ném lỗi: mọi sự cố ngoài ý muốn đều đổi thành [LogoutFailure].
  Future<LogoutResult> _performLogout(int generation, String? expectedIdentity) async {
    try {
      final session = AuthStorage.cachedSession ?? await _authStorage.readSession();
      if (!AuthStorage.isTransitionCurrent(generation) || session?.identity != expectedIdentity) {
        return const LogoutSuperseded();
      }
      if (session != null) {
        final result = await _logoutService.logout(
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
        );
        if (!AuthStorage.isTransitionCurrent(generation)) return const LogoutSuperseded();
        if (result is! LogoutSuccess) return result;
      }
      final cleared = await _authStorage.clearForLogout(generation, session?.identity);
      if (!cleared) return const LogoutSuperseded();
      await _chat.stopForSession(session?.identity);
      if (!AuthStorage.isTransitionCurrent(generation) || AuthStorage.cachedSession != null) {
        return const LogoutSuperseded();
      }
      return LogoutSuccess(generation: generation);
    } catch (_) {
      return const LogoutFailure();
    }
  }

  void _setLoading(bool value) {
    if (_isDisposed || _isLoading == value) return;
    _isLoading = value;
    notifyListeners();
  }

  @override
  void dispose() {
    _isDisposed = true;
    super.dispose();
  }
}
