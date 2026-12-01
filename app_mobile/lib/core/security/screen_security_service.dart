import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

class ScreenSecurityService {
  ScreenSecurityService._();

  static const MethodChannel _channel = MethodChannel('app_mobile/screen_security');

  static Future<void> apply(bool enabled) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      if (enabled) {
        await _channel.invokeMethod('enableSecure');
      } else {
        await _channel.invokeMethod('disableSecure');
      }
    } catch (_) {
      // Platform channel not implemented on non-Android platforms or failed gracefully.
    }
  }
}
