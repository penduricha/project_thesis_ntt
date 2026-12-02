import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/storage/auth_storage.dart';
import '../../../../core/localization/app_strings.dart';
import '../../../../core/utils/chat_time.dart';
import '../../application/chat_controller.dart';
import '../../data/model/chat_conversation.dart';
import '../../data/model/chat_message.dart';
import '../widgets/custom/chat_composer.dart';
import '../widgets/custom/chat_message_bubble.dart';
import '../widgets/custom/chat_status_banner.dart';
import '../widgets/modals_options_chat/modal_icons_reaction.dart';
import 'group_info_screen.dart';

/// Màn trò chuyện của một cuộc (1-1 hoặc nhóm).
class ChatDetailScreen extends StatefulWidget {
  const ChatDetailScreen({super.key, required this.conversationId});

  final int conversationId;

  @override
  State<ChatDetailScreen> createState() => _ChatDetailScreenState();
}

class _ChatDetailScreenState extends State<ChatDetailScreen> {
  static const int _maxLength = 2000;
  static const double _bottomThreshold = 80;
  static const Duration _headerGap = Duration(hours: 20);

  final ChatController _chat = ChatController.instance;
  late final String? _boundIdentity;
  bool get _sameSession => _boundIdentity != null &&
      AuthStorage.cachedSession?.identity == _boundIdentity &&
      _chat.sessionIdentity == _boundIdentity && _chat.isRunning;
  final TextEditingController _input = TextEditingController();
  final ScrollController _scroll = ScrollController();
  StreamSubscription<ChatNotice>? _noticeSubscription;

  bool _atBottom = true;
  bool _showJump = false;

  int _lastCount = 0;
  String? _lastTailKey;

  int get _id => widget.conversationId;

  @override
  void initState() {
    super.initState();
    _boundIdentity = AuthStorage.cachedSession?.identity;
    _scroll.addListener(_onScroll);
    _chat.addListener(_onChatChanged);
    _noticeSubscription = _chat.notices.listen(_onNotice);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _sameSession) _chat.openConversation(_id);
    });
  }

  @override
  void dispose() {
    _noticeSubscription?.cancel();
    _chat.removeListener(_onChatChanged);
    if (_sameSession) _chat.closeConversation(_id);
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _input.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_sameSession) return;
    if (!_scroll.hasClients) return;
    final position = _scroll.position;
    final atBottom = position.pixels <= _bottomThreshold;
    if (atBottom != _atBottom) {
      setState(() {
        _atBottom = atBottom;
        if (atBottom) _showJump = false;
      });
      _chat.setViewing(_id, atBottom: atBottom);
    }
    if (position.pixels >= position.maxScrollExtent - 400) {
      _chat.loadOlder(_id);
    }
  }

  void _scrollToBottom() {
    if (!_scroll.hasClients) return;
    _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  void _onChatChanged() {
    if (!_sameSession) return;
    final messages = _chat.messagesOf(_id);
    final count = messages.length;
    final tail = messages.isEmpty ? null : messages.last;
    final tailKey = tail == null ? null : '${tail.id ?? tail.clientMsgId}';
    final tailChanged = tailKey != _lastTailKey;
    final grewAtTail = tailChanged && count > _lastCount && tail != null;
    _lastCount = count;
    _lastTailKey = tailKey;

    if (!grewAtTail || !_scroll.hasClients || _atBottom) return;
    if (tail.senderId == _chat.myId) return;

    final extentBefore = _scroll.position.maxScrollExtent;
    final pixelsBefore = _scroll.position.pixels;
    if (!_showJump) {
      setState(() => _showJump = true);
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_sameSession || !_scroll.hasClients || _atBottom) return;
      final delta = _scroll.position.maxScrollExtent - extentBefore;
      if (delta > 0) _scroll.jumpTo(pixelsBefore + delta);
    });
  }

  void _onNotice(ChatNotice notice) {
    if (!_sameSession) return;
    if (!mounted) return;
    if (notice.conversationId != null && notice.conversationId != _id) return;
    final messenger = ScaffoldMessenger.of(context);
    switch (notice.kind) {
      case ChatNoticeKind.info:
      case ChatNoticeKind.error:
        messenger.showSnackBar(SnackBar(content: Text(notice.message)));
      case ChatNoticeKind.conversationGone:
      case ChatNoticeKind.removedFromGroup:
      case ChatNoticeKind.groupDissolved:
        Navigator.of(context).popUntil((route) => route.isFirst);
        messenger.showSnackBar(SnackBar(content: Text(notice.message)));
    }
  }

  Future<void> _send() async {
    if (!_sameSession) return;
    final text = _input.text;
    if (text.trim().isEmpty) return;
    _input.clear();
    final accepted = await _chat.sendText(_id, text);
    if (accepted && _sameSession) _scrollToBottom();
  }

  void _showMessageMenu(ChatMessage message, bool isMe) {
    if (!_sameSession) return;
    HapticFeedback.mediumImpact();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Option E: Thanh thả Reaction nhanh bằng Animated Emoji
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: ModalIconsReaction(
                  onReactionSelected: (reaction) {
                    Navigator.pop(sheetContext);
                    ScaffoldMessenger.of(context)
                      ..hideCurrentSnackBar()
                      ..showSnackBar(SnackBar(
                        content: Text('Đã thả ${reaction.value}'),
                        duration: const Duration(seconds: 1),
                      ));
                  },
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.copy_outlined),
                title: Text(AppStrings.of(context).text('copyAction')),
                onTap: () {
                  Navigator.pop(sheetContext);
                  if (!_sameSession) return;
                  Clipboard.setData(ClipboardData(text: message.content));
                  ScaffoldMessenger.of(context)
                    ..hideCurrentSnackBar()
                    ..showSnackBar(SnackBar(content: Text(AppStrings.of(context).text('copiedMessage'))));
                },
              ),
              if (isMe && message.id != null)
                ListTile(
                  leading: const Icon(Icons.delete_outline, color: AppColors.primaryRed),
                  title: Text(AppStrings.of(context).text('deleteAction'), style: const TextStyle(color: AppColors.primaryRed)),
                  onTap: () {
                    Navigator.pop(sheetContext);
                    _confirmDelete(message);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _confirmDelete(ChatMessage message) async {
    if (!_sameSession) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: Theme.of(context).colorScheme.surface,
        surfaceTintColor: Colors.transparent,
        title: Text(AppStrings.of(context).text('deleteMessageTitle')),
        content: Text(AppStrings.of(context).text('deleteMessageDesc')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(AppStrings.of(context).text('cancel')),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(AppStrings.of(context).text('deleteAction'), style: const TextStyle(color: AppColors.primaryRed)),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted || !_sameSession) return;
    await _chat.deleteMessage(_id, message.id!);
  }

  void _showFailedMenu(ChatMessage message) {
    if (!_sameSession) return;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Theme.of(context).colorScheme.surface,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (message.retryable)
              ListTile(
                leading: const Icon(Icons.refresh, color: AppColors.primaryBlue),
                title: Text(AppStrings.of(context).text('resend')),
                onTap: () {
                  Navigator.pop(sheetContext);
                  if (_sameSession) _chat.retrySend(_id, message.clientMsgId);
                },
              ),
            ListTile(
              leading: const Icon(Icons.close, color: AppColors.primaryRed),
              title: Text(AppStrings.of(context).text('discardMessage'), style: const TextStyle(color: AppColors.primaryRed)),
              onTap: () {
                Navigator.pop(sheetContext);
                if (_sameSession) _chat.discardFailed(_id, message.clientMsgId);
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _chat,
      builder: (context, _) {
        if (!_sameSession) return const SizedBox.shrink();
        final conversation = _chat.conversationById(_id);
        final messages = _chat.messagesOf(_id);
        return Scaffold(
          backgroundColor: Theme.of(context).colorScheme.surface,
          appBar: _buildAppBar(conversation),
          body: Column(
            children: [
              const ChatStatusBanner(),
              Expanded(child: _buildBody(conversation, messages)),
              ChatComposer(
                controller: _input,
                enabled: conversation != null,
                onSend: _send,
                maxLength: _maxLength,
              ),
            ],
          ),
        );
      },
    );
  }

  PreferredSizeWidget _buildAppBar(ChatConversation? conversation) {
    return AppBar(
      backgroundColor: Theme.of(context).colorScheme.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0.5,
      iconTheme: const IconThemeData(color: AppColors.primaryBlue),
      centerTitle: true,
      title: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            conversation?.displayName ?? AppStrings.of(context).text('loading'),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurface,
              fontSize: 18,
              fontWeight: FontWeight.w600,
            ),
          ),
          if (conversation != null && conversation.isGroup)
            Text(
              AppStrings.of(context).format('memberCount', {'count': conversation.memberCount}),
              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
        ],
      ),
      actions: [
        if (conversation != null && conversation.isGroup)
          IconButton(
            tooltip: AppStrings.of(context).text('groupInfo'),
            icon: const Icon(Icons.info_outline, color: AppColors.primaryBlue),
            onPressed: () {
              if (!_sameSession) return;
              Navigator.push(
                context,
                MaterialPageRoute<void>(
                  builder: (_) => GroupInfoScreen(conversationId: _id),
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildBody(ChatConversation? conversation, List<ChatMessage> messages) {
    final loadingLatest = _chat.isLoadingLatest(_id);
    if (messages.isEmpty) {
      if (loadingLatest || conversation == null) {
        return const Center(child: CircularProgressIndicator());
      }
      if (_chat.loadFailed(_id)) {
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(AppStrings.of(context).text('messagesFailed'),
                  style: TextStyle(fontSize: 15, color: AppColors.textMuted)),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: () { if (_sameSession) _chat.reloadLatest(_id); },
                child: Text(AppStrings.of(context).text('retryAction')),
              ),
            ],
          ),
        );
      }
      return Center(
        child: Text(
          AppStrings.of(context).text('noMessages'),
          style: TextStyle(fontSize: 15, color: AppColors.textMuted),
        ),
      );
    }

    final hasMore = _chat.hasMore(_id);
    final loadingOlder = _chat.isLoadingOlder(_id);
    final myId = _chat.myId;
    final isGroup = conversation?.isGroup ?? false;
    final extra = loadingOlder ? 1 : 0;

    // Option D: Tông màu nền khung chat dịu mắt chuẩn WhatsApp / Telegram
    final Color chatBgColor = Theme.of(context).brightness == Brightness.dark
        ? AppColors.chatBgDark
        : AppColors.chatBgLight;

    return Container(
      color: chatBgColor,
      child: Stack(
        children: [
          ListView.builder(
            controller: _scroll,
            reverse: true,
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            itemCount: messages.length + extra,
            itemBuilder: (context, index) {
              if (index >= messages.length) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Center(
                    child: SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                );
              }
              final i = messages.length - 1 - index;
              final message = messages[i];
              final previous = i > 0 ? messages[i - 1] : null;
              final next = i < messages.length - 1 ? messages[i + 1] : null;
              final isMe = message.senderId == myId;

              final showHeader = previous != null
                  ? message.createdAt.difference(previous.createdAt).abs() >= _headerGap
                  : !hasMore;
              final showSender =
                  isGroup && !isMe && (showHeader || previous == null || previous.senderId != message.senderId);

              // Option B: Gom nhóm tin nhắn & bo góc đuôi tin nhắn chuẩn Telegram
              final isFirstInChain = previous == null || previous.senderId != message.senderId || showHeader;
              final isLastInChain = next == null || next.senderId != message.senderId;
              final showAvatar = isGroup && !isMe && isLastInChain;

              return KeyedSubtree(
                key: ValueKey<String>('${message.id ?? message.clientMsgId}'),
                child: Column(
                  children: [
                    if (showHeader) _buildDateHeader(message.createdAt),
                    ChatMessageBubble(
                      message: message,
                      isMe: isMe,
                      senderLabel: showSender
                          ? (message.senderName.isEmpty ? 'Admin ${message.senderId}' : message.senderName)
                          : null,
                      showAvatar: showAvatar,
                      isFirstInChain: isFirstInChain,
                      isLastInChain: isLastInChain,
                      dimmed: message.id != null && _chat.isDeleting(message.id!),
                      onLongPress: () => _showMessageMenu(message, isMe),
                      onTapFailed: () => _showFailedMenu(message),
                    ),
                  ],
                ),
              );
            },
          ),
          if (_showJump)
            Positioned(
              right: 16,
              bottom: 16,
              child: GestureDetector(
                onTap: _scrollToBottom,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.surface,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.15),
                        blurRadius: 8,
                        offset: const Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.keyboard_arrow_down, color: AppColors.primaryBlue, size: 20),
                      const SizedBox(width: 4),
                      Text(
                        AppStrings.of(context).text('newMessages'),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.primaryBlue,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  // Option C: Thẻ Phân cách Ngày tháng dạng Capsule Badge mờ nhẹ chuẩn WhatsApp
  Widget _buildDateHeader(DateTime createdAt) {
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 16),
      alignment: Alignment.center,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(
          ChatTime.headerLabel(createdAt),
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}
