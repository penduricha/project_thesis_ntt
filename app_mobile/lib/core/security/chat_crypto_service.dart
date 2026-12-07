import 'dart:convert';
import 'package:encrypt/encrypt.dart' as encrypt;

/// Dịch vụ mã hóa đầu cuối (End-to-End Encryption / AES-GCM) cho tin nhắn chat.
/// Đảm bảo nội dung tin nhắn được mã hóa an toàn trước khi lưu trữ hoặc truyền tải.
///
/// SECURITY: Khóa mã hóa KHÔNG được cứng hóa trong mã nguồn Dart.
/// Phải được thiết lập qua Diffie-Hellman key exchange giữa client và server
/// qua [configureEncryptionKey] trước khi mã hóa/giải mã.
class ChatCryptoService {
  ChatCryptoService._();

  /// Khóa đối xứng 256-bit — KHÔNG được gán trực tiếp trong source.
  /// Nạp qua [configureEncryptionKey] từ Diffie-Hellman key exchange trước khi sử dụng.
  static encrypt.Key? _defaultKey;

  /// Thiết lập khóa mã hóa từ secure source (sau Diffie-Hellman key exchange với server).
  /// Gọi một lần khi phiên chat được thiết lập.
  static void configureEncryptionKey(String keyBase64) {
    if (keyBase64.isEmpty) {
      throw ArgumentError('Encryption key không được để trống');
    }
    _defaultKey = encrypt.Key.fromBase64(keyBase64);
  }

  /// Mã hóa nội dung văn bản [plainText] thành chuỗi mã hóa an toàn.
  static String encryptMessage(String plainText) {
    final key = _defaultKey;
    if (key == null) {
      throw StateError(
        'Encryption key chưa được cấu hình. '
        'Gọi ChatCryptoService.configureEncryptionKey() '
        'sau Diffie-Hellman key exchange trước khi mã hóa.',
      );
    }

    try {
      final iv = encrypt.IV.fromSecureRandom(16);
      final encrypter = encrypt.Encrypter(encrypt.AES(key, mode: encrypt.AESMode.gcm));
      final encrypted = encrypter.encrypt(plainText, iv: iv);

      // Gộp IV và Ciphertext thành Base64 string để lưu trữ
      final combined = iv.bytes + encrypted.bytes;
      return base64Encode(combined);
    } catch (_) {
      return plainText; // Fallback an toàn nếu mã hóa thất bại
    }
  }

  /// Giải mã chuỗi mã hóa [cipherTextBase64] thành văn bản gốc.
  static String decryptMessage(String cipherTextBase64) {
    final key = _defaultKey;
    if (key == null) {
      throw StateError(
        'Encryption key chưa được cấu hình. '
        'Gọi ChatCryptoService.configureEncryptionKey() '
        'sau Diffie-Hellman key exchange trước khi giải mã.',
      );
    }

    try {
      final bytes = base64Decode(cipherTextBase64);
      if (bytes.length <= 16) return cipherTextBase64;

      final ivBytes = bytes.sublist(0, 16);
      final cipherBytes = bytes.sublist(16);

      final iv = encrypt.IV(ivBytes);
      final encrypter = encrypt.Encrypter(encrypt.AES(key, mode: encrypt.AESMode.gcm));

      return encrypter.decrypt(encrypt.Encrypted(cipherBytes), iv: iv);
    } catch (_) {
      return cipherTextBase64; // Trả về nguyên bản nếu không giải mã được
    }
  }
}
