import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';

/// Xác thực sinh trắc học trên thiết bị (vân tay / Face ID).
///
/// FL-02 (đã sửa): bản cũ trả `true` khi thiết bị KHÔNG có phần cứng sinh trắc học,
/// với comment "fallback an toàn". Đó là fail-OPEN: mọi máy không vân tay đều tự động
/// "đậu" màn khoá sinh trắc học. Nguyên tắc của khoá màn hình là suy ra an toàn khi có lỗi,
/// nên giờ mặc định là `denied`/`unavailable` và người gọi phải chọn phương án dự phòng
/// (PIN) thay vì mở khoá.
class BiometricAuthService {
  BiometricAuthService._();

  static final LocalAuthentication _auth = LocalAuthentication();

  /// Thiết bị có phần cứng sinh trắc học (hoặc PIN/pattern dự phòng của hệ thống) không.
  static Future<bool> canAuthenticate() async {
    try {
      return await _auth.canCheckBiometrics || await _auth.isDeviceSupported();
    } on PlatformException catch (e) {
      debugPrint('[BiometricAuth] Lỗi kiểm tra phần cứng: ${e.message}');
      return false;
    } catch (_) {
      return false;
    }
  }

  /// Chỉ phần cứng sinh trắc học thật (không tính mã khoá thiết bị dự phòng).
  static Future<bool> hasBiometricHardware() async {
    try {
      return await _auth.canCheckBiometrics;
    } catch (_) {
      return false;
    }
  }

  /// Kết quả một lần xác thực — phân biệt "sai", "không có phần cứng" và "lỗi hệ thống"
  /// để caller quyết định dự phòng bằng PIN thay vì đánh đồng tất cả.
  static Future<BiometricOutcome> authenticateUnlock(
    String localizedReason, {
    bool biometricOnly = false,
  }) async {
    if (!await canAuthenticate()) return BiometricOutcome.unavailable;
    try {
      final ok = await _auth.authenticate(
        localizedReason: localizedReason,
        options: AuthenticationOptions(
          stickyAuth: true,
          // Không cho phép dùng PIN/Pattern hệ thống trừ khi caller chủ đích (mặc định false).
          biometricOnly: biometricOnly,
          useErrorDialogs: true,
        ),
      );
      return ok ? BiometricOutcome.granted : BiometricOutcome.denied;
    } on PlatformException catch (e) {
      debugPrint('[BiometricAuth] Lỗi xác thực: ${e.code} - ${e.message}');
      return BiometricOutcome.error;
    } catch (e) {
      debugPrint('[BiometricAuth] Lỗi không xác định: $e');
      return BiometricOutcome.error;
    }
  }

  /// API cũ, giữ cho các caller hiện có. CHANGED: lỗi/thiếu phần cứng nay trả `false`.
  static Future<bool> authenticate(
    String localizedReason, {
    bool biometricOnly = false,
  }) async {
    final outcome = await authenticateUnlock(localizedReason, biometricOnly: biometricOnly);
    return outcome == BiometricOutcome.granted;
  }

  /// Hủy bỏ phiên xác thực hiện tại (nếu đang hiển thị prompt).
  static Future<void> cancelAuthentication() async {
    try {
      await _auth.stopAuthentication();
    } catch (_) {}
  }
}

enum BiometricOutcome {
  granted,
  /// Người dùng huỷ hoặc nhập sai.
  denied,
  /// Thiết bị không có sinh trắc học / không có khoá hệ thống -> phải dùng PIN.
  unavailable,
  /// Lỗi nền tảng (plugin chưa cài, Activity bị phá…). Coi như chưa mở được khoá.
  error;

  bool get isGranted => this == BiometricOutcome.granted;
}
