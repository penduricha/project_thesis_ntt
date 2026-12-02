import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/appearance/app_preferences.dart';
import '../../../../core/localization/app_strings.dart';
import '../../../../core/security/biometric_auth_service.dart';
import '../../../../core/security/pin_service.dart';
import '../../../../core/security/screen_security_service.dart';

import '../../../authenticator/presentation/screens/authenticator_screen.dart';
import '../../../chat/application/chat_controller.dart';
import '../../../chat/presentation/screens/chat_list_screen.dart';
import '../../../settings/presentation/screens/pin_unlock_screen.dart';

// ============================================================================
//  DANH SÁCH TAB: nhãn + icon (thường / đang chọn)
// ============================================================================

enum AppTab {
  authenticator(
    icon: Icons.home_filled,
    activeIcon: Icons.home_filled,
  ),

  chat(
    icon: Icons.chat_bubble_outline,
    activeIcon: Icons.messenger,
  );

  const AppTab({
    required this.icon,
    required this.activeIcon,
  });

  final IconData icon;
  final IconData activeIcon;

  String label(BuildContext context) {
    return switch (this) {
      AppTab.authenticator => AppStrings.of(context).text('authenticatorTab'),
      AppTab.chat => AppStrings.of(context).text('chatTab'),
    };
  }
}

// ============================================================================
//  KHUNG APP: Tab nằm cố định ở Footer, nội dung phía trên đổi theo tab.
//
//  Cách hoạt động: mỗi tab có 1 Navigator riêng (Navigator lồng nhau).
//  -> Navigator.push(...) bên trong một màn hình chỉ thay đổi vùng phía trên,
//     thanh Tab ở dưới luôn được giữ nguyên.
//  -> IndexedStack giữ trạng thái từng tab (vị trí cuộn, mã đang đếm ngược...)
//     khi chuyển qua lại.
//
//  Cách dùng:
//    - Mở khung app:        home: const AppTabBar()
//    - Chuyển tab từ bất kỳ màn hình con nào:
//          AppTabBar.navigate(context, AppTab.chat);
//          AppTabBar.navigate(context, AppTab.authenticator);
// ============================================================================

class AppTabBar extends StatefulWidget {
  const AppTabBar({super.key, this.initialTab = AppTab.authenticator});

  /// Tab hiển thị đầu tiên
  final AppTab initialTab;

  static AppTabBarState? maybeOf(BuildContext context) {
    return context.findAncestorStateOfType<AppTabBarState>();
  }

  /// Hàm Navigate: chuyển sang tab [tab] từ bất kỳ đâu trong cây widget.
  /// [popToRoot] = true: đưa tab đó về màn hình gốc (xóa các màn con đã push).
  static void navigate(
      BuildContext context,
      AppTab tab, {
        bool popToRoot = false,
      }) {
    maybeOf(context)?.navigate(tab, popToRoot: popToRoot);
  }

  @override
  State<AppTabBar> createState() => AppTabBarState();
}

class AppTabBarState extends State<AppTabBar> with WidgetsBindingObserver {
  late AppTab _currentTab;

  // Chỉ dựng tab khi người dùng mở lần đầu (tiết kiệm tài nguyên lúc khởi động)
  final Set<AppTab> _visited = {};

  // Mỗi tab 1 Navigator riêng để Tab ở footer không bị đè khi push màn hình mới
  final Map<AppTab, GlobalKey<NavigatorState>> _navKeys = {
    for (final tab in AppTab.values)
      tab: GlobalKey<NavigatorState>(debugLabel: 'tab_${tab.name}'),
  };

  AppTab get currentTab => _currentTab;

  bool _isObscured = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _currentTab = widget.initialTab;
    _visited.add(_currentTab);
    
    // Áp dụng bảo mật màn hình theo preferences
    ScreenSecurityService.apply(AppPreferences.instance.screenSecurityEnabled);

    // Chat: nối WebSocket + tải danh sách ngay khi vào app để tin mới và số chưa đọc luôn cập nhật.
    ChatController.instance.start();

    WidgetsBinding.instance.addPostFrameCallback((_) {
      _checkPinLockIfNeeded();
    });
  }

  Future<void> _checkPinLockIfNeeded() async {
    final pinService = PinService();
    if (await pinService.isPinEnabled()) {
      if (!mounted) return;
      await Navigator.push<bool>(
        context,
        MaterialPageRoute<bool>(
          fullscreenDialog: true,
          builder: (_) => const PinUnlockScreen(),
        ),
      );
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      setState(() => _isObscured = true);
    } else if (state == AppLifecycleState.resumed) {
      setState(() => _isObscured = false);
      ScreenSecurityService.apply(AppPreferences.instance.screenSecurityEnabled);
      _checkPinLockIfNeeded();
      if (AppPreferences.instance.biometricLockEnabled) {
        BiometricAuthService.authenticate('Xác thực sinh trắc học để tiếp tục');
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // ---- Hành động ----

  /// Chuyển tab. Nếu đang ở đúng tab đó và [popToRoot] = true thì về màn gốc.
  void navigate(AppTab tab, {bool popToRoot = false}) {
    final nav = _navKeys[tab]!.currentState;

    if (tab == _currentTab) {
      if (popToRoot) nav?.popUntil((route) => route.isFirst);
      return;
    }

    FocusManager.instance.primaryFocus?.unfocus(); // đóng bàn phím nếu đang mở
    setState(() {
      _currentTab = tab;
      _visited.add(tab);
    });
    if (popToRoot) nav?.popUntil((route) => route.isFirst);
  }

  /// Nút Back của hệ thống (Android):
  ///  1) Tab hiện tại còn màn con  -> quay lại màn con
  ///  2) Đang ở tab khác tab đầu    -> về tab đầu tiên (Authenticator)
  ///  3) Còn lại                    -> thoát app
  void _onBack(bool didPop, Object? result) {
    if (didPop) return;

    final nav = _navKeys[_currentTab]!.currentState;
    if (nav != null && nav.canPop()) {
      nav.pop();
      return;
    }
    if (_currentTab != AppTab.authenticator) {
      navigate(AppTab.authenticator);
      return;
    }
    SystemNavigator.pop();
  }

  // ---- UI ----

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false, // tự xử lý nút Back ở _onBack
      onPopInvokedWithResult: _onBack,
      child: Stack(
        children: [
          Scaffold(
            backgroundColor: Theme.of(context).scaffoldBackgroundColor,
            body: IndexedStack(
              index: _currentTab.index,
              children: [
                for (final tab in AppTab.values)
                  _visited.contains(tab)
                      ? _buildTabNavigator(tab)
                      : const SizedBox.shrink(),
              ],
            ),
            bottomNavigationBar: _buildBottomBar(),
          ),
          if (_isObscured)
            Container(
              color: Theme.of(context).colorScheme.surface,
              child: Center(
                child: Icon(
                  Icons.shield_outlined,
                  size: 64,
                  color: Theme.of(context).colorScheme.primary,
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTabNavigator(AppTab tab) {
    return TickerMode(
      // Tab đang ẩn thì tạm dừng animation (vd: vòng đếm ngược) cho đỡ tốn pin
      enabled: tab == _currentTab,
      child: Navigator(
        key: _navKeys[tab],
        onGenerateRoute: (settings) => MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => _rootScreen(tab),
        ),
      ),
    );
  }

  // Màn hình gốc của từng tab
  Widget _rootScreen(AppTab tab) {
    return switch (tab) {
      AppTab.authenticator => const AuthenticatorScreen(),
      AppTab.chat => ChatListScreen(),
    };
  }

  Widget _buildBottomBar() {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        border: Border(top: BorderSide(color: Theme.of(context).dividerColor, width: 1)),
      ),
      child: BottomNavigationBar(
        currentIndex: _currentTab.index,
        // Chạm lại đúng tab đang mở -> về màn hình gốc của tab đó
        onTap: (index) {
          final tab = AppTab.values[index];
          navigate(tab, popToRoot: tab == _currentTab);
        },
        type: BottomNavigationBarType.fixed,
        backgroundColor: Theme.of(context).colorScheme.surface,
        elevation: 0,
        selectedItemColor: Theme.of(context).colorScheme.primary,
        unselectedItemColor: Theme.of(context).colorScheme.onSurfaceVariant,
        selectedFontSize: 12,
        unselectedFontSize: 12,
        selectedLabelStyle: const TextStyle(fontWeight: FontWeight.w600),
        items: [
          for (final tab in AppTab.values)
            BottomNavigationBarItem(
              icon: Icon(tab.icon),
              activeIcon: Icon(tab.activeIcon),
              label: tab.label(context),
            ),
        ],
      ),
    );
  }
}