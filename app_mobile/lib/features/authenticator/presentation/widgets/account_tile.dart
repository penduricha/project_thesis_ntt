import 'package:flutter/material.dart';

import '../../../../core/constants/app_colors.dart';
import '../../data/model/auth_account.dart';
import '../screens/totp_generator.dart';
import 'ring_painter.dart';
import 'swipe_to_delete.dart';

/// Hiển thị 1 thẻ tài khoản TOTP: Avatar chữ cái đầu | Tên Admin/Dịch vụ | Mã 6 số cách đều | Vòng đếm ngược.
class AccountTile extends StatelessWidget {
  const AccountTile({
    super.key,
    required this.account,
    required this.clock,
    required this.period,
    required this.codeColor,
    required this.isOpen,
    required this.onOpenChanged,
    required this.onTap,
    this.onLongPress,
    required this.onDelete,
  });

  final AuthAccount account;
  final Animation<double> clock;
  final int period;
  final Color codeColor;
  final bool isOpen;
  final ValueChanged<bool> onOpenChanged;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  final VoidCallback onDelete;

  static const double _sidePadding = 16;
  static const double _avatarRadius = 24;
  static const double _avatarGap = 16;

  String get _avatarInitial {
    final name = account.issuer.trim();
    if (name.isEmpty) return '?';
    return name.substring(0, 1).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SwipeToDelete(
          isOpen: isOpen,
          onOpenChanged: onOpenChanged,
          onTap: onTap,
          onLongPress: onLongPress,
          onDelete: onDelete,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              _sidePadding,
              14,
              _sidePadding,
              14,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CircleAvatar(
                  radius: _avatarRadius,
                  backgroundColor: AppColors.primaryBlue,
                  child: Text(
                    _avatarInitial,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                const SizedBox(width: _avatarGap),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        account.issuer,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w500,
                          color: Theme.of(context).colorScheme.onSurface,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        account.account,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 14,
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          _TotpCodeText(
                            account: account,
                            clock: clock,
                            codeColor: codeColor,
                          ),
                          const SizedBox(width: 12),
                          _CountdownRing(
                            clock: clock,
                            period: period,
                            color: codeColor,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _TotpCodeText extends StatelessWidget {
  const _TotpCodeText({
    required this.account,
    required this.clock,
    required this.codeColor,
  });

  final AuthAccount account;
  final Animation<double> clock;
  final Color codeColor;

  String _formattedCode() {
    try {
      final code = TotpGenerator.generate(
        account.secret,
        period: account.periodSeconds,
        digits: account.digits,
        algorithm: account.algorithm,
      );
      if (code.length != 6) return code;
      return '${code.substring(0, 3)} ${code.substring(3)}';
    } catch (_) {
      return '------';
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: clock,
      builder: (context, _) {
        return Text(
          _formattedCode(),
          style: TextStyle(
            fontSize: 28,
            fontWeight: FontWeight.w400,
            color: codeColor,
            letterSpacing: 1,
            fontFeatures: const [
              FontFeature.tabularFigures(),
            ],
          ),
        );
      },
    );
  }
}

class _CountdownRing extends StatelessWidget {
  const _CountdownRing({
    required this.clock,
    required this.period,
    required this.color,
  });

  final Animation<double> clock;
  final int period;
  final Color color;

  static const double _size = 28;
  static const int _warningSeconds = 5;

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: clock,
        builder: (context, _) {
          final remaining = 1.0 - clock.value;
          final seconds = (remaining * period).ceil().clamp(1, period);
          final ringColor = seconds <= _warningSeconds ? Colors.red : color;

          return Semantics(
            label: 'Mã TOTP còn hiệu lực $seconds giây',
            child: SizedBox(
              width: _size,
              height: _size,
              child: CustomPaint(
                painter: RingPainter(progress: remaining, color: ringColor),
                child: Center(
                  child: Text(
                    '$seconds',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w500,
                      color: ringColor,
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
