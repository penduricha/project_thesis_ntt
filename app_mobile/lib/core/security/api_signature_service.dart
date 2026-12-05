import 'dart:convert';
import 'package:crypto/crypto.dart';
import '../../core/utils/uuid_v4.dart';

/// Dịch vụ ký số yêu cầu API (HMAC-SHA256 Request Signing).
/// Chống các cuộc tấn công Replay Attack và giả mạo request API.
///
/// SECURITY: Khóa HMAC KHÔNG được cứng hóa trong mã nguồn Dart.
/// Phải được nạp từ native secure storage (Android NDK / iOS Keychain)
/// hoặc từ server qua secure channel khi khởi động app qua [configureClientSecretKey].
class ApiSignatureService {
  ApiSignatureService._();

  /// Khóa bí mật chia sẻ — KHÔNG được gán trực tiếp trong source.
  /// Nạp qua [configureClientSecretKey] từ secure source trước khi sử dụng.
  static String? _clientSecretKey;

  /// Thiết lập khóa HMAC từ secure source (native secure storage / server).
  /// Gọi một lần khi app khởi động.
  static void configureClientSecretKey(String key) {
    if (key.isEmpty) {
      throw ArgumentError('Client secret key không được để trống');
    }
    _clientSecretKey = key;
  }

  /// Tạo headers chứa chữ ký bảo mật cho request API.
  /// Bao gồm: X-Timestamp, X-Nonce, và X-Signature (HMAC-SHA256).
  static Map<String, String> generateSignatureHeaders({
    required String method,
    required String path,
    String bodyPayload = '',
  }) {
    final key = _clientSecretKey;
    if (key == null || key.isEmpty) {
      throw StateError(
        'Client secret key chưa được cấu hình. '
        'Gọi ApiSignatureService.configureClientSecretKey() '
        'từ native secure storage hoặc server trước khi ký request.',
      );
    }

    final timestamp = DateTime.now().millisecondsSinceEpoch.toString();
    final nonce = generateUuidV4();

    // Chuỗi dữ liệu cần ký: Method + Path + Timestamp + Nonce + Payload
    final rawData = '$method|$path|$timestamp|$nonce|$bodyPayload';

    final keyBytes = utf8.encode(key);
    final dataBytes = utf8.encode(rawData);

    final hmac = Hmac(sha256, keyBytes);
    final digest = hmac.convert(dataBytes);
    final signature = digest.toString();

    return {
      'X-Timestamp': timestamp,
      'X-Nonce': nonce,
      'X-Signature': signature,
    };
  }
}
