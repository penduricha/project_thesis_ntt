import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/core/storage/auth_storage.dart';
import 'package:my_flutter_app/features/authenticator/data/service/enrollment_service.dart' show EnrollmentAuth, AdminProfile;
import 'package:my_flutter_app/features/chat/application/chat_controller.dart';
import 'package:my_flutter_app/features/chat/data/api/chat_api_exception.dart';
import 'package:my_flutter_app/features/chat/data/api/chat_api_service.dart';
import 'package:my_flutter_app/features/chat/data/model/chat_conversation.dart';
import 'package:my_flutter_app/features/chat/data/model/chat_event.dart';
import 'package:my_flutter_app/features/chat/data/socket/chat_socket_service.dart';
import 'package:my_flutter_app/features/main_shell/data/model/logout_result.dart';
import 'package:my_flutter_app/features/main_shell/data/service/logout_service.dart';
import 'package:my_flutter_app/features/main_shell/presentation/controller/logout_controller.dart';

String _sessionId(String label) {
  final bytes = label.codeUnits.map((value) => value.toRadixString(16).padLeft(2, '0')).join();
  final suffix = bytes.padLeft(12, '0');
  final last = suffix.substring(suffix.length - 12);
  return '00000000-0000-4000-8000-$last';
}

String jwt(int admin, String sid, String jti, String tokenType) {
  final payload = base64Url.encode(utf8.encode(jsonEncode({
    'sub': '$admin', 'client': 'MOBILE', 'session_id': _sessionId(sid),
    'token_type': tokenType, 'jti': jti, 'exp': 4102444800,
  }))).replaceAll('=', '');
  return 'header.$payload.signature';
}

AuthSession session(int admin, String sid, [String jti = 'first']) => AuthSession(
    adminId: admin,
    accessToken: jwt(admin, sid, 'access-$jti', 'ACCESS'),
    refreshToken: jwt(admin, sid, 'refresh-$jti', 'REFRESH'));

ChatConversation conversation(int id) => ChatConversation(
    id: id, type: ChatConversationType.group, name: 'group $id', ownerId: 1,
    memberCount: 2, lastMessage: null, unreadCount: 0, createdAt: DateTime.utc(2026));

class FakeApi extends ChatApiService {
  FakeApi() : super(dio: Dio());
  final requests = <Completer<List<ChatConversation>>>[];
  final direct = <Completer<ChatConversation>>[];
  @override
  Future<List<ChatConversation>> listConversations() {
    final c = Completer<List<ChatConversation>>(); requests.add(c); return c.future;
  }
  @override
  Future<ChatConversation> openDirect(int peerId) {
    final c = Completer<ChatConversation>(); direct.add(c); return c.future;
  }
}

class FakeSocket extends ChatSocketService {
  FakeSocket(ChatApiService api) : super(api: api);
  final controller = StreamController<ChatEvent>.broadcast();
  int starts = 0;
  int stops = 0;
  @override Stream<ChatEvent> get events => controller.stream;
  @override void start() { starts++; }
  @override Future<void> stop() async { stops++; }
  @override void reconnectNow() {}
}

class DelayedLogout extends LogoutService {
  DelayedLogout() : super(dio: Dio());
  final response = Completer<LogoutResult>();
  final called = Completer<void>();
  @override
  Future<LogoutResult> logout({required String accessToken, required String refreshToken}) {
    called.complete();
    return response.future;
  }
}

class DeferredAuth extends EnrollmentAuth {
  final called = Completer<void>();
  final token = Completer<String?>();
  @override Future<String?> accessToken() { if (!called.isCompleted) called.complete(); return token.future; }
  @override Future<AdminProfile?> profile() async => null;
}

class CountingAdapter implements HttpClientAdapter {
  int calls = 0;
  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream,
      Future<void>? cancelFuture) async {
    calls++;
    return ResponseBody.fromString('[]', 200);
  }
  @override void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late AuthStorage storage;
  late FakeApi api;
  late FakeSocket socket;
  late ChatController chat;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    storage = AuthStorage();
    await storage.clearSession();
    api = FakeApi();
    socket = FakeSocket(api);
    chat = ChatController(api: api, socket: socket);
  });
  tearDown(() async {
    await chat.stop();
    await socket.controller.close();
    await storage.clearSession();
  });

  test('chat API never dispatches with a replacement session token', () async {
    await storage.saveSession(session(1, 'A'));
    final auth = DeferredAuth();
    final adapter = CountingAdapter();
    final dio = Dio(BaseOptions(baseUrl: 'https://example.invalid'))..httpClientAdapter = adapter;
    final request = ChatApiService(auth: auth, dio: dio).listConversations();
    final expectation = expectLater(request, throwsA(isA<ChatApiException>()));
    await auth.called.future;
    final b = session(2, 'B');
    await storage.saveSession(b);
    auth.token.complete(b.accessToken);
    await expectation;
    expect(adapter.calls, 0);
  });

  test('same admin new session drops old list, callbacks and delayed stop', () async {
    await storage.saveSession(session(1, 'A'));
    await chat.start();
    final oldRevoked = socket.onSessionRevoked!;
    final oldIdentity = chat.sessionIdentity;
    expect(api.requests.length, 1);
    final oldDirect = chat.openDirect(2);
    final oldDirectExpectation = expectLater(oldDirect, throwsA(isA<ChatApiException>()));
    await storage.saveSession(session(1, 'B'));
    expect(chat.conversations, isEmpty);
    await chat.start();
    expect(socket.starts, 2);
    expect(api.requests.length, 2);
    api.requests[1].complete([conversation(20)]);
    await Future<void>.delayed(Duration.zero);
    api.requests[0].complete([conversation(10)]);
    api.direct[0].complete(conversation(11));
    await oldDirectExpectation;
    oldRevoked();
    await chat.stopForSession(oldIdentity);
    await Future<void>.delayed(Duration.zero);
    expect(chat.isRunning, isTrue);
    expect(chat.authLost, isFalse);
    expect(chat.conversations.map((c) => c.id), [20]);
  });

  test('late old-session 401 does not affect replacement session', () async {
    await storage.saveSession(session(1, 'A'));
    await chat.start();
    await storage.saveSession(session(2, 'B'));
    await chat.start();
    api.requests[1].complete([conversation(20)]);
    api.requests[0].completeError(const ChatApiException(statusCode: 401, message: 'expired'));
    await Future<void>.delayed(Duration.zero);
    expect(chat.authLost, isFalse);
    expect(chat.myId, 2);
    expect(chat.conversations.map((c) => c.id), [20]);
  });

  test('queued socket event from A is discarded after session B starts', () async {
    await storage.saveSession(session(1, 'A'));
    await chat.start();
    socket.controller.add(const ChatReadyEvent(adminId: 1, pingIntervalSec: 25));
    await Future<void>.delayed(Duration.zero);
    expect(api.requests.length, 2); // ready waits for a second list request
    socket.controller.add(ChatConversationCreatedEvent(conversation(10)));
    await Future<void>.delayed(Duration.zero);
    await storage.saveSession(session(2, 'B'));
    await chat.start();
    api.requests[2].complete([conversation(20)]);
    api.requests[1].complete([conversation(11)]);
    api.requests[0].complete([]);
    await Future<void>.delayed(Duration.zero);
    expect(chat.conversations.map((c) => c.id), [20]);
  });

  test('late logout cannot clear or stop a newly logged in account', () async {
    final a = session(1, 'A');
    await storage.saveSession(a);
    await chat.start();
    final service = DelayedLogout();
    final controller = LogoutController(logoutService: service, authStorage: storage, chat: chat);
    final pending = controller.logout(expectedIdentity: a.identity);
    await service.called.future;
    await storage.saveSession(session(2, 'B'));
    await chat.start();
    service.response.complete(const LogoutSuccess());
    expect(await pending, isA<LogoutSuperseded>());
    expect((await storage.readSession())?.adminId, 2);
    expect(chat.isRunning, isTrue);
    expect(chat.myId, 2);
    controller.dispose();
  });

  test('successful logout clears the matching session and chat', () async {
    final a = session(1, 'A');
    await storage.saveSession(a);
    await chat.start();
    final service = DelayedLogout();
    final controller = LogoutController(logoutService: service, authStorage: storage, chat: chat);
    final pending = controller.logout(expectedIdentity: a.identity);
    await service.called.future;
    service.response.complete(const LogoutSuccess());
    final result = await pending;
    expect(result, isA<LogoutSuccess>());
    expect(AuthStorage.isTransitionCurrent((result as LogoutSuccess).generation!), isTrue);
    expect(await storage.readSession(), isNull);
    expect(chat.isRunning, isFalse);
    controller.dispose();
  });

  test('token rotation retains identity and logout can clear rotated session', () async {
    final a = session(1, 'A');
    final rotated = session(1, 'A', 'second');
    expect(a.identity, rotated.identity);
    await storage.saveSession(a);
    final generation = AuthStorage.beginLogout();
    expect(await storage.saveSessionIfCurrent(a.refreshToken, rotated), isTrue);
    expect(await storage.clearForLogout(generation, a.identity), isTrue);
    expect(await storage.readSession(), isNull);
  });

  test('stale confirmation cannot invalidate a newer login', () async {
    final a = session(1, 'A');
    await storage.saveSession(a);
    await storage.saveSession(session(1, 'B'));
    final before = AuthStorage.transitionGeneration;
    final controller = LogoutController(authStorage: storage, chat: chat);
    expect(await controller.logout(expectedIdentity: a.identity), isA<LogoutSuperseded>());
    expect(AuthStorage.transitionGeneration, before);
    expect((await storage.readSession())?.identity, session(1, 'B').identity);
    controller.dispose();
  });
}
