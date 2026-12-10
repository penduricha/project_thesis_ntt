import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:app_mobile/core/security/pin_service.dart';

/// iterations thấp để test nhanh (mặc định 100000 vòng PBKDF2 chỉ dùng cho bản build thật).
PinService _service() => PinService(iterations: 2000);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('PinService Unit Tests', () {
    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
    });

    test('Initial state has no PIN enabled', () async {
      expect(await _service().isPinEnabled(), isFalse);
    });

    test('Setting valid 6-digit PIN enables PIN lock', () async {
      final pinService = _service();
      await pinService.setPin('123456');

      expect(await pinService.isPinEnabled(), isTrue);
      expect(await pinService.verifyPin('123456'), isTrue);
      expect(await pinService.verifyPin('654321'), isFalse);
    });

    test('Disabling PIN clears pin state', () async {
      final pinService = _service();
      await pinService.setPin('888888');
      expect(await pinService.isPinEnabled(), isTrue);

      await pinService.disablePin();
      expect(await pinService.isPinEnabled(), isFalse);
      expect(await pinService.verifyPin('888888'), isFalse);
    });

    test('Setting invalid PIN length throws ArgumentError', () async {
      final pinService = _service();
      expect(() => pinService.setPin('12345'), throwsArgumentError);
      expect(() => pinService.setPin('1234567'), throwsArgumentError);
      expect(() => pinService.setPin('abcdef'), throwsArgumentError);
    });

    test('Raw PIN and timestamp-salt are never stored', () async {
      final storage = const FlutterSecureStorage();
      await _service().setPin('482913');

      final stored = (await storage.read(key: 'security_pin_hash'))!;
      expect(stored.contains('482913'), isFalse);
      expect(stored.length, 64, reason: 'PBKDF2-SHA256 xuất 32 byte = 64 ký tự hex');
      final salt = (await storage.read(key: 'security_pin_salt'))!;
      // Salt bản cũ là chuỗi millisecondsSinceEpoch (13 ký tự số); bản mới là base64 16 byte.
      expect(int.tryParse(salt), isNull, reason: 'salt phải ngẫu nhiên, không phải timestamp');
      expect(await storage.read(key: 'security_pin_iterations'), '2000');
    });

    test('Same PIN twice yields different hash (random salt)', () async {
      final storage = const FlutterSecureStorage();
      final first = PinService(iterations: 2000);
      await first.setPin('111222');
      final hashOne = await storage.read(key: 'security_pin_hash');

      await first.setPin('111222');
      final hashTwo = await storage.read(key: 'security_pin_hash');
      expect(hashOne, isNot(hashTwo));
    });

    test('Backoff locks further attempts after 3 failures', () async {
      final pinService = _service();
      await pinService.setPin('123456');

      for (var i = 0; i < PinService.freeAttempts; i++) {
        expect(await pinService.verifyPinDetailed('000000'), PinVerifyResult.mismatched);
        expect(await pinService.lockRemainingSeconds(), 0,
            reason: '3 lần đầu chưa tính thời gian chờ');
      }

      expect(await pinService.verifyPinDetailed('000000'), PinVerifyResult.locked);
      expect(await pinService.lockRemainingSeconds(), greaterThan(0));
      // Đúng PIN vẫn bị chặn khi đang trong cửa sổ chờ -> không thể "đợi cho qua".
      expect(await pinService.verifyPinDetailed('123456'), PinVerifyResult.locked);
    });

    test('Successful unlock clears the failure counter', () async {
      final pinService = _service();
      await pinService.setPin('654321');
      await pinService.verifyPin('000000');
      await pinService.verifyPin('000000');
      expect(await pinService.verifyPin('654321'), isTrue);
      // Sau khi mở khoá thành công, bộ đếm về 0: còn 1 lần sai nữa mới tới cửa sổ chờ.
      expect(await pinService.verifyPinDetailed('000000'), PinVerifyResult.mismatched);
      expect(await pinService.lockRemainingSeconds(), 0);
    });

    test('Legacy storage without random salt is rejected, not unlocked', () async {
      FlutterSecureStorage.setMockInitialValues({
        'security_pin_enabled': 'true',
        'security_pin_hash': 'a' * 64,
        'security_pin_salt': '1700000000000', // bản cũ: salt = timestamp
      });
      final result = await _service().verifyPinDetailed('123456');
      expect(result, isNot(PinVerifyResult.matched));
    });
  });
}
