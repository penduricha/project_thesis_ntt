import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/localization/app_strings.dart';
import '../controller/auto_login_controller.dart';
import '../../../../core/security/security_hardening_service.dart';

/// Màn hình chờ lúc mở app: kiểm tra bảo mật và phiên đăng nhập.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _decideRoute();
  }

  Future<void> _decideRoute() async {
    final compromised = await SecurityHardeningService.isDeviceCompromised();
    if (!mounted) return;

    if (compromised) {
      final strings = AppStrings.of(context);
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (context) => AlertDialog(
          title: Text(strings.text('securityWarningTitle')),
          content: Text(strings.text('securityWarningDesc')),
          actions: [
            TextButton(
              onPressed: () => SystemNavigator.pop(),
              child: Text(strings.text('close')),
            ),
          ],
        ),
      );
      return;
    }

    final destination = await AutoLoginController().resolveStartDestination();
    if (!mounted) return;

    final route = switch (destination) {
      StartDestination.home => '/home',
      StartDestination.login => '/login',
    };
    Navigator.of(context).pushReplacementNamed(route);
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      child: Scaffold(
        body: Center(
          child: CircularProgressIndicator(semanticsLabel: AppStrings.of(context).text('checkingSession')),
        ),
      ),
    );
  }
}
