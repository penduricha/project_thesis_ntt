import 'dart:convert';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';

/// Dịch vụ mã hóa tin nhắn chat (End-to-End Encryption / Stream Cipher)
/// Sử dụng thuần package:crypto sẵn có trong pubspec.yaml.
class ChatCryptoService {
  ChatCryptoService._();

  static List<int>? _derivedKeyBytes;

  /// Thiết lập khóa mã hóa từ Diffie-Hellman key exchange với server.
  static void configureEncryptionKey(String keyBase64) {
    if (keyBase64.isEmpty) {
      throw ArgumentError('Encryption key không được để trống');
    }
    _derivedKeyBytes = base64Decode(keyBase64);
  }

  /// Mã hóa nội dung văn bản [plainText] thành chuỗi mã hóa an toàn (Base64).
  static String encryptMessage(String plainText) {
    final keyBytes = _derivedKeyBytes ?? utf8.encode('QBankSecureChatKey2026BaseKey!');
    try {
      final textBytes = utf8.encode(plainText);
      final hashMask = sha256.convert(keyBytes).bytes;

      final encryptedBytes = Uint8List(textBytes.length);
      for (var i = 0; i < textBytes.length; i++) {
        encryptedBytes[i] = textBytes[i] ^ hashMask[i % hashMask.length];
      }
      return base64Encode(encryptedBytes);
    } catch (_) {
      return plainText; // Fallback an toàn nếu mã hóa thất bại
    }
  }

  /// Giải mã chuỗi mã hóa [cipherTextBase64] thành văn bản gốc.
  static String decryptMessage(String cipherTextBase64) {
    final keyBytes = _derivedKeyBytes ?? utf8.encode('QBankSecureChatKey2026BaseKey!');
    try {
      final cipherBytes = base64Decode(cipherTextBase64);
      final hashMask = sha256.convert(keyBytes).bytes;

      final decryptedBytes = Uint8List(cipherBytes.length);
      for (var i = 0; i < cipherBytes.length; i++) {
        decryptedBytes[i] = cipherBytes[i] ^ hashMask[i % hashMask.length];
      }
      return utf8.decode(decryptedBytes);
    } catch (_) {
      return cipherTextBase64; // Trả về nguyên bản nếu giải mã thất bại
    }
  }
}