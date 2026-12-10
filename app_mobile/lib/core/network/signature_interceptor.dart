import 'dart:convert';

import 'package:dio/dio.dart';

import '../security/api_signature_service.dart';

/// Tự động ký HMAC-SHA256 cho mọi request mutating của app.
///
/// FL-05 (đã sửa): [ApiSignatureService] tồn tại nhưng không có AI gọi, và server cũng
/// không verify header nào — tức là "bảo mật trình diễn". Nay:
///  - client ký ở đây (đây là chỗ duy thêm header, không phải từng service);
///  - server kiểm ở `MobileRequestSignatureFilter` + chống replay bằng nonce Redis;
///  - cả hai bên đều TẮT theo mặc định, bật đồng bộ qua MOBILE_SIGNATURE_ENABLED (server)
///    và `--dart-define=MOBILE_SIGNING_SECRET=...` (client).
///
/// CHUỖI KÝ PHẢI KHỚP CHÍNH XÁC với server: `METHOD|requestURI|timestamp|nonce|body`.
/// `requestURI` lấy từ [RequestOptions.uri] nên ĐÃ gồm context-path (`/api/mobile/...`),
/// khớp `HttpServletRequest.getRequestURI()` — đừng đổi sang `options.path`.
///
/// Vì Dio sẽ tự encode `Map` thành JSON, ta ép body thành chuỗi ĐÃ KÝ rồi mới gửi:
/// nếu không, thứ tự key hoặc khoảng trắng khác đi một ký tự là chữ ký hỏng.
class ApiSignatureInterceptor extends Interceptor {
  static const Set<String> _mutatingMethods = {'POST', 'PUT', 'PATCH', 'DELETE'};

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (!ApiSignatureService.isEnabled) return handler.next(options);

    final method = options.method.toUpperCase();
    if (!_mutatingMethods.contains(method)) return handler.next(options);

    final body = _bodyAsText(options.data);
    // Gửi đúng chuỗi vừa ký, không để Dio encode lại.
    options.data = body;
    options.headers['Content-Type'] = 'application/json; charset=utf-8';
    options.headers.addAll(
      ApiSignatureService.generateSignatureHeaders(
        method: method,
        path: options.uri.path,
        bodyPayload: body,
      ),
    );
    return handler.next(options);
  }

  static String _bodyAsText(Object? data) {
    if (data == null) return '';
    if (data is String) return data;
    if (data is List || data is Map) return jsonEncode(data);
    return '$data';
  }
}
