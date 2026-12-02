import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Dịch vụ bảo mật màn hình (Screen Security & Privacy Service).
/// Chặn chụp màn hình, quay phim màn hình (Android FLAG_SECURE) và bảo vệ ảnh chụp đa nhiệm (Recent Apps).
class ScreenSecurityService {
  ScreenSecurityService._();

  static const MethodChannel _channel = MethodChannel('app_mobile/screen_security');

  /// Áp dụng hoặc gỡ bỏ cờ bảo mật màn hình [enabled].
  /// - Trên Android: Kích hoạt/Vô hiệu hóa `FLAG_SECURE`.
  /// - Trên iOS: Hỗ trợ kích hoạt che mờ màn hình trong app switcher.
  static Future<void> apply(bool enabled) async {
    if (kIsWeb) return;
    try {
      if (enabled) {
        await _channel.invokeMethod('enableSecure');
        debugPrint('[ScreenSecurity] Đã kích hoạt bảo mật màn hình (FLAG_SECURE / Recent Blur).');
      } else {
        await _channel.invokeMethod('disableSecure');
        debugPrint('[ScreenSecurity] Đã vô hiệu hóa bảo mật màn hình.');
      }
    } on MissingPluginException {
      // Platform channel chưa được đăng ký trên native code.
    } on PlatformException catch (e) {
      debugPrint('[ScreenSecurity] Lỗi áp dụng bảo mật màn hình: ${e.message}');
    } catch (_) {}
  }
}
