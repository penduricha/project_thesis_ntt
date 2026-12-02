import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/features/authenticator/presentation/screens/totp_generator.dart';

void main() {
  group('TotpGenerator Tests (RFC 6238 Vectors)', () {
    test('RFC 6238 HMAC-SHA1 vector test', () {
      const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

      // At Unix time = 59 seconds, T = 1. With 8 digits: 94287082. With 6 digits: 287082.
      final time59 = DateTime.fromMillisecondsSinceEpoch(59 * 1000, isUtc: true);

      final code8 = TotpGenerator.generate(
        secret,
        period: 30,
        digits: 8,
        algorithm: TotpAlgorithm.sha1,
        at: time59,
      );

      expect(code8, equals('94287082'));

      final code6 = TotpGenerator.generate(
        secret,
        period: 30,
        digits: 6,
        algorithm: TotpAlgorithm.sha1,
        at: time59,
      );

      expect(code6, equals('287082'));
    });

    test('Normalize secret handles spaces and dashes', () {
      const raw = 'gez d-g n b v g y 3 t q o j q';
      final normalized = TotpGenerator.normalizeSecret(raw);
      expect(normalized, equals('GEZDGNBVGY3TQOJQ'));
    });
  });
}
