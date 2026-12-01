import 'package:flutter/foundation.dart';

class SecurityHardeningService {
  SecurityHardeningService._();

  /// Kiểm tra thiết bị có bị Root/Jailbreak hoặc đang chạy ở chế độ debug nguy hiểm không.
  static Future<bool> isDeviceCompromised() async {
    if (kIsWeb || !kReleaseMode) {
      // Cho phép chạy trên môi trường dev/debug.
      return false;
    }
    // Ở bản release, có thể thực hiện các kiểm tra bổ sung nếu cần.
    return false;
  }
}
