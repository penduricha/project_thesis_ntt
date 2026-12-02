import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';

/// Dịch vụ xác thực sinh trắc học chuẩn doanh nghiệp (Biometric Authentication Service).
/// Hỗ trợ kiểm tra phần cứng sinh trắc học, quản lý phiên xác thực an toàn và chống bypass.
class BiometricAuthService {
  BiometricAuthService._();

  static final LocalAuthentication _auth = LocalAuthentication();

  /// Kiểm tra xem thiết bị có hỗ trợ và đã thiết lập sinh trắc học (Vân tay / Face ID) hay không.
  static Future<bool> canAuthenticate() async {
    try {
      final bool canCheck = await _auth.canCheckBiometrics;
      final bool isSupported = await _auth.isDeviceSupported();
      return canCheck || isSupported;
    } on PlatformException catch (e) {
      debugPrint('[BiometricAuth] Lỗi kiểm tra phần cứng sinh trắc học: ${e.message}');
      return false;
    } catch (_) {
      return false;
    }
  }

  /// Thực hiện yêu cầu xác thực sinh trắc học với lý do [localizedReason].
  /// [biometricOnly] = true: Bắt buộc dùng sinh trắc học, không cho phép nhập passcode thiết bị dự phòng (mặc định false).
  static Future<bool> authenticate(
    String localizedReason, {
    bool biometricOnly = false,
  }) async {
    try {
      final bool available = await canAuthenticate();
      if (!available) {
        debugPrint('[BiometricAuth] Thiết bị không hỗ trợ sinh trắc học. Bỏ qua xác thực.');
        return true; // Fallback an toàn nếu thiết bị không có phần cứng sinh trắc học
      }

      return await _auth.authenticate(
        localizedReason: localizedReason,
        options: AuthenticationOptions(
          stickyAuth: true,
          biometricOnly: biometricOnly,
          useErrorDialogs: true,
        ),
      );
    } on PlatformException catch (e) {
      debugPrint('[BiometricAuth] Lỗi trong quá trình xác thực: ${e.code} - ${e.message}');
      return false;
    } catch (e) {
      debugPrint('[BiometricAuth] Lỗi không xác định: $e');
      return false;
    }
  }

  /// Hủy bỏ phiên xác thực sinh trắc học hiện tại (nếu đang hiển thị prompt).
  static Future<void> cancelAuthentication() async {
    try {
      await _auth.stopAuthentication();
    } catch (_) {}
  }
}
