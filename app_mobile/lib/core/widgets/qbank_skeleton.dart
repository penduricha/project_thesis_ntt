import 'package:flutter/material.dart';

import '../constants/app_colors.dart';

/// Hiệu ứng bóng mờ tải dữ liệu (Skeleton / Shimmer Loading) chuẩn QBank UI-UX.
/// Giúp nâng cao trải nghiệm người dùng, giảm cảm giác chờ đợi khi đang tải dữ liệu mạng.
class QBankSkeletonBox extends StatefulWidget {
  const QBankSkeletonBox({
    super.key,
    required this.width,
    required this.height,
    this.borderRadius = 8.0,
  });

  final double width;
  final double height;
  final double borderRadius;

  @override
  State<QBankSkeletonBox> createState() => _QBankSkeletonBoxState();
}

class _QBankSkeletonBoxState extends State<QBankSkeletonBox> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _animation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    )..repeat(reverse: true);
    _animation = Tween<double>(begin: 0.3, end: 0.9).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final baseColor = isDark ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0);

    return AnimatedBuilder(
      animation: _animation,
      builder: (context, child) {
        return Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            color: baseColor.withValues(alpha: _animation.value),
            borderRadius: BorderRadius.circular(widget.borderRadius),
          ),
        );
      },
    );
  }
}

/// Khung Skeleton mẫu cho danh sách Chat (Avatar tròn + 2 dòng chữ).
class QBankChatListSkeletonItem extends StatelessWidget {
  const QBankChatListSkeletonItem({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Row(
        children: const [
          QBankSkeletonBox(width: 48, height: 48, borderRadius: 24),
          SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                QBankSkeletonBox(width: 140, height: 16, borderRadius: 4),
                SizedBox(height: 8),
                QBankSkeletonBox(width: double.infinity, height: 12, borderRadius: 4),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Khung Skeleton mẫu cho danh sách Authenticator 2FA.
class QBankAuthenticatorSkeletonItem extends StatelessWidget {
  const QBankAuthenticatorSkeletonItem({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 4),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: Row(
        children: const [
          QBankSkeletonBox(width: 48, height: 48, borderRadius: 24),
          SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                QBankSkeletonBox(width: 120, height: 16, borderRadius: 4),
                SizedBox(height: 6),
                QBankSkeletonBox(width: 180, height: 14, borderRadius: 4),
                SizedBox(height: 10),
                QBankSkeletonBox(width: 130, height: 28, borderRadius: 6),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
