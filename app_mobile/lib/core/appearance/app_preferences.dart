import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../localization/app_strings.dart';

/// App preferences including theme, locale, screen security, and biometric lock.
class AppPreferences extends ChangeNotifier {
  AppPreferences({FlutterSecureStorage? storage}) : _storage = storage ?? const FlutterSecureStorage();
  static final instance = AppPreferences();
  final FlutterSecureStorage _storage;

  ThemeMode themeMode = ThemeMode.system;
  Locale locale = const Locale('vi');
  bool screenSecurityEnabled = false;
  bool biometricLockEnabled = false;

  /// Ra nền ngắn hơn mức này thì lần quay lại KHÔNG phải nhập lại PIN/sinh trắc học.
  /// Mặc định 30s: tránh phải mở khoá mỗi lần kéo thanh thông báo hay xem ảnh.
  /// Đặt 0 = khoá ngay lập tức. Giới hạn 0..600s để không vô hiệu hoá app lock.
  Duration lockGrace = const Duration(seconds: 30);

  Future<void> _pendingWrites = Future.value();

  Future<void> load() async {
    try {
      final theme = await _storage.read(key: 'ui_theme');
      final language = await _storage.read(key: 'ui_language');
      final sec = await _storage.read(key: 'ui_screen_security');
      final bio = await _storage.read(key: 'ui_biometric_lock');
      final grace = int.tryParse(await _storage.read(key: 'ui_lock_grace_seconds') ?? '');

      themeMode = ThemeMode.values.where((value) => value.name == theme).firstOrNull ?? ThemeMode.system;
      locale = AppStrings.locales.where((value) => value.languageCode == language).firstOrNull ?? const Locale('vi');
      screenSecurityEnabled = sec == 'true';
      biometricLockEnabled = bio == 'true';
      if (grace != null && grace >= 0 && grace <= 600) lockGrace = Duration(seconds: grace);
    } catch (_) {
      // Preferences remain usable for this session when platform storage is unavailable.
    }
    notifyListeners();
  }

  Future<void> _persist(String key, String value) {
    _pendingWrites = _pendingWrites.then((_) async {
      try { await _storage.write(key: key, value: value); } catch (_) {}
    });
    return _pendingWrites;
  }

  Future<void> setTheme(ThemeMode value) async {
    themeMode = value;
    notifyListeners();
    await _persist('ui_theme', value.name);
  }

  Future<void> setLocale(Locale value) async {
    if (!AppStrings.locales.contains(value)) return;
    locale = value;
    notifyListeners();
    await _persist('ui_language', value.languageCode);
  }

  Future<void> setScreenSecurity(bool value) async {
    screenSecurityEnabled = value;
    notifyListeners();
    await _persist('ui_screen_security', value.toString());
  }

  Future<void> setLockGrace(Duration value) async {
    final seconds = value.inSeconds.clamp(0, 600);
    lockGrace = Duration(seconds: seconds);
    notifyListeners();
    await _persist('ui_lock_grace_seconds', '$seconds');
  }

  Future<void> setBiometricLock(bool value) async {
    biometricLockEnabled = value;
    notifyListeners();
    await _persist('ui_biometric_lock', value.toString());
  }
}
