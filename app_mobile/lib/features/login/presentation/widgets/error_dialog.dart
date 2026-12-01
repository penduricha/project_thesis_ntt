import 'package:flutter/material.dart';
import '../../../../core/constants/app_colors.dart';

import '../../../../core/localization/app_strings.dart';

/// Hiện popup lỗi dùng chung.
///
/// Bố cục theo popup mẫu: icon tròn ở đầu -> tiêu đề + nội dung căn giữa
/// -> nút OK màu đỏ nằm ở footer.
Future<void> showErrorDialog(
    BuildContext context, {
      required String title,
      required String message,
      String? buttonText,
      IconData icon = Icons.error_outline_rounded,
    }) {
  return showDialog<void>(
    context: context,
    builder: (_) => ErrorDialog(
      title: title,
      message: message,
      buttonText: buttonText,
      icon: icon,
    ),
  );
}

class ErrorDialog extends StatelessWidget {
  const ErrorDialog({
    super.key,
    required this.title,
    required this.message,
    this.buttonText,
    this.icon = Icons.error_outline_rounded,
  });

  final String title;
  final String message;
  final String? buttonText;
  final IconData icon;

  static const Color danger = AppColors.primaryRed; // màu nút OK

  @override
  Widget build(BuildContext context) {
    final effectiveButtonText =
        buttonText ?? AppStrings.of(context).text('ok');

    return Dialog(
      backgroundColor: Theme.of(context).colorScheme.surface,
      surfaceTintColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 40, vertical: 24),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // ---------- Header: icon tròn ----------
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.errorContainer,
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: Theme.of(context).colorScheme.error, size: 30),
              ),

              const SizedBox(height: 16),

              // ---------- Body: tiêu đề + nội dung ----------
              Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: Theme.of(context).colorScheme.onSurface,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                message,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 14,
                  height: 1.4,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),

              const SizedBox(height: 24),

              // ---------- Footer: nút OK đỏ ----------
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  autofocus: true,
                  onPressed: () => Navigator.of(context).pop(),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: danger,
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  child: Text(
                    effectiveButtonText,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}