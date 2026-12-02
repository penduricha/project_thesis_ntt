import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/localization/app_strings.dart';
import '../../../../core/security/pin_service.dart';

/// Màn hình thiết lập hoặc thay đổi mã PIN 6 số bảo mật (giống iOS / Samsung).
class PinSetupScreen extends StatefulWidget {
  const PinSetupScreen({super.key});

  @override
  State<PinSetupScreen> createState() => _PinSetupScreenState();
}

class _PinSetupScreenState extends State<PinSetupScreen> {
  final PinService _pinService = PinService();

  String _pin = '';
  String _confirmPin = '';
  bool _isConfirming = false;
  String? _errorMessage;

  void _onNumberPressed(String digit) {
    if (_isConfirming) {
      if (_confirmPin.length < 6) {
        setState(() {
          _confirmPin += digit;
          _errorMessage = null;
        });
        if (_confirmPin.length == 6) {
          _verifyAndSave();
        }
      }
    } else {
      if (_pin.length < 6) {
        setState(() {
          _pin += digit;
          _errorMessage = null;
        });
        if (_pin.length == 6) {
          setState(() {
            _isConfirming = true;
          });
        }
      }
    }
  }

  void _onDeletePressed() {
    setState(() {
      if (_isConfirming) {
        if (_confirmPin.isNotEmpty) {
          _confirmPin = _confirmPin.substring(0, _confirmPin.length - 1);
        }
      } else {
        if (_pin.isNotEmpty) {
          _pin = _pin.substring(0, _pin.length - 1);
        }
      }
      _errorMessage = null;
    });
  }

  Future<void> _verifyAndSave() async {
    if (_pin != _confirmPin) {
      HapticFeedback.heavyImpact();
      setState(() {
        _errorMessage = AppStrings.of(context).text('pinMismatch');
        _confirmPin = '';
      });
      return;
    }

    try {
      await _pinService.setPin(_pin);
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(AppStrings.of(context).text('pinEnabledSuccess'))),
      );
      Navigator.pop(context, true);
    } catch (_) {
      setState(() {
        _errorMessage = AppStrings.of(context).text('unexpected');
        _pin = '';
        _confirmPin = '';
        _isConfirming = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final theme = Theme.of(context);
    final currentInput = _isConfirming ? _confirmPin : _pin;
    final title = _isConfirming ? strings.text('confirmPin') : strings.text('enterPin');

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.text('setupPin')),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () {
            if (_isConfirming) {
              setState(() {
                _isConfirming = false;
                _confirmPin = '';
              });
            } else {
              Navigator.pop(context);
            }
          },
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(flex: 1),
            Text(
              title,
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 24),
            // 6 ô vuông mã PIN
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(6, (index) {
                final filled = index < currentInput.length;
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
                  : null,
            ),
            const Spacer(flex: 1),
            // Bàn phím số (Keypad)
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
