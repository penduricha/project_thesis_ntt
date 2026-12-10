import 'package:dio/dio.dart';

import 'network_configuration.dart';
import 'server_connection.dart';
import 'signature_interceptor.dart';

/// Tạo các HTTP client (Dio) gọi RESTful API của Spring Boot.
///
/// FL-06 (đã sửa): nhánh Basic Auth (`SPRING_AUTH_USERNAME` / `SPRING_AUTH_PASSWORD` đọc từ
/// `.env`) bị loại bỏ hoàn toàn. `.env` được khai báo là asset trong pubspec.yaml nên nằm
/// trong APK/IPA — credential đặt ở đó coi như đã công khai với ai giải nén package.
/// Không có chỗ nào trong app gọi `getApiClientWithBasicAuth`; nếu sau này thật sự cần
/// Basic Auth (vd. bảo vệ thêm một lớp ở NGINX) thì cấp credential lúc chạy, không commit
/// và không bundle.
///
/// FL-05 (đã sửa): client giờ KÝ THẬT mỗi request mutating qua [ApiSignatureInterceptor],
/// khớp với `MobileRequestSignatureFilter` phía backend.
class SpringConfigHeader {
  Dio _createClient({Map<String, String>? extraHeaders}) {
    final client = Dio(
      BaseOptions(
        baseUrl: NetworkConfiguration.requestSpringBoot(),
        connectTimeout: NetworkConfiguration.connectTimeout,
        sendTimeout: NetworkConfiguration.sendTimeout,
        receiveTimeout: NetworkConfiguration.receiveTimeout,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...?extraHeaders,
        },
        validateStatus: (status) => status != null && status < 500,
      ),
    );
    client.interceptors.add(ServerConnection.interceptor());
    // Đặt CUỐI: mọi chỉnh sửa header/body phải hoàn tất trước khi tính chữ ký.
    client.interceptors.add(ApiSignatureInterceptor());
    return client;
  }

  Dio getApiClientNoHeaders() => _createClient();

  Dio getApiClientWithHeadersToken(String token) =>
      _createClient(extraHeaders: {'Authorization': 'Bearer $token'});
}
