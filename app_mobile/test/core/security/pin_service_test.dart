import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:app_mobile/core/security/pin_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('PinService Unit Tests', () {
    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
    });

    test('Initial state has no PIN enabled', () async {
      final pinService = PinService();
      final enabled = await pinService.isPinEnabled();
      expect(enabled, isFalse);
    });

    test('Setting valid 6-digit PIN enables PIN lock', () async {
      final pinService = PinService();
      await pinService.setPin('123456');

      final enabled = await pinService.isPinEnabled();
      expect(enabled, isTrue);

      final isValid = await pinService.verifyPin('123456');
      expect(isValid, isTrue);

      final isInvalid = await pinService.verifyPin('654321');
      expect(isInvalid, isFalse);
    });

    test('Disabling PIN clears pin state', () async {
      final pinService = PinService();
      await pinService.setPin('888888');
      expect(await pinService.isPinEnabled(), isTrue);

      await pinService.disablePin();
      expect(await pinService.isPinEnabled(), isFalse);
      expect(await pinService.verifyPin('888888'), isFalse);
    });

    test('Setting invalid PIN length throws ArgumentError', () async {
      final pinService = PinService();
      expect(() => pinService.setPin('12345'), throwsArgumentError);
      expect(() => pinService.setPin('1234567'), throwsArgumentError);
    });
  });
}
