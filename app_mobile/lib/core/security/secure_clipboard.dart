import 'dart:async';
import 'package:flutter/services.dart';

/// Dịch vụ quản lý Clipboard an toàn (Secure Clipboard).
/// Tự động xóa sạch nội dung nhạy cảm (như mã TOTP) khỏi bộ nhớ tạm sau một khoảng thời gian
/// để chống các mã độc quét clipboard (clipboard scraping malware).
class SecureClipboard {
  SecureClipboard._();

  static Timer? _clearTimer;
  static const Duration _defaultAutoClearDuration = Duration(seconds: 30);

  /// Sao chép [text] vào clipboard và tự động xóa sau [clearAfter] (mặc định 30 giây).
  static Future<void> setData(String text, {Duration clearAfter = _defaultAutoClearDuration}) async {
    _clearTimer?.cancel();

    await Clipboard.setData(ClipboardData(text: text));

    _clearTimer = Timer(clearAfter, () async {
      try {
        final current = await Clipboard.getData(Clipboard.kTextPlain);
        if (current?.text == text) {
          await Clipboard.setData(const ClipboardData(text: ''));
        }
      } catch (_) {}
    });
  }

  /// Hủy bỏ bộ đếm thời gian tự động xóa clipboard (nếu có).
  static void cancelAutoClear() {
    _clearTimer?.cancel();
    _clearTimer = null;
  }
}
