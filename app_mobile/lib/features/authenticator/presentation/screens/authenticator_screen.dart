import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../main_shell/presentation/widgets/app_menu_bar.dart';
import '../../data/model/auth_account.dart';
import '../../data/service/account_store.dart';
import '../../data/service/enrollment_service.dart';
import '../widgets/account_tile.dart';
import '../widgets/activate_key_dialog.dart';
import '../widgets/app_confirm_delete_dialog.dart';
import '../../../../core/storage/auth_storage.dart';
import '../../../../core/widgets/qbank_section_header.dart';
import '../../../../core/localization/app_strings.dart';
import 'totp_generator.dart';

export '../../data/model/auth_account.dart';

// ============================================================================
//  SCREEN
// ============================================================================

class AuthenticatorScreen extends StatefulWidget {
  const AuthenticatorScreen({super.key, this.auth});

  final EnrollmentAuth? auth;

  @override
  State<AuthenticatorScreen> createState() => _AuthenticatorScreenState();
}

class _AuthenticatorScreenState extends State<AuthenticatorScreen>
    with TickerProviderStateMixin, WidgetsBindingObserver {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final TextEditingController _searchController = TextEditingController();

  final Map<int, AnimationController> _clocks = {};

  late final EnrollmentAuth _auth;
  late final EnrollmentService _enrollment;

  String? _adminId;
  AccountStore? _store;

  final List<AuthAccount> _accounts = [];
  Map<String, String> _codes = {};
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

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _syncAllClocks();
  }

  AnimationController _clockFor(int period) {
    return _clocks.putIfAbsent(period, () {
      final clock = AnimationController(
        vsync: this,
        duration: Duration(seconds: period > 0 ? period : TotpGenerator.defaultPeriod),
      )..addStatusListener((status) {
        if (status == AnimationStatus.completed) _onClockCompleted(period);
      });
      clock.forward(from: _elapsedFraction(period));
      return clock;
    });
  }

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
        result[acc.id] = '------';
      }
    }
    return result;
  }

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
      stored = await store.load();
      final pending = await store.loadPending();
      for (final item in pending) {
        if (stored.isNotEmpty && !stored.any((a) =>
            a.credentialId == item.credentialId && a.secret == item.account.secret)) continue;
        if (!await _enrollment.isConfirmedCredential(item.credentialId, item.account)) continue;
        if ((await _auth.profile())?.adminId != profile.adminId ||
            !AuthStorage.isTransitionCurrent(generation)) break;
        stored = await store.promotePending(item.credentialId, item.account);
      }
    } catch (_) {
      if (!mounted) return;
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

  Future<void> _onAddAccount() async {
    final generation = AuthStorage.transitionGeneration;
    FocusScope.of(context).unfocus();

    final store = _store;
    final adminId = _adminId;
    if (store == null || adminId == null) {
      _showToast(AppStrings.of(context).text('sessionLoading'));
      return;
    }

    final existingSecrets =
    _accounts.map((a) => TotpGenerator.normalizeSecret(a.secret)).toSet();

    EnrolledKey? enrolled;
    final secret = await showDialog<String>(
      context: context,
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
            return null;
          } on EnrollmentException catch (e) {
            return e.userMessage;
          }
        },
      ),
    );

    final result = enrolled;
    if (secret == null || result == null || !mounted ||
        !AuthStorage.isTransitionCurrent(generation)) return;

    if (result.adminId != adminId) {
      _showToast(AppStrings.of(context).text('wrongAccount'));
      return;
    }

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

    if (acc.enrolled) {
      final outcome = await _disableOnServer(acc);
      if (outcome == null || !mounted || !AuthStorage.isTransitionCurrent(generation)) return;
    }

    try {
      final store = _store;
      if (store == null || store.adminId != acc.account ||
          (await _auth.profile())?.adminId != acc.account || !AuthStorage.isTransitionCurrent(generation)) return;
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
    HapticFeedback.lightImpact();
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
                physics: const AlwaysScrollableScrollPhysics(
                  parent: BouncingScrollPhysics(),
                ),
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
                    child: AccountTile(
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
                      onLongPress: () {
                        if (_openedId != null) {
                          setState(() => _openedId = null);
                          return;
                        }
                        HapticFeedback.mediumImpact();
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

  Widget _buildTopBar() => QBankSectionHeader(
    title: 'Authenticator',
    onMenu: () => _scaffoldKey.currentState?.openDrawer(),
    actionIcon: Icons.add_rounded,
    actionLabel: AppStrings.of(context).text('addAccount'),
    onAction: _onAddAccount,
  );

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
