import 'dart:convert';
import 'package:crypto/crypto.dart';
import '../../core/utils/uuid_v4.dart';

/// Dịch vụ ký số yêu cầu API (HMAC-SHA256 Request Signing).
/// Chống các cuộc tấn công Replay Attack và giả mạo request API.
class ApiSignatureService {
  ApiSignatureService._();

  // Khóa bí mật chia sẻ (Production nên được bảo vệ trong native code / NDK obfuscation)
  static const String _clientSecretKey = 'QBANK_MOBILE_SECURE_HMAC_SECRET_2026';

  /// Tạo headers chứa chữ ký bảo mật cho request API.
  /// Bao gồm: X-Timestamp, X-Nonce, và X-Signature (HMAC-SHA256).
  static Map<String, String> generateSignatureHeaders({
    required String method,
    required String path,
    String bodyPayload = '',
  }) {
    final timestamp = DateTime.now().millisecondsSinceEpoch.toString();
    final nonce = generateUuidV4();

    // Chuỗi dữ liệu cần ký: Method + Path + Timestamp + Nonce + Payload
    final rawData = '$method|$path|$timestamp|$nonce|$bodyPayload';

    final keyBytes = utf8.encode(_clientSecretKey);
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
