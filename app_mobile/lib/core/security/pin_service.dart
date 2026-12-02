import 'package:crypto/crypto.dart';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Dịch vụ quản lý mã PIN 6 số (6-Digit PIN Service).
/// Lưu trữ băm SHA-256 an toàn kèm salt ngẫu nhiên trong Secure Storage.
class PinService {
  PinService({FlutterSecureStorage? storage}) : _storage = storage ?? const FlutterSecureStorage();

  static const String _pinHashKey = 'security_pin_hash';
  static const String _pinSaltKey = 'security_pin_salt';
  static const String _pinEnabledKey = 'security_pin_enabled';

  final FlutterSecureStorage _storage;

  /// Kiểm tra xem người dùng đã bật mã PIN chưa.
  Future<bool> isPinEnabled() async {
    final enabled = await _storage.read(key: _pinEnabledKey);
    return enabled == 'true';
  }

  /// Thiết lập mã PIN mới (6 chữ số).
  Future<void> setPin(String pin) async {
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      throw ArgumentError('Mã PIN phải đúng 6 chữ số.');
    }
    final salt = DateTime.now().millisecondsSinceEpoch.toString();
    final hash = _hashPin(pin, salt);

    await Future.wait([
      _storage.write(key: _pinHashKey, value: hash),
      _storage.write(key: _pinSaltKey, value: salt),
      _storage.write(key: _pinEnabledKey, value: 'true'),
    ]);
  }

  /// Xác thực mã PIN người dùng nhập.
  Future<bool> verifyPin(String pin) async {
    try {
      final storedHash = await _storage.read(key: _pinHashKey);
      final storedSalt = await _storage.read(key: _pinSaltKey);
      if (storedHash == null || storedSalt == null) return false;

      final computedHash = _hashPin(pin, storedSalt);
      return computedHash == storedHash;
    } catch (_) {
      return false;
    }
  }

  /// Tắt và xóa mã PIN.
  Future<void> disablePin() async {
    await Future.wait([
      _storage.delete(key: _pinHashKey),
      _storage.delete(key: _pinSaltKey),
      _storage.write(key: _pinEnabledKey, value: 'false'),
    ]);
  }

  String _hashPin(String pin, String salt) {
    final bytes = utf8.encode('$pin:$salt:QBankPinSecure2026');
    return sha256.convert(bytes).toString();
  }
}
