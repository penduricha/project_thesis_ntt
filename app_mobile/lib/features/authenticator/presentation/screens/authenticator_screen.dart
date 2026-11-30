import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../main_shell/presentation/widgets/app_menu_bar.dart';
// TOTP code generation class has been separated (in the same folder as this file)
import '../../data/model/auth_account.dart';
import '../../data/service/account_store.dart';
import '../../data/service/enrollment_service.dart';
import '../widgets/activate_key_dialog.dart';
import '../../../../core/constants/app_colors.dart';
import '../../../../core/storage/auth_storage.dart';
import '../../../../core/widgets/qbank_section_header.dart';
import '../../../../core/localization/app_strings.dart';
import '../widgets/app_confirm_delete_dialog.dart';
import '../widgets/ring_painter.dart';
import 'totp_generator.dart';

// AuthAccount has been moved to data/model/auth_account.dart. Re-export so other files
// importing AuthAccount from this file still work normally.
export '../../data/model/auth_account.dart';

// ============================================================================
//  SCREEN
// ============================================================================

class AuthenticatorScreen extends StatefulWidget {
  const AuthenticatorScreen({super.key, this.auth});

  /// Login session used to call the 2FA activation API (access token + adminId + name).
  /// If not passed -> read from flutter_secure_storage (see SecureStorageEnrollmentAuth).
  final EnrollmentAuth? auth;

  @override
  State<AuthenticatorScreen> createState() => _AuthenticatorScreenState();
}

class _AuthenticatorScreenState extends State<AuthenticatorScreen>
    with TickerProviderStateMixin, WidgetsBindingObserver {
  // ---- Colors ----

  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final TextEditingController _searchController = TextEditingController();

  // Each period (15 / 30 / 45 / 60 seconds) has a shared clock: runs 0 -> 1,
  // synchronized with the device's real time. Accounts with the same period share the clock.
  final Map<int, AnimationController> _clocks = {};

  late final EnrollmentAuth _auth;
  late final EnrollmentService _enrollment;

  // Current login session. Only TOTP of _adminId is loaded and displayed.
  // null = not loaded yet / not logged in -> list is empty.
  String? _adminId;
  AccountStore? _store; // key saved separately by _adminId

  // TOTP of the logged-in admin (activated from server, saved on device). No more demo data.
  final List<AuthAccount> _accounts = [];

  // Current 6-digit code of each account (key = id), recalculated only on a new period
  Map<String, String> _codes = {};

  // id of the row currently swiped open (showing the delete button). Only one at a time.
  String? _openedId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);

    _auth = widget.auth ?? const SecureStorageEnrollmentAuth();
    _enrollment = EnrollmentService(auth: _auth);

    _codes = _generateCodes();
    _loadStoredAccounts();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final clock in _clocks.values) {
      clock.dispose();
    }
    _searchController.dispose();
    super.dispose();
  }

  // Returning to app from background -> clock might be out of sync, resync immediately
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _syncAllClocks();
  }

  /// Clock for [period] seconds; if not exists, create and run immediately based on real time.
  AnimationController _clockFor(int period) {
    return _clocks.putIfAbsent(period, () {
      // Duration(seconds: 0) làm AnimationController hoàn tất ngay lập tức -> gọi lại
      // _onClockCompleted liên tục (vòng lặp vô hạn). Chặn dưới như _elapsedFraction.
      final clock = AnimationController(
        vsync: this,
        duration: Duration(seconds: period > 0 ? period : TotpGenerator.defaultPeriod),
      )..addStatusListener((status) {
        // End of 1 period -> recalculate code and run new period (resync based on real time)
        if (status == AnimationStatus.completed) _onClockCompleted(period);
      });
      clock.forward(from: _elapsedFraction(period));
      return clock;
    });
  }

  /// Elapsed time fraction in the current [period] (0.0 -> 1.0)
  ///
  /// [period] đến từ dữ liệu đã lưu (có thể do bản cũ/server lỗi ghi ra 0). Giữ chặn dưới ở đây
  /// dù EnrollmentService đã kiểm: tài khoản đã lưu từ trước sẽ không đi qua bước kiểm đó nữa,
  /// mà `ms % (period * 1000)` với period = 0 là chia cho 0 -> crash cả tab Xác thực.
  double _elapsedFraction(int period) {
    final safePeriod = period > 0 ? period : TotpGenerator.defaultPeriod;
    final periodMs = safePeriod * 1000;
    final ms = DateTime.now().millisecondsSinceEpoch % periodMs;
    return ms / periodMs;
  }

  void _onClockCompleted(int period) {
    if (!mounted) return;
    setState(() => _codes = _generateCodes());
    _clocks[period]?.forward(from: _elapsedFraction(period));
  }

  void _syncAllClocks() {
    if (!mounted) return;
    setState(() => _codes = _generateCodes());
    _clocks.forEach((period, clock) {
      clock.forward(from: _elapsedFraction(period));
    });
  }

  Map<String, String> _generateCodes() {
    final result = <String, String>{};
    for (final acc in _accounts) {
      try {
        result[acc.id] = TotpGenerator.generate(
          acc.secret,
          period: acc.periodSeconds,
          digits: acc.digits,
          algorithm: acc.algorithm,
        );
      } on FormatException {
        result[acc.id] = '------'; // invalid secret format
      }
    }
    return result;
  }

  // Only TOTP of the logged-in admin (account = adminId). Never show other admins' items.
  List<AuthAccount> get _ownAccounts =>
      _accounts.where((a) => a.account == _adminId).toList();

  List<AuthAccount> get _filteredAccounts {
    final query = _searchController.text.trim().toLowerCase();
    final own = _ownAccounts;
    if (query.isEmpty) return own;
    return own.where((a) {
      return a.issuer.toLowerCase().contains(query) ||
          a.account.toLowerCase().contains(query);
    }).toList();
  }

  // ---- Stored Data ----

  Future<void> _loadStoredAccounts() async {
    final generation = AuthStorage.transitionGeneration;
    final profile = await _auth.profile();
    if (!mounted || !AuthStorage.isTransitionCurrent(generation)) return;

    // Not logged in: show nothing
    if (profile == null) {
      setState(() {
        _adminId = null;
        _store = null;
        _accounts.clear();
        _codes = {};
      });
      return;
    }

    final store = AccountStore(adminId: profile.adminId);
    List<AuthAccount> stored;
    try {
      stored = await store.load(); // only read keys of this admin
      final pending = await store.loadPending();
      for (final item in pending) {
        // Never replace another already-saved key based on an uncertain response.
        if (stored.isNotEmpty && !stored.any((a) =>
            a.credentialId == item.credentialId && a.secret == item.account.secret)) continue;
        if (!await _enrollment.isConfirmedCredential(item.credentialId, item.account)) continue;
        if ((await _auth.profile())?.adminId != profile.adminId ||
            !AuthStorage.isTransitionCurrent(generation)) break;
        // Re-read and promote under the store's in-isolate queue. A key saved while
        // the network check was in flight must never be overwritten.
        stored = await store.promotePending(item.credentialId, item.account);
      }
    } catch (_) {
      if (!mounted) return;
      // Do not allow activation to overwrite an unreadable or damaged key.
      setState(() {
        _adminId = null;
        _store = null;
        _accounts.clear();
        _codes = {};
      });
      _showToast(AppStrings.of(context).text('storageFailed'));
      return;
    }
    if (!mounted) return;
    // The logged-in account can change while storage and receipt calls are in flight.
    if ((await _auth.profile())?.adminId != profile.adminId || !mounted ||
        !AuthStorage.isTransitionCurrent(generation)) return;

    setState(() {
      _adminId = profile.adminId;
      _store = store;
      _accounts
        ..clear()
        ..addAll(stored);
      _codes = _generateCodes();
    });
  }

  // ---- Actions ----

  /// Tap "+": open popup to enter secret key. Tap Activate -> call server to verify
  /// key (DB + Redis). If matched, 2FA is fully enabled and the account is added to the list.
  Future<void> _onAddAccount() async {
    final generation = AuthStorage.transitionGeneration;
    FocusScope.of(context).unfocus(); // close search keyboard (if open)

    final store = _store;
    final adminId = _adminId;
    if (store == null || adminId == null) {
      _showToast(AppStrings.of(context).text('sessionLoading'));
      return;
    }

    // Existing keys -> popup used to report duplicates
    final existingSecrets =
    _accounts.map((a) => TotpGenerator.normalizeSecret(a.secret)).toSet();

    // Real parameters (period, digits, algorithm) returned by server upon verification
    EnrolledKey? enrolled;

    final secret = await showDialog<String>(
      context: context,
      // Prevent accidental outside tap from losing entered/pasted key; can still close with Cancel button
      barrierDismissible: false,
      builder: (_) => ActivateKeyDialog(
        existingSecrets: existingSecrets,
        onVerify: (enteredKey) async {
          try {
            if (!AuthStorage.isTransitionCurrent(generation)) {
              return 'Session changed. Please sign in again.';
            }
            final result = await _enrollment.activate(enteredKey);
            if (!AuthStorage.isTransitionCurrent(generation)) {
              return 'Session changed. Please sign in again.';
            }
            enrolled = result;
            return null; // success
          } on EnrollmentException catch (e) {
            return e.userMessage; // show under input, popup remains open
          }
        },
      ),
    );

    final result = enrolled;
    if (secret == null || result == null || !mounted ||
        !AuthStorage.isTransitionCurrent(generation)) return; // tap Cancel or session change

    // Server confirms this key belongs to an admin different from the current session: do not add to list
    if (result.adminId != adminId) {
      _showToast(AppStrings.of(context).text('wrongAccount'));
      return;
    }

    // New account: admin name + adminId (instead of email), code changes according to selected period
    final account = AuthAccount(
      id: 'admin_${result.adminId}',
      issuer: result.adminName,
      account: result.adminId,
      secret: secret,
      periodSeconds: result.periodSeconds,
      digits: result.digits,
      algorithm: result.algorithm,
      enrolled: true,
      credentialId: result.credentialId,
    );

    try {
      if ((await _auth.profile())?.adminId != adminId || !AuthStorage.isTransitionCurrent(generation)) return;
      final persisted = await store.promotePending(result.credentialId, account);
      if (!mounted || (await _auth.profile())?.adminId != adminId || !mounted ||
          !AuthStorage.isTransitionCurrent(generation)) return;
      setState(() {
        _searchController.clear();
        _accounts
          ..clear()
          ..addAll(persisted);
        _codes = _generateCodes();
      });
      _showToast(AppStrings.of(context).text('activated'));
    } catch (_) {
      if (mounted) {
        _showToast(AppStrings.of(context).text('saveKeyFailed'));
      }
    }
  }

  /// Swipe left -> tap the red trash button -> confirm -> turn off 2FA on the server
  /// (current TOTP code required) -> only then remove the key from this device.
  Future<void> _onDeleteAccount(AuthAccount acc) async {
    final generation = AuthStorage.transitionGeneration;
    setState(() => _openedId = null);

    final confirmed = await AppConfirmDeleteDialog.show(
      context,
      title: AppStrings.of(context).text('disableTitle'),
      message: AppStrings.of(context).format('disableDesc', {'name': acc.issuer}),
      cancelLabel: AppStrings.of(context).text('cancel'),
      confirmLabel: AppStrings.of(context).text('disableAction'),
    );
    if (!confirmed || !mounted || !AuthStorage.isTransitionCurrent(generation)) return;

    // Server first. If it fails, keep the key on the device so the admin can try again.
    // (Local-only item that was never activated on the server: nothing to call.)
    if (acc.enrolled) {
      final outcome = await _disableOnServer(acc);
      if (outcome == null || !mounted || !AuthStorage.isTransitionCurrent(generation)) return; // error toast already shown
    }

    try {
      final store = _store;
      if (store == null || store.adminId != acc.account ||
          (await _auth.profile())?.adminId != acc.account || !AuthStorage.isTransitionCurrent(generation)) return;
      // Re-read the current stored list and delete only the exact confirmed key.
      // An old in-flight request cannot overwrite a newer local generation.
      final remaining = await store.removeConfirmed(acc);
      if (!mounted || (await _auth.profile())?.adminId != acc.account || !mounted ||
          !AuthStorage.isTransitionCurrent(generation)) return;
      setState(() {
        _accounts
          ..clear()
          ..addAll(remaining);
        _codes = _generateCodes();
      });
      _showToast(AppStrings.of(context).text('disabled'));
    } catch (_) {
      if (mounted) _showToast(AppStrings.of(context).text('storageFailed'));
    }
  }

  /// Calls POST /2fa/disable with a spinner on top. Returns null (after a toast) on failure.
  Future<DisableOutcome?> _disableOnServer(AuthAccount acc) async {
    // ignore: unawaited_futures
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const PopScope(
        canPop: false,
        child: Center(child: CircularProgressIndicator()),
      ),
    );
    try {
      return await _enrollment.disable(
        secret: acc.secret,
        periodSeconds: acc.periodSeconds,
        digits: acc.digits,
        algorithm: acc.algorithm,
        credentialId: acc.credentialId,
        expectedAdminId: acc.account,
      );
    } on EnrollmentException catch (e) {
      if (mounted) _showToast(e.userMessage);
      return null;
    } finally {
      if (mounted) Navigator.of(context, rootNavigator: true).pop();
    }
  }

  Future<void> _copyCode(String code) async {
    await Clipboard.setData(ClipboardData(text: code));
    if (!mounted) return;
    _showToast(AppStrings.of(context).text('copied'));
  }

  void _showToast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          duration: const Duration(milliseconds: 1500),
          behavior: SnackBarBehavior.floating,
        ),
      );
  }

  // ---- UI ----

  @override
  Widget build(BuildContext context) {
    final accounts = _filteredAccounts;

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      drawer: const AppMenuBar(),
      body: SafeArea(
        child: Column(
          children: [
            _buildTopBar(),
            _buildSearchBar(),
            const SizedBox(height: 8),
            Expanded(
              child: accounts.isEmpty
                  ? _buildEmptyState()
                  : ListView.builder(
                keyboardDismissBehavior:
                ScrollViewKeyboardDismissBehavior.onDrag,
                padding: EdgeInsets.zero,
                itemCount: accounts.length,
                itemBuilder: (context, index) {
                  final acc = accounts[index];
                  return Container(
                    key: ValueKey(acc.id),
                    margin: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surface,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Theme.of(context).dividerColor),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: _AccountTile(
                      account: acc,
                      code: _codes[acc.id] ?? '------',
                      clock: _clockFor(acc.periodSeconds),
                      period: acc.periodSeconds,
                      codeColor: Theme.of(context).colorScheme.primary,
                      isOpen: _openedId == acc.id,
                      onOpenChanged: (open) => setState(() {
                        if (open) {
                          _openedId = acc.id;
                        } else if (_openedId == acc.id) {
                          _openedId = null;
                        }
                      }),
                      onTap: () {
                        if (_openedId != null) {
                          setState(() => _openedId = null);
                          return;
                        }
                        _copyCode(_codes[acc.id] ?? '');
                      },
                      onDelete: () => _onDeleteAccount(acc),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Top row: menu | title | "+" button
  Widget _buildTopBar() => QBankSectionHeader(
    title: 'Authenticator',
    onMenu: () => _scaffoldKey.currentState?.openDrawer(),
    actionIcon: Icons.add_rounded,
    actionLabel: AppStrings.of(context).text('addAccount'),
    onAction: _onAddAccount,
  );

  // Rounded search bar, light gray background
  Widget _buildSearchBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: TextField(
        controller: _searchController,
        onChanged: (_) => setState(() {}),
        textInputAction: TextInputAction.search,
        style: const TextStyle(fontSize: 16),
        decoration: InputDecoration(
          hintText: AppStrings.of(context).text('search'),
          hintStyle: const TextStyle(color: Colors.grey, fontSize: 16),
          filled: true,
          fillColor: Theme.of(context).colorScheme.surface,
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(vertical: 13),
          prefixIcon: const Icon(Icons.search, color: Colors.grey),
          suffixIcon: _searchController.text.isEmpty
              ? null
              : IconButton(
            icon: const Icon(Icons.close, color: Colors.grey, size: 20),
            onPressed: () {
              _searchController.clear();
              setState(() {});
            },
          ),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: BorderSide.none,
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    final noAccountsYet = _ownAccounts.isEmpty;
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 72, height: 72,
            decoration: BoxDecoration(color: colors.primaryContainer, borderRadius: BorderRadius.circular(22)),
            child: Icon(noAccountsYet ? Icons.shield_outlined : Icons.search_off_rounded,
                size: 34, color: colors.onPrimaryContainer),
          ),
          const SizedBox(height: 16),
          Text(noAccountsYet ? AppStrings.of(context).text('noCodes') : AppStrings.of(context).text('notFound'),
            textAlign: TextAlign.center, style: TextStyle(fontSize: 15, height: 1.5, color: colors.onSurfaceVariant)),
          if (noAccountsYet) ...[
            const SizedBox(height: 12),
            TextButton.icon(onPressed: _onAddAccount, icon: const Icon(Icons.add_rounded),
              label: Text(AppStrings.of(context).text('addAccount'))),
          ],
        ]),
      ),
    );
  }
}

// ============================================================================
//  1 ACCOUNT ROW: avatar | name + email/adminId + 6-digit code + countdown ring
//  + swipe left to reveal a SQUARE red delete button
//  + inset divider (starts at the text column, runs to the right screen edge)
// ============================================================================

class _AccountTile extends StatelessWidget {
  const _AccountTile({
    super.key,
    required this.account,
    required this.code,
    required this.clock,
    required this.period,
    required this.codeColor,
    required this.isOpen,
    required this.onOpenChanged,
    required this.onTap,
    required this.onDelete,
  });

  final AuthAccount account;
  final String code; // 6 contiguous digits, e.g. "940555"
  final Animation<double> clock;
  final int period;
  final Color codeColor;
  final bool isOpen;
  final ValueChanged<bool> onOpenChanged;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  static const double _sidePadding = 16;
  static const double _avatarRadius = 24;
  static const double _avatarGap = 16;

  // "940555" -> "940 555"
  String get _formattedCode {
    if (code.length != 6) return code;
    return '${code.substring(0, 3)} ${code.substring(3)}';
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _SwipeToDelete(
          isOpen: isOpen,
          onOpenChanged: onOpenChanged,
          onTap: onTap,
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
                const CircleAvatar(
                  radius: _avatarRadius,
                  backgroundColor: AppColors.primaryBlue,
                  child: Icon(
                    Icons.person_rounded,
                    color: Colors.white,
                    size: 28,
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
                        style: const TextStyle(
                          fontSize: 14,
                          color: Colors.grey,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          Text(
                            _formattedCode,
                            style: TextStyle(
                              fontSize: 28,
                              fontWeight: FontWeight.w400,
                              color: codeColor,
                              letterSpacing: 1,
                              fontFeatures: const [
                                FontFeature.tabularFigures(),
                              ],
                            ),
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

// ============================================================================
//  SWIPE LEFT -> REVEAL SQUARE DELETE BUTTON (no extra package needed)
//  - Button side = row height  => always a perfect SQUARE, flush to the right edge.
//  - Release past 50% (or fast fling) => snaps open; otherwise snaps closed.
// ============================================================================

class _SwipeToDelete extends StatefulWidget {
  const _SwipeToDelete({
    required this.child,
    required this.isOpen,
    required this.onOpenChanged,
    required this.onTap,
    required this.onDelete,
  });

  final Widget child;
  final bool isOpen; // controlled by parent so only one row stays open
  final ValueChanged<bool> onOpenChanged;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  State<_SwipeToDelete> createState() => _SwipeToDeleteState();
}

class _SwipeToDeleteState extends State<_SwipeToDelete>
    with SingleTickerProviderStateMixin {
  static const double _flingVelocity = 300;

  late final AnimationController _ctrl = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 200),
  );

  // Side length of the square button = height of the row (measured in layout).
  double _side = 0;

  @override
  void didUpdateWidget(covariant _SwipeToDelete oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Another row was opened (or user tapped elsewhere) -> close this one.
    if (oldWidget.isOpen && !widget.isOpen) {
      _ctrl.animateTo(0, curve: Curves.easeOut);
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _onDragUpdate(DragUpdateDetails d) {
    if (_side <= 0) return;
    // Finger moves left (negative dx) -> reveal.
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
      open = _ctrl.value > 0.5;
    }
    _ctrl.animateTo(open ? 1 : 0, curve: Curves.easeOut);
    widget.onOpenChanged(open);
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        // Background: square red delete button, aligned to the right edge.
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
                    color: AppColors.primaryRed, // square corners (no border radius)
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
        // Foreground: the row itself, slides left.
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
              color: Theme.of(context).colorScheme.surface, // opaque while the row slides
              child: InkWell(
                onTap: widget.onTap, // tap to copy code
                child: widget.child,
              ),
            ),
          ),
        ),
      ],
    );
  }
}

// ============================================================================
//  COUNTDOWN RING (clock effect): blue arc wears down clockwise
//  + seconds in the middle.
//  Only this small area is repainted per frame, the list is not rebuilt.
// ============================================================================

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
  static const int _warningSeconds = 5; // <= 5s remaining turns red

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: clock,
        builder: (context, _) {
          final remaining = 1.0 - clock.value; // 1.0 -> 0.0
          final seconds = (remaining * period).ceil().clamp(1, period);
          final ringColor = seconds <= _warningSeconds ? Colors.red : color;

          return SizedBox(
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
          );
        },
      ),
    );
  }
}