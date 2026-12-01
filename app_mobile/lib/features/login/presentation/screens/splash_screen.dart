import 'package:flutter/material.dart';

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
    await SecurityHardeningService.isDeviceCompromised();
    if (!mounted) return;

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
    return const PopScope(
      canPop: false,
      child: Scaffold(
        body: Center(
          child: CircularProgressIndicator(semanticsLabel: 'Đang kiểm tra phiên đăng nhập...'),
        ),
      ),
    );
  }
}
