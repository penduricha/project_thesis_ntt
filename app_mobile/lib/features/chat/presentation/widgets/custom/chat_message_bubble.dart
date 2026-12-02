import 'package:flutter/material.dart';

import '../../../../../core/constants/app_colors.dart';
import '../../../../../core/localization/app_strings.dart';
import '../../../../../core/utils/chat_time.dart';
import '../../../data/model/chat_message.dart';
import 'chat_avatar.dart';

/// Bong bóng tin nhắn phong cách WhatsApp / Telegram / Zalo:
/// Hỗ trợ checkmark (✓ / ✓✓), avatar nhóm, bo góc đuôi tin nhắn và hiệu ứng phản hồi.
class ChatMessageBubble extends StatelessWidget {
  const ChatMessageBubble({
    super.key,
    required this.message,
    required this.isMe,
    this.senderLabel,
    this.showAvatar = false,
    this.isFirstInChain = true,
    this.isLastInChain = true,
    this.dimmed = false,
    this.onLongPress,
    this.onTapFailed,
  });

  final ChatMessage message;
  final bool isMe;

  /// Tên người gửi hiện phía trên bong bóng (trong nhóm).
  final String? senderLabel;

  /// Hiển thị avatar tròn bên trái bong bóng tin nhắn (trong chat nhóm).
  final bool showAvatar;

  /// Vị trí trong chuỗi tin nhắn cùng người gửi
  final bool isFirstInChain;
  final bool isLastInChain;

  /// Làm mờ khi đang xóa
  final bool dimmed;

  final VoidCallback? onLongPress;
  final VoidCallback? onTapFailed;

  Widget _buildStatusIcon(Color metaColor) {
    switch (message.status) {
      case ChatMessageStatus.sending:
        return Icon(Icons.schedule, size: 11, color: metaColor);
      case ChatMessageStatus.sent:
        return Icon(Icons.check, size: 12, color: metaColor);
      case ChatMessageStatus.delivered:
        return Icon(Icons.done_all, size: 13, color: metaColor);
      case ChatMessageStatus.read:
        return const Icon(Icons.done_all, size: 13, color: AppColors.chatReadCheck);
      case ChatMessageStatus.failed:
        return const SizedBox.shrink();
    }
  }

  @override
  Widget build(BuildContext context) {
    final failed = message.status == ChatMessageStatus.failed;
    final sending = message.status == ChatMessageStatus.sending;

    final Color bubbleColor = isMe
        ? (Theme.of(context).brightness == Brightness.dark ? const Color(0xff175f9f) : AppColors.primaryBlue)
        : Theme.of(context).colorScheme.surface;
    final Color textColor = isMe ? Colors.white : Theme.of(context).colorScheme.onSurface;
    final Color metaColor = isMe ? Colors.white70 : Theme.of(context).colorScheme.onSurfaceVariant;

    // Bo góc theo chuẩn Telegram: chuỗi tin nhắn bo 16px, đuôi chỉ ở tin nhắn cuối chuỗi
    final double topLeft = isMe ? 16 : (isFirstInChain ? 16 : 4);
    final double topRight = isMe ? (isFirstInChain ? 16 : 4) : 16;
    final double bottomLeft = isMe ? 16 : (isLastInChain ? 4 : 16);
    final double bottomRight = isMe ? (isLastInChain ? 4 : 16) : 16;

    final bubble = Container(
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.75),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: bubbleColor,
        border: isMe ? null : Border.all(color: Theme.of(context).dividerColor),
        borderRadius: BorderRadius.only(
          topLeft: Radius.circular(topLeft),
          topRight: Radius.circular(topRight),
          bottomLeft: Radius.circular(bottomLeft),
          bottomRight: Radius.circular(bottomRight),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 3,
            offset: const Offset(0, 1),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (senderLabel != null) ...[
            Text(
              senderLabel!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: isMe ? Colors.white : Theme.of(context).colorScheme.primary,
              ),
            ),
            const SizedBox(height: 2),
          ],
          Text(
            message.content,
            style: TextStyle(fontSize: 15, color: textColor, height: 1.3),
          ),
          const SizedBox(height: 2),
          Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Text(
                ChatTime.hhmm(message.createdAt),
                style: TextStyle(fontSize: 10, color: metaColor),
              ),
              if (isMe) ...[
                const SizedBox(width: 4),
                _buildStatusIcon(metaColor),
              ],
            ],
          ),
        ],
      ),
    );

    return Align(
      alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
      child: Padding(
        padding: EdgeInsets.only(
          bottom: isLastInChain ? 8 : 2,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            if (!isMe && showAvatar) ...[
              Padding(
                padding: const EdgeInsets.only(right: 6, bottom: 2),
                child: ChatAvatar(
                  name: senderLabel ?? 'A',
                  radius: 14,
                ),
              ),
            ] else if (!isMe && !showAvatar) ...[
              const SizedBox(width: 34),
            ],
            Column(
              crossAxisAlignment: isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Opacity(
                  opacity: dimmed || sending ? 0.6 : 1.0,
                  child: GestureDetector(
                    onLongPress: onLongPress,
                    onTap: failed ? onTapFailed : null,
                    child: bubble,
                  ),
                ),
                if (failed)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: GestureDetector(
                      onTap: onTapFailed,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.error_outline, size: 14, color: AppColors.primaryRed),
                          const SizedBox(width: 4),
                          Text(
                            message.retryable
                                ? AppStrings.of(context).text('sendFailedRetry')
                                : AppStrings.of(context).text('sendFailed'),
                            style: const TextStyle(fontSize: 11, color: AppColors.primaryRed),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
