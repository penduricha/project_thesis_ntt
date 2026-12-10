import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/localization/app_strings.dart';
import '../../../../core/localization/mobile_server_messages.dart';
import '../../../../core/security/pin_service.dart';

/// Màn hình nhập mã PIN mở khóa ứng dụng (Quick Unlock).
class PinUnlockScreen extends StatefulWidget {
  const PinUnlockScreen({super.key});

  @override
  State<PinUnlockScreen> createState() => _PinUnlockScreenState();
}

class _PinUnlockScreenState extends State<PinUnlockScreen> {
  final PinService _pinService = PinService();
  String _pin = '';
  String? _errorMessage;
  bool _loading = false;

  void _onNumberPressed(String digit) {
    if (_loading) return;
    if (_pin.length < 6) {
      setState(() {
        _pin += digit;
        _errorMessage = null;
      });
      if (_pin.length == 6) {
        _verifyPin();
      }
    }
  }

  void _onDeletePressed() {
    if (_loading) return;
    setState(() {
      if (_pin.isNotEmpty) {
        _pin = _pin.substring(0, _pin.length - 1);
      }
      _errorMessage = null;
    });
  }

  Future<void> _verifyPin() async {
    setState(() => _loading = true);
    final result = await _pinService.verifyPinDetailed(_pin);
    if (!mounted) return;

    if (result.isUnlocked) {
      await HapticFeedback.mediumImpact();
      Navigator.pop(context, true);
      return;
    }

    await HapticFeedback.heavyImpact();
    // FL-04: nhập sai nhiều lần -> cửa sổ chờ tăng dần (30s, 2 phút, 10 phút, 30 phút).
    // Trước đây không giới hạn số lần thử nên PIN 6 số dò được tại chỗ.
    final wait = await _pinService.lockRemainingSeconds();
    final message = result == PinVerifyResult.locked
        ? (MobileServerMessages.lookup('loginLockedSeconds', params: {'seconds': wait}) ??
            AppStrings.of(context).text('pinIncorrect'))
        : AppStrings.of(context).text('pinIncorrect');
    setState(() {
      _loading = false;
      _pin = '';
      _errorMessage = message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final theme = Theme.of(context);

    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              const Spacer(flex: 1),
              Icon(Icons.lock_outline_rounded, size: 48, color: theme.colorScheme.primary),
              const SizedBox(height: 16),
              Text(
                strings.text('enterPin'),
                style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 24),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(6, (index) {
                  final filled = index < _pin.length;
                  return Container(
                    width: 44,
                    height: 52,
                    margin: const EdgeInsets.symmetric(horizontal: 6),
                    decoration: BoxDecoration(
                      color: filled ? theme.colorScheme.primary.withValues(alpha: 0.1) : theme.colorScheme.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: filled ? theme.colorScheme.primary : theme.dividerColor,
                        width: 2,
                      ),
                    ),
                    child: Center(
                      child: Container(
                        width: 14,
                        height: 14,
                        decoration: BoxDecoration(
                          color: filled ? theme.colorScheme.primary : Colors.transparent,
                          shape: BoxShape.circle,
                        ),
                      ),
                    ),
                  );
                }),
              ),
              const SizedBox(height: 16),
              SizedBox(
                height: 24,
                child: _errorMessage != null
                    ? Text(
                        _errorMessage!,
                        style: TextStyle(color: theme.colorScheme.error, fontWeight: FontWeight.w500),
                      )
                    : _loading
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : null,
              ),
              const Spacer(flex: 1),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                child: Column(
                  children: [
                    for (final row in [
                      ['1', '2', '3'],
                      ['4', '5', '6'],
                      ['7', '8', '9'],
                      ['', '0', 'del']
                    ])
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: [
                            for (final key in row)
                              if (key.isEmpty)
                                const SizedBox(width: 72, height: 72)
                              else if (key == 'del')
                                _KeypadButton(
                                  icon: Icons.backspace_outlined,
                                  onTap: _onDeletePressed,
                                )
                              else
                                _KeypadButton(
                                  text: key,
                                  onTap: () => _onNumberPressed(key),
                                ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KeypadButton extends StatelessWidget {
  const _KeypadButton({this.text, this.icon, required this.onTap});

  final String? text;
  final IconData? icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.6),
      shape: const CircleBorder(),
      child: InkWell(
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        customBorder: const CircleBorder(),
        child: SizedBox(
          width: 72,
          height: 72,
          child: Center(
            child: text != null
                ? Text(
                    text!,
                    style: TextStyle(fontSize: 26, fontWeight: FontWeight.w600, color: theme.colorScheme.onSurface),
                  )
                : Icon(icon, size: 24, color: theme.colorScheme.onSurface),
          ),
        ),
      ),
    );
  }
}
