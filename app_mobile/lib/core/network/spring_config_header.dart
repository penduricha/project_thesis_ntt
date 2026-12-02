import 'dart:convert';

import 'package:dio/dio.dart';

import 'network_configuration.dart';
import 'server_connection.dart';

/// Tạo các HTTP client (Dio) gọi RESTful API của Spring Boot.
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
    return client;
  }

  Dio getApiClientNoHeaders() => _createClient();

  Dio getApiClientWithBasicAuth() {
    return _createClient(
      extraHeaders: {
        if (NetworkConfiguration.hasSpringBasicAuth)
          'Authorization': _basicAuthHeader(),
      },
    );
  }

  Dio getApiClientWithHeadersToken(String token, {bool withBasicAuth = false}) {
    return _createClient(
      extraHeaders: {
        'Authorization': 'Bearer $token',
        if (withBasicAuth && NetworkConfiguration.hasSpringBasicAuth)
          'X-Client-Auth': _basicAuthHeader(),
      },
    );
  }

  String _basicAuthHeader() {
    final credentials = base64Encode(
      utf8.encode(
        '${NetworkConfiguration.springAuthUsername}:'
            '${NetworkConfiguration.springAuthPassword}',
      ),
    );
    return 'Basic $credentials';
  }
}
