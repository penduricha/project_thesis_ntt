import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Dịch vụ bảo mật phần cứng và chống gian lận (Security Hardening & Integrity Check).
/// Được thiết kế với thuật toán kiểm tra tính toàn vẹn thiết bị (Root/Jailbreak/Debugger detection)
/// theo chuẩn kiến trúc bảo mật ngân hàng và ví điện tử.
class SecurityHardeningService {
  SecurityHardeningService._();

  static const MethodChannel _channel = MethodChannel('app_mobile/security_hardening');

  /// Kiểm tra thiết bị có bị Root (Android), Jailbreak (iOS) hoặc đang bị gắn Debugger xâm nhập không.
  /// Trả về `true` nếu thiết bị bị xâm phạm (compromised), `false` nếu an toàn.
  static Future<bool> isDeviceCompromised() async {
    if (kIsWeb) return false;

    // Trong môi trường Debug/Profile, cho phép chạy phục vụ dev.
    if (!kReleaseMode) {
      debugPrint('[SecurityHardening] Debug/Profile mode: Bỏ qua kiểm tra Root/Jailbreak.');
      return false;
    }

    try {
      final Map<String, dynamic>? result = await _channel.invokeMapMethod<String, dynamic>('checkIntegrity');
      if (result == null) return false;

      final bool isRootedOrJailbroken = result['isRooted'] == true || result['isJailbroken'] == true;
      final bool isDebuggerAttached = result['isDebuggerAttached'] == true;

      if (isRootedOrJailbroken) {
        debugPrint('[SecurityHardening] CẢNH BÁO: Phát hiện thiết bị đã bị Root hoặc Jailbreak!');
      }
      if (isDebuggerAttached) {
        debugPrint('[SecurityHardening] CẢNH BÁO: Phát hiện Debugger đang gắn vào tiến trình ứng dụng!');
      }

      return isRootedOrJailbroken || isDebuggerAttached;
    } on MissingPluginException {
      return false;
    } on PlatformException catch (e) {
      debugPrint('[SecurityHardening] Lỗi khi kiểm tra tính toàn vẹn thiết bị: ${e.message}');
      return false;
    } catch (_) {
      return false;
    }
  }
}
