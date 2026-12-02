import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app_mobile/core/widgets/qbank_skeleton.dart';

void main() {
  group('QBankSkeleton Widget Tests', () {
    testWidgets('QBankSkeletonBox renders correctly with specified dimensions', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: QBankSkeletonBox(width: 100, height: 50, borderRadius: 12),
          ),
        ),
      );

      final boxFinder = find.byType(QBankSkeletonBox);
      expect(boxFinder, findsOneWidget);

      final containerFinder = find.descendant(
        of: boxFinder,
        matching: find.byType(Container),
      );
      expect(containerFinder, findsOneWidget);

      final Container container = tester.widget(containerFinder);
      final BoxDecoration decoration = container.decoration as BoxDecoration;
      expect(decoration.borderRadius, BorderRadius.circular(12));
      expect(container.constraints?.maxWidth, 100);
      expect(container.constraints?.maxHeight, 50);
    });

    testWidgets('QBankChatListSkeletonItem renders correctly', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: QBankChatListSkeletonItem(),
          ),
        ),
      );

      expect(find.byType(QBankChatListSkeletonItem), findsOneWidget);
      expect(find.byType(QBankSkeletonBox), findsNWidgets(3)); // 1 avatar + 2 text lines
    });

    testWidgets('QBankAuthenticatorSkeletonItem renders correctly', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: QBankAuthenticatorSkeletonItem(),
          ),
        ),
      );

      expect(find.byType(QBankAuthenticatorSkeletonItem), findsOneWidget);
      expect(find.byType(QBankSkeletonBox), findsNWidgets(4)); // 1 avatar + 3 text/code lines
    });
  });
}
