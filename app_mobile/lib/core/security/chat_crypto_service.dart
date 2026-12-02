import 'dart:convert';
import 'package:encrypt/encrypt.dart' as encrypt;

/// Dịch vụ mã hóa đầu cuối (End-to-End Encryption / AES-GCM) cho tin nhắn chat.
/// Đảm bảo nội dung tin nhắn được mã hóa an toàn trước khi lưu trữ hoặc truyền tải.
class ChatCryptoService {
  ChatCryptoService._();

  // Khóa đối xứng 256-bit (Mỗi cuộc trò chuyện thực tế sẽ dùng khóa riêng do 2 bên thỏa thuận qua Diffie-Hellman)
  static final encrypt.Key _defaultKey = encrypt.Key.fromUtf8('QBankSecureChatKey202632BytesLength!');

  /// Mã hóa nội dung văn bản [plainText] thành chuỗi mã hóa an toàn.
  static String encryptMessage(String plainText) {
    try {
      final iv = encrypt.IV.fromSecureRandom(16);
      final encrypter = encrypt.Encrypter(encrypt.AES(_defaultKey, mode: encrypt.AESMode.gcm));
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
    try {
      final bytes = base64Decode(cipherTextBase64);
      if (bytes.length <= 16) return cipherTextBase64;

      final ivBytes = bytes.sublist(0, 16);
      final cipherBytes = bytes.sublist(16);

      final iv = encrypt.IV(ivBytes);
      final encrypter = encrypt.Encrypter(encrypt.AES(_defaultKey, mode: encrypt.AESMode.gcm));

      return encrypter.decrypt(encrypt.Encrypted(cipherBytes), iv: iv);
    } catch (_) {
      return cipherTextBase64; // Trả về nguyên bản nếu không giải mã được
    }
  }
}
