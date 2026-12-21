import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

/// Local fingerprint binds a persisted random request ID to exactly one refresh token.
String refreshTokenFingerprint(String refreshToken) => sha256
    .convert(utf8.encode('qbank-mobile-refresh-token-v1:$refreshToken'))
    .toString();

/// A cryptographically random, stable-across-retries idempotency key is stored
/// in secure storage before the refresh request is dispatched.
String newRefreshIdempotencyKey() {
  final random = Random.secure();
  return List.generate(
    32,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
}

bool isValidRefreshIdempotencyKey(String? value) =>
    value != null && RegExp(r'^[0-9a-f]{64}$').hasMatch(value);
