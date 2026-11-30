import 'package:flutter/material.dart';

import '../../../../../core/localization/app_strings.dart';
import '../../../../../core/storage/auth_storage.dart';
import '../../../application/chat_controller.dart';

/// Dải trạng thái ở đầu màn chat:
///  - Mất kết nối quá 3 giây: "Đang kết nối lại..." (đứt ngắn hơn thì không hiện, tránh nhấp nháy).
///  - Access token bị từ chối dù đã thử làm mới: "Phiên đăng nhập đã hết hạn" kèm nút đăng nhập lại.
/// Tự lắng nghe [ChatController], không cần tham số trạng thái.
class ChatStatusBanner extends StatelessWidget {
  const ChatStatusBanner({super.key});

  Future<void> _relogin(BuildContext context, String? displayedIdentity) async {
    final navigator = Navigator.of(context, rootNavigator: true);
    final chat = ChatController.instance;
    final identity = chat.sessionIdentity;
    if (!chat.authLost || identity != displayedIdentity || identity != AuthStorage.cachedSession?.identity) return;
    final generation = AuthStorage.beginLogout();
    try {
      if (!await AuthStorage().clearForLogout(generation, identity)) return;
      await chat.stopForSession(identity);
    } catch (_) {
      // Fail closed: do not navigate on uncertain storage cleanup.
      return;
    }
    if (!context.mounted || !AuthStorage.isTransitionCurrent(generation) ||
        AuthStorage.cachedSession != null) return;
    navigator.pushNamedAndRemoveUntil('/login', (route) => false);
  }

  @override
  Widget build(BuildContext context) {
    final chat = ChatController.instance;
    return ListenableBuilder(
      listenable: chat,
      builder: (context, _) {
        if (chat.authLost) {
          final displayedIdentity = chat.sessionIdentity;
          return Material(
            color: Theme.of(context).colorScheme.errorContainer,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                children: [
                  Icon(Icons.lock_outline, size: 18, color: Theme.of(context).colorScheme.onErrorContainer),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      AppStrings.of(context).text('expiredSession'),
                      style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onErrorContainer),
                    ),
                  ),
                  TextButton(
                    onPressed: () => _relogin(context, displayedIdentity),
                    child: Text(AppStrings.of(context).text('relogin')),
                  ),
                ],
              ),
            ),
          );
        }
        if (chat.showReconnecting) {
          return Material(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                children: [
                  const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                  const SizedBox(width: 10),
                  Text(
                    AppStrings.of(context).text('reconnecting'),
                    style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          );
        }
        return const SizedBox.shrink();
      },
    );
  }
}
