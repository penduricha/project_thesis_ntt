import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Dịch vụ chứng thực thiết bị phần cứng (Google Play Integrity & Apple App Attest).
/// Đảm bảo request xuất phát từ ứng dụng chính chủ, chưa bị can thiệp binary.
class DeviceAttestationService {
  DeviceAttestationService._();

  static const MethodChannel _channel = MethodChannel('app_mobile/device_attestation');

  /// Yêu cầu hệ điều hành cấp một token chứng thực phần cứng (Attestation Token).
  /// [nonce] là chuỗi thách thức (challenge) nhận từ server để chống replay.
  static Future<String?> getAttestationToken(String nonce) async {
    if (kIsWeb) return null;
    if (!kReleaseMode) {
      debugPrint('[DeviceAttestation] Môi trường Debug: Bỏ qua lấy Play Integrity / App Attest token.');
      return 'mock_attestation_token_dev_${DateTime.now().millisecondsSinceEpoch}';
    }

    try {
      final String? token = await _channel.invokeMethod<String>('getAttestationToken', {
        'nonce': nonce,
      });
      return token;
    } on MissingPluginException {
      debugPrint('[DeviceAttestation] Native channel chưa được cài đặt.');
      return null;
    } on PlatformException catch (e) {
      debugPrint('[DeviceAttestation] Lỗi lấy chứng thực phần cứng: ${e.message}');
      return null;
    } catch (_) {
      return null;
    }
  }
}
