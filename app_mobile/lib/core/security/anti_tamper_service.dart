import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Dịch vụ chống gỡ rối và can thiệp thời gian thực (Anti-Tampering & Anti-Frida Service).
/// Quét định kỳ các kỹ thuật hook, memory injection và debug hook.
class AntiTamperService {
  AntiTamperService._();

  static const MethodChannel _channel = MethodChannel('app_mobile/anti_tamper');
  static Timer? _tamperCheckTimer;

  /// Bắt đầu chạy ngầm tiến trình quét phát hiện Frida / Debugger định kỳ mỗi [interval].
  static void startMonitoring({Duration interval = const Duration(seconds: 15)}) {
    if (kIsWeb || !kReleaseMode) return; // Chỉ chạy trên Production Release

    _tamperCheckTimer?.cancel();
    _tamperCheckTimer = Timer.periodic(interval, (_) async {
      try {
        final bool isTampered = await _channel.invokeMethod<bool>('detectTampering') ?? false;
        if (isTampered) {
          debugPrint('[AntiTamper] PHÁT HIỆN CAN THIỆP GỠ RỐI (FRIDA / HOOKING)! Đang khóa ứng dụng...');
          // Thực hiện hành động phòng vệ: Thoát ứng dụng hoặc xóa sạch Secure Storage
          SystemNavigator.pop();
        }
      } catch (_) {}
    });
  }

  /// Dừng tiến trình quét.
  static void stopMonitoring() {
    _tamperCheckTimer?.cancel();
    _tamperCheckTimer = null;
  }
}
