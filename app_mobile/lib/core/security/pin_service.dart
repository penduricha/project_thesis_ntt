import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Dịch vụ quản lý mã PIN 6 số dùng để khoá ứng dụng (app lock).
///
/// Lưu những gì bắt buộc phải lưu, và KHÔNG lưu PIN:
///  - salt ngẫu nhiên 16 byte từ [Random.secure];
///  - khoá dẫn xuất PBKDF2-HMAC-SHA256 (đúng chuẩn kéo dài khoá, không phải "1 vòng hash");
///  - số vòng lặp đã dùng, để nâng dần theo thời gian mà bản ghi cũ vẫn verify được.
///
/// Ba lỗi của bản trước (FL-04) đã sửa ở đây:
///  1. salt = `millisecondsSinceEpoch` — suy đoán được và bị lộ ngay bên cạnh hash.
///  2. `sha256(pin:salt:pepper)` một vòng — PIN 6 chữ số chỉ có 10^6 khả năng, băm một vòng
///     là cho attacker dò toàn bộ trong tích tắc nếu lấy được file storage. Pepper cứng
///     trong source Dart không tăng độ an toàn vì nằm trong chính APK/IPA.
///  3. Không giới hạn số lần thử — dò tại chỗ bao lâu cũng được.
///
/// Ghi chú trung thực: đây là khoá DEVICE-SIDE. Kẻ có quyền root hoặc trích Keychain/Keystore
/// vẫn đọc được các giá trị lưu trữ; PBKDF2 chỉ làm việc offline-crack chậm đi, không biến
/// app lock thành credential của server. Credential thật vẫn là JWT/refresh token.
class PinService {
  PinService({FlutterSecureStorage? storage, Random? random, int? iterations})
      : _storage = storage ?? const FlutterSecureStorage(),
        _random = random ?? Random.secure(),
        _iterations = iterations ?? defaultIterations;

  static const String _hashKey = 'security_pin_hash';
  static const String _saltKey = 'security_pin_salt';
  static const String _iterationsKey = 'security_pin_iterations';
  static const String _enabledKey = 'security_pin_enabled';
  static const String _failuresKey = 'security_pin_failures';
  static const String _lockUntilKey = 'security_pin_lock_until';

  /// Số vòng PBKDF2 cho bản ghi mới. Thuần Dart, đã đo trên thiết bị AOT: ~0.1–0.3s / lần dẫn xuất.
  static const int defaultIterations = 100000;
  static const int _minIterations = 1000;
  static const int _maxIterations = 2000000;

  /// Số lần nhập sai tối đa trước khi bước vào cửa sổ chờ.
  static const int freeAttempts = 3;
  /// Bậc thang thời gian chờ (giây) theo số lần sai vượt ngưỡng.
  static const List<int> _backoffSeconds = [30, 120, 600, 1800];

  static final RegExp _pinPattern = RegExp(r'^\d{6}$');

  final FlutterSecureStorage _storage;
  final Random _random;
  final int _iterations;

  /// Kiểm tra xem người dùng đã bật mã PIN chưa.
  Future<bool> isPinEnabled() async => (await _read(_enabledKey)) == 'true';

  /// Thiết lập mã PIN mới (6 chữ số).
  Future<void> setPin(String pin) async {
    if (!_pinPattern.hasMatch(pin)) {
      throw ArgumentError('Mã PIN phải đúng 6 chữ số.');
    }
    final salt = _randomBytes(16);
    final hash = _derive(pin, salt, _iterations);

    await Future.wait([
      _write(_hashKey, hash),
      _write(_saltKey, base64Encode(salt)),
      _write(_iterationsKey, '$_iterations'),
      _write(_enabledKey, 'true'),
      _delete(_failuresKey),
      _delete(_lockUntilKey),
    ]);
  }

  /// Xác thực mã PIN người dùng nhập. Trả về `false` khi sai HOẶC đang bị khoá.
  /// Dùng [lockRemainingSeconds] để phân biệt và hiển thị thời gian chờ.
  Future<bool> verifyPin(String pin) async {
    final result = await verifyPinDetailed(pin);
    return result == PinVerifyResult.matched;
  }

  Future<PinVerifyResult> verifyPinDetailed(String pin) async {
    final remaining = await lockRemainingSeconds();
    if (remaining > 0) return PinVerifyResult.locked;

    final storedHash = await _read(_hashKey);
    final storedSalt = await _read(_saltKey);
    if (storedHash == null || storedSalt == null) return PinVerifyResult.notEnrolled;

    final iterations = int.tryParse(await _read(_iterationsKey) ?? '') ?? defaultIterations;
    Uint8List salt;
    try {
      salt = base64Decode(storedSalt);
    } catch (_) {
      return PinVerifyResult.notEnrolled;
    }
    if (salt.length < 8) return PinVerifyResult.notEnrolled; // salt bản cũ (timestamp chuỗi)

    final computed = _derive(pin, salt, _clamp(iterations));
    // So sánh thời gian không đổi: tránh kênh kề "mất bao lâu để phát hiện sai".
    final ok = _constantTimeEquals(_hexToBytes(computed), _hexToBytes(storedHash));
    if (ok) {
      await Future.wait([_delete(_failuresKey), _delete(_lockUntilKey)]);
      return PinVerifyResult.matched;
    }
    await _recordFailure();
    return PinVerifyResult.mismatched;
  }

  /// Số còn lại của cửa sổ chờ (0 = được nhập ngay).
  Future<int> lockRemainingSeconds() async {
    final until = int.tryParse(await _read(_lockUntilKey) ?? '');
    if (until == null) return 0;
    final now = DateTime.now().millisecondsSinceEpoch;
    return until <= now ? 0 : ((until - now) / 1000).ceil();
  }

  /// Tắt và xóa mã PIN (kể cả trạng thái chống dò).
  Future<void> disablePin() async {
    await Future.wait([
      _delete(_hashKey),
      _delete(_saltKey),
      _delete(_iterationsKey),
      _delete(_failuresKey),
      _delete(_lockUntilKey),
      _write(_enabledKey, 'false'),
    ]);
  }

  Future<void> _recordFailure() async {
    final failures = (int.tryParse(await _read(_failuresKey) ?? '') ?? 0) + 1;
    await _write(_failuresKey, '$failures');
    final over = failures - freeAttempts;
    if (over <= 0) return;
    final seconds = _backoffSeconds[over <= _backoffSeconds.length ? over - 1 : _backoffSeconds.length - 1];
    await _write(_lockUntilKey, '${DateTime.now().millisecondsSinceEpoch + seconds * 1000}');
  }

  static int _clamp(int value) =>
      value < _minIterations ? _minIterations : (value > _maxIterations ? _maxIterations : value);

  /// PBKDF2-HMAC-SHA256, dkLen = 32 byte -> hex.
  String _derive(String pin, Uint8List salt, int iterations) {
    final hmac = Hmac(sha256, utf8.encode(pin));
    final out = Uint8List(32);
    // dkLen (32) == 1 block HMAC, nên i=1 và không cần XOR các block.
    Uint8List u = Uint8List.fromList(hmac.convert([...salt, 0, 0, 0, 1]).bytes);
    out.setRange(0, 32, u);
    for (var round = 1; round < iterations; round++) {
      u = Uint8List.fromList(hmac.convert(u).bytes);
      for (var b = 0; b < 32; b++) {
        out[b] ^= u[b];
      }
    }
    return _bytesToHex(out);
  }

  Uint8List _randomBytes(int length) {
    final bytes = Uint8List(length);
    for (var i = 0; i < length; i++) {
      bytes[i] = _random.nextInt(256);
    }
    return bytes;
  }

  static String _bytesToHex(List<int> bytes) =>
      bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();

  static List<int> _hexToBytes(String hex) {
    final out = Uint8List(hex.length ~/ 2);
    for (var i = 0; i < out.length; i++) {
      out[i] = int.tryParse(hex.substring(i * 2, i * 2 + 2), radix: 16) ?? 0;
    }
    return out;
  }

  static bool _constantTimeEquals(List<int> a, List<int> b) {
    if (a.length != b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff == 0;
  }

  Future<String?> _read(String key) async {
    try {
      return await _storage.read(key: key);
    } catch (_) {
      return null;
    }
  }

  // Ghi lỗi PHẢI ném lên: setPin() lưu hỏng một nửa sẽ khiến chủ máy bị khoá khỏi PIN
  // của chính mình mà không biết lý do. Chỉ các bước dọn dẹp (_delete) mới được im lặng.
  Future<void> _write(String key, String value) => _storage.write(key: key, value: value);

  Future<void> _delete(String key) async {
    try {
      await _storage.delete(key: key);
    } catch (_) {}
  }
}

enum PinVerifyResult {
  matched,
  mismatched,
  /// Đã bật PIN nhưng dữ liệu lưu trữ thiếu/hỏng (hoặc chưa cài PIN).
  notEnrolled,
  /// Đang trong cửa sổ chờ vì nhập sai nhiều lần.
  locked;

  bool get isUnlocked => this == PinVerifyResult.matched;
}
