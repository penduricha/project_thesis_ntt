import 'package:flutter/material.dart';
import '../../../../core/constants/app_colors.dart';

/// Hỗ trợ vuốt trái để hiển thị nút xóa vuông vức sắc nét.
///  - Tự đóng khi mở dòng khác hoặc chạm ra ngoài.
///  - Ngưỡng vuốt nảy mượt (Threshold 35%) với hiệu ứng easeOutCubic.
class SwipeToDelete extends StatefulWidget {
  const SwipeToDelete({
    super.key,
    required this.child,
    required this.isOpen,
    required this.onOpenChanged,
    required this.onTap,
    this.onLongPress,
    required this.onDelete,
  });

  final Widget child;
  final bool isOpen;
  final ValueChanged<bool> onOpenChanged;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  final VoidCallback onDelete;

  @override
  State<SwipeToDelete> createState() => _SwipeToDeleteState();
}

class _SwipeToDeleteState extends State<SwipeToDelete>
    with SingleTickerProviderStateMixin {
  static const double _flingVelocity = 250;

  late final AnimationController _ctrl = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 220),
  );

  double _side = 0;

  @override
  void didUpdateWidget(covariant SwipeToDelete oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isOpen && !widget.isOpen) {
      _ctrl.animateTo(0, curve: Curves.easeOutCubic);
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _onDragUpdate(DragUpdateDetails d) {
    if (_side <= 0) return;
    _ctrl.value = (_ctrl.value - d.primaryDelta! / _side).clamp(0.0, 1.0);
  }

  void _onDragEnd(DragEndDetails d) {
    final v = d.primaryVelocity ?? 0;
    final bool open;
    if (v < -_flingVelocity) {
      open = true;
    } else if (v > _flingVelocity) {
      open = false;
    } else {
      open = _ctrl.value > 0.35;
    }
    _ctrl.animateTo(open ? 1 : 0, curve: Curves.easeOutCubic);
    widget.onOpenChanged(open);
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: LayoutBuilder(
            builder: (context, box) {
              _side = box.maxHeight;
              return Align(
                alignment: Alignment.centerRight,
                child: SizedBox(
                  width: _side,
                  height: _side,
                  child: Material(
                    color: AppColors.primaryRed,
                    child: InkWell(
                      onTap: widget.onDelete,
                      child: const Center(
                        child: Icon(
                          Icons.delete_outline_rounded,
                          color: Colors.white,
                          size: 30,
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        AnimatedBuilder(
          animation: _ctrl,
          builder: (context, child) => Transform.translate(
            offset: Offset(-_ctrl.value * _side, 0),
            child: child,
          ),
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onHorizontalDragUpdate: _onDragUpdate,
            onHorizontalDragEnd: _onDragEnd,
            child: Material(
              color: Theme.of(context).colorScheme.surface,
              child: InkWell(
                onTap: widget.onTap,
                onLongPress: widget.onLongPress,
                child: widget.child,
              ),
            ),
          ),
        ),
      ],
    );
  }
}
