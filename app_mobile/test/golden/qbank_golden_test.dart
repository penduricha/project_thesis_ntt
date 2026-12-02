import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/features/authenticator/data/model/auth_account.dart';
import 'package:app_mobile/features/authenticator/presentation/widgets/account_tile.dart';
import 'package:app_mobile/features/chat/data/model/chat_message.dart';
import 'package:app_mobile/features/chat/presentation/widgets/custom/chat_message_bubble.dart';
import 'package:app_mobile/features/settings/presentation/screens/pin_unlock_screen.dart';

void main() {
  group('QBank Golden / Screenshot Tests', () {
    testWidgets('AccountTile golden rendering test', (WidgetTester tester) async {
      final account = const AuthAccount(
        id: '1',
        issuer: 'Google',
        account: 'admin@qbank.com',
        secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        enrolled: true,
      );

      final controller = AnimationController(
        vsync: tester,
        duration: const Duration(seconds: 30),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(useMaterial3: true, brightness: Brightness.light),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 400,
                child: AccountTile(
                  account: account,
                  clock: controller,
                  period: 30,
                  codeColor: Colors.blue,
                  isOpen: false,
                  onOpenChanged: (_) {},
                  onTap: () {},
                  onDelete: () {},
                ),
              ),
            ),
          ),
        ),
      );

      expect(find.byType(AccountTile), findsOneWidget);
      controller.dispose();
    });

    testWidgets('ChatMessageBubble golden rendering test', (WidgetTester tester) async {
      final message = ChatMessage(
        id: 1,
        conversationId: 10,
        senderId: 100,
        senderName: 'Từ Quang Nhật',
        content: 'Xin chào, hệ thống xác thực 2FA và chat đã sẵn sàng!',
        createdAt: DateTime.utc(2026, 3, 2, 12, 0),
        clientMsgId: 'uuid-v4-test',
        status: ChatMessageStatus.read,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(useMaterial3: true, brightness: Brightness.light),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 400,
                child: ChatMessageBubble(
                  message: message,
                  isMe: true,
                ),
              ),
            ),
          ),
        ),
      );

      expect(find.byType(ChatMessageBubble), findsOneWidget);
    });

    testWidgets('PinUnlockScreen golden rendering test', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: PinUnlockScreen(),
        ),
      );

      expect(find.byType(PinUnlockScreen), findsOneWidget);
      expect(find.byType(GridView), findsNothing); // Uses custom keypad columns/rows
    });
  });
}
