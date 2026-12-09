import 'dart:convert';
import 'package:crypto/crypto.dart';
import '../../core/utils/uuid_v4.dart';

/// Dịch vụ ký số yêu cầu API (HMAC-SHA256 Request Signing) — chống replay và giả mạo
/// request ở các endpoint auth của nhánh mobile (nơi chưa có access token để dựa vào).
///
/// CHUỖI KÝ: `METHOD|requestURI|timestamp|nonce|body`, trong đó `requestURI` là đường dẫn
/// ĐẦY ĐỦ mà server nhìn thấy (vd. `/api/mobile/admin/auth/login`), khớp giá trị
/// `HttpServletRequest.getRequestURI()`. Đừng truyền path ngắn — server sẽ không khớp.
///
/// Phía server: `be-web-qbank` → `security/MobileRequestSignatureFilter` (kiểm signature,
/// cửa sổ thời gian, và nonce dùng một lần qua Redis).
///
/// GIỚI HẠN THÀNH THẬT (nói đúng trong đồ án): khoá HMAC nằm trong ứng dụng nên người dịch
/// ngược được app vẫn tự ký được request mới. Đây là biện pháp TĂNG CHI PHÍ cho attacker —
/// chặn replay/abuse tự động — chứ KHÔNG phải xác thực thiết bị. Muốn chứng minh thiết bị
/// thật cần Play Integrity / Apple App Attest và server verification.
///
/// KHOÁ KHÔNG nằm trong source Dart và KHÔNG nằm trong file `.env`: `.env` được khai báo là
/// asset trong pubspec.yaml nên bị đóng gói vào APK/IPA (xem FL-06). Truyền lúc build:
/// ```sh
/// flutter build apk --dart-define=MOBILE_SIGNING_SECRET=<khóa >= 32 ký tự>
/// ```
class ApiSignatureService {
  ApiSignatureService._();

  /// Độ dài tối thiểu của khoá. Ngắn hơn thì coi như chưa cấu hình (không ký).
  static const int minSecretLength = 32;

  /// Khóa bí mật chia sẻ — không gán giá trị cứng trong source.
  static String? _clientSecretKey;

  /// Đã sẵn sàng ký chưa. [ApiSignatureInterceptor] dựa vào đây để quyết định
  /// thêm header hay gửi thô (server đang mặc định TẮT kiểm signature).
  static bool get isEnabled => _clientSecretKey != null;

  /// Thiết lập khoá từ nguồn an toàn (build define, native keystore, hoặc server).
  /// Khoá trống/quá ngắn => ném [ArgumentError] để không im lặng chạy ở chế độ
  /// "tưởng là có ký".
  static void configureClientSecretKey(String key) {
    final trimmed = key.trim();
    if (trimmed.length < minSecretLength) {
      throw ArgumentError(
        'Client secret key phải dài ít nhất $minSecretLength ký tự (nhận ${trimmed.length}). '
        'Sinh khoá: openssl rand -hex 32',
      );
    }
    _clientSecretKey = trimmed;
  }

  /// Đọc khoá từ `--dart-define=MOBILE_SIGNING_SECRET=...`.
  /// Không có hoặc quá ngắn => app chạy ở chế độ KHÔNG ký. Gọi một lần trong main(),
  /// trước khi tạo bất kỳ Dio client nào.
  static void bootstrapFromBuildConfiguration() {
    const fromDefine = String.fromEnvironment('MOBILE_SIGNING_SECRET');
    if (fromDefine.trim().length < minSecretLength) return;
    configureClientSecretKey(fromDefine);
  }

  /// Quên khoá (khi đăng xuất) — giảm thời gian secret nằm trong bộ nhớ tiến trình.
  static void clear() => _clientSecretKey = null;

  /// Tạo headers chứa chữ ký bảo mật cho request API:
  /// X-Timestamp (millis), X-Nonce (UUID v4, dùng một lần), X-Signature (HMAC-SHA256 hex).
  static Map<String, String> generateSignatureHeaders({
    required String method,
    required String path,
    String bodyPayload = '',
  }) {
    final key = _clientSecretKey;
    if (key == null) {
      throw StateError(
        'Client secret key chưa được cấu hình. Build với '
        '--dart-define=MOBILE_SIGNING_SECRET=... hoặc gọi configureClientSecretKey().',
      );
    }

    final timestamp = DateTime.now().millisecondsSinceEpoch.toString();
    final nonce = generateUuidV4();

    // Chuỗi dữ liệu cần ký: Method + Path + Timestamp + Nonce + Payload
    final rawData = '$method|$path|$timestamp|$nonce|$bodyPayload';

    final keyBytes = utf8.encode(key);
    final dataBytes = utf8.encode(rawData);

    final hmac = Hmac(sha256, keyBytes);
    final signature = hmac.convert(dataBytes).toString();

    return {
      'X-Timestamp': timestamp,
      'X-Nonce': nonce,
      'X-Signature': signature,
    };
  }
}
