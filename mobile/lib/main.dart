import 'package:flutter/material.dart';

import 'core/auth/auth_models.dart';
import 'core/models/pos_models.dart';
import 'core/sync/outbox_sync_controller.dart';
import 'core/theme/dukasync_theme.dart';
import 'features/auth/login_screen.dart';
import 'features/outbox/sync_queue_screen.dart';
import 'features/receipt/thermal_receipt_sheet.dart';
import 'features/register/pos_register_screen.dart';
import 'features/van_sales/van_route_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const DukaSyncMobileApp());
}

/// Root multi-tenant offline-first Flutter POS & Field Van-Sales Companion.
class DukaSyncMobileApp extends StatefulWidget {
  const DukaSyncMobileApp({super.key, this.controller});

  final OutboxSyncController? controller;

  @override
  State<DukaSyncMobileApp> createState() => _DukaSyncMobileAppState();
}

class _DukaSyncMobileAppState extends State<DukaSyncMobileApp> {
  late OutboxSyncController _controller;
  late bool _ownsController;
  bool _bootstrapping = false;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? OutboxSyncController();
    if (_ownsController) {
      _bootstrapping = true;
      _runBootstrap();
    } else {
      _controller.initialize();
    }
  }

  Future<void> _runBootstrap() async {
    await Future.wait<void>(<Future<void>>[
      _controller.initialize(),
      Future<void>.delayed(const Duration(milliseconds: 900)),
    ]);
    if (mounted) {
      setState(() => _bootstrapping = false);
    }
  }

  @override
  void didUpdateWidget(covariant DukaSyncMobileApp oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.controller != oldWidget.controller) {
      if (_ownsController) {
        _controller.dispose();
      }
      _ownsController = widget.controller == null;
      _controller = widget.controller ?? OutboxSyncController();
      _bootstrapping = false;
      _controller.initialize();
    }
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (BuildContext context, Widget? child) {
        return MaterialApp(
          title: 'DukaSync POS',
          debugShowCheckedModeBanner: false,
          themeMode: _controller.themeMode,
          theme: DukaSyncTheme.buildTheme(Brightness.light),
          darkTheme: DukaSyncTheme.buildTheme(Brightness.dark),
          home: _bootstrapping
              ? const _DukaSyncSplashScreen()
              : (!_controller.isAuthenticated
                  ? LoginScreen(controller: _controller)
                  : (_controller.currentUser?.role == 'ACCOUNTANT'
                      ? _AccountantWebOnlyScreen(controller: _controller)
                      : _DukaSyncShell(controller: _controller))),
        );
      },
    );
  }
}

class _DukaSyncSplashScreen extends StatelessWidget {
  const _DukaSyncSplashScreen();

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    return Scaffold(
      backgroundColor: tokens.canvas,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                width: 84,
                height: 84,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: tokens.brandPrimary,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: tokens.borderStrong, width: 3),
                  boxShadow: <BoxShadow>[
                    BoxShadow(
                      color: tokens.shadowHard,
                      offset: const Offset(5, 5),
                      blurRadius: 0,
                    ),
                  ],
                ),
                child: Text(
                  'DS',
                  style: DukaSyncTheme.displayLabel(
                    fontSize: 32,
                    color: tokens.onBrand,
                    letterSpacing: 1.5,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'DUKASYNC POS',
                style: DukaSyncTheme.displayLabel(
                  fontSize: 22,
                  color: tokens.textPrimary,
                  letterSpacing: 1.8,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'OFFLINE-FIRST RETAIL, VAN-SALES & KRA eTIMS',
                textAlign: TextAlign.center,
                style: DukaSyncTheme.monoTabular(
                  fontSize: 10,
                  fontWeight: FontWeight.w700,
                  color: tokens.textSecondary,
                ),
              ),
              const SizedBox(height: 22),
              SizedBox(
                width: 180,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: LinearProgressIndicator(
                    minHeight: 5,
                    backgroundColor: tokens.surfaceSubtle,
                    valueColor: AlwaysStoppedAnimation<Color>(tokens.brandPrimary),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                'HYDRATING LOCAL SQLITE LEDGER...',
                style: DukaSyncTheme.monoTabular(
                  fontSize: 9,
                  color: tokens.textMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DukaSyncShell extends StatefulWidget {
  const _DukaSyncShell({required this.controller});

  final OutboxSyncController controller;

  @override
  State<_DukaSyncShell> createState() => _DukaSyncShellState();
}

class _DukaSyncShellState extends State<_DukaSyncShell> {
  int _selectedIndex = 0;

  Future<void> _confirmLogout(BuildContext context) async {
    final int pending = widget.controller.pendingOutbox.length;
    if (pending == 0) {
      await widget.controller.logout();
      return;
    }

    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) {
        return AlertDialog(
          title: const Text('Unsynced Outbox Receipts'),
          content: Text(
            '$pending offline receipt(s) are still saved in SQLite for '
            '${widget.controller.organization?.name ?? 'this workspace'}. '
            'They remain preserved on device when signing out.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('CANCEL'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('SIGN OUT'),
            ),
          ],
        );
      },
    );

    if (confirmed == true) {
      await widget.controller.logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final int pendingCount = widget.controller.pendingOutbox.length;
    final List<BranchSummary> branches = widget.controller.branches;
    final List<String> branchCodes = branches.isEmpty
        ? <String>[widget.controller.branchCode]
        : branches.map((BranchSummary b) => b.code).toList();
    final String activeBranch = branchCodes.contains(widget.controller.branchCode)
        ? widget.controller.branchCode
        : branchCodes.first;

    final String orgLabel = widget.controller.organization?.name ?? 'DUKASYNC';
    final String userLabel = widget.controller.currentUser?.fullName ?? 'Operator';
    final String roleLabel = widget.controller.currentUser?.role ?? 'USER';
    final bool isBranchLocked = branchCodes.length <= 1 &&
        (widget.controller.currentUser?.assignedBranchCodes.length ?? 0) == 1;
    final bool showVanRoute = roleLabel != 'CASHIER';
    final int receiptsTabIndex = showVanRoute ? 3 : 2;
    final List<Widget> pages = <Widget>[
      PosRegisterScreen(
        controller: widget.controller,
        onReceiptIssued: () => setState(() => _selectedIndex = receiptsTabIndex),
      ),
      if (showVanRoute)
        VanRouteScreen(
          controller: widget.controller,
          onRingUpStop: (VanRouteStop stop) {
            widget.controller.queueCustomerPrefill(stop.dukaName);
            setState(() => _selectedIndex = 0);
          },
        ),
      SyncQueueScreen(controller: widget.controller),
      _ReceiptsTab(controller: widget.controller),
    ];
    final List<NavigationDestination> destinations = <NavigationDestination>[
      const NavigationDestination(
        icon: Icon(Icons.point_of_sale_outlined),
        selectedIcon: Icon(Icons.point_of_sale),
        label: 'REGISTER',
      ),
      if (showVanRoute)
        const NavigationDestination(
          icon: Icon(Icons.local_shipping_outlined),
          selectedIcon: Icon(Icons.local_shipping),
          label: 'VAN ROUTE',
        ),
      NavigationDestination(
        icon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.sync_problem_outlined),
        ),
        selectedIcon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.sync),
        ),
        label: 'OUTBOX',
      ),
      const NavigationDestination(
        icon: Icon(Icons.receipt_long_outlined),
        selectedIcon: Icon(Icons.receipt_long),
        label: 'RECEIPTS',
      ),
    ];
    final int safeIndex = _selectedIndex.clamp(0, pages.length - 1);

    return Scaffold(
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(92),
        child: Container(
          decoration: BoxDecoration(
            color: tokens.surface,
            border: Border(
              bottom: BorderSide(color: tokens.borderStrong, width: 1.5),
            ),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Container(
                        width: 10,
                        height: 22,
                        color: tokens.brandPrimary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'DUKASYNC POS',
                          overflow: TextOverflow.ellipsis,
                          style: DukaSyncTheme.displayLabel(
                            fontSize: 13,
                            color: tokens.textPrimary,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      if (isBranchLocked)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: tokens.surfaceSubtle,
                            border: Border.all(color: tokens.borderStrong, width: 1),
                            borderRadius: BorderRadius.circular(2),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              Icon(
                                Icons.lock_outline,
                                size: 11,
                                color: tokens.brandPrimary,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                activeBranch,
                                style: DukaSyncTheme.monoTabular(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: tokens.textPrimary,
                                ),
                              ),
                            ],
                          ),
                        )
                      else
                        DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            value: activeBranch,
                            isDense: true,
                            dropdownColor: tokens.surfaceElevated,
                            style: DukaSyncTheme.monoTabular(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: tokens.textPrimary,
                            ),
                            items: branchCodes.map((String code) {
                              return DropdownMenuItem<String>(
                                value: code,
                                child: Text(code),
                              );
                            }).toList(),
                            onChanged: (String? next) {
                              if (next != null) {
                                widget.controller.switchBranch(next);
                              }
                            },
                          ),
                        ),
                      const SizedBox(width: 6),
                      _KillSwitchPill(
                        isOffline: widget.controller.isOffline,
                        tokens: tokens,
                        onTap: widget.controller.toggleNetworkKillSwitch,
                      ),
                      const SizedBox(width: 6),
                      _ThemeModeRocker(
                        currentMode: widget.controller.themeMode,
                        tokens: tokens,
                        onChanged: widget.controller.setThemeMode,
                      ),
                      const SizedBox(width: 4),
                      IconButton(
                        onPressed: () => _confirmLogout(context),
                        icon: const Icon(Icons.logout, size: 17),
                        tooltip: 'Sign out',
                        visualDensity: VisualDensity.compact,
                        color: tokens.textSecondary,
                      ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      '$orgLabel • $userLabel ($roleLabel) • ${widget.controller.lastStatusMessage}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 10,
                        color: tokens.textMuted,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      body: IndexedStack(
        index: safeIndex,
        children: pages,
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(color: tokens.borderStrong, width: 1.5),
          ),
        ),
        child: NavigationBarTheme(
          data: NavigationBarThemeData(
            backgroundColor: tokens.surface,
            indicatorColor: tokens.brandSoft,
            iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((Set<WidgetState> states) {
              final bool selected = states.contains(WidgetState.selected);
              final bool isDark = Theme.of(context).brightness == Brightness.dark;
              return IconThemeData(
                color: selected
                    ? (isDark ? tokens.brandPrimary : tokens.onBrand)
                    : tokens.textSecondary,
              );
            }),
            labelTextStyle: WidgetStateProperty.resolveWith<TextStyle>((Set<WidgetState> states) {
              final bool selected = states.contains(WidgetState.selected);
              return DukaSyncTheme.displayLabel(
                fontSize: 10,
                color: selected ? tokens.textPrimary : tokens.textSecondary,
              );
            }),
          ),
          child: NavigationBar(
            selectedIndex: safeIndex,
            onDestinationSelected: (int index) =>
                setState(() => _selectedIndex = index.clamp(0, pages.length - 1)),
            destinations: destinations,
          ),
        ),
      ),
    );
  }
}

class _AccountantWebOnlyScreen extends StatelessWidget {
  const _AccountantWebOnlyScreen({required this.controller});

  final OutboxSyncController controller;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final String orgLabel = controller.organization?.name ?? 'DUKASYNC';
    final String userLabel = controller.currentUser?.fullName ?? 'Accountant';

    return Scaffold(
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(60),
        child: Container(
          decoration: BoxDecoration(
            color: tokens.surface,
            border: Border(
              bottom: BorderSide(color: tokens.borderStrong, width: 1.5),
            ),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Row(
                children: <Widget>[
                  Container(width: 10, height: 22, color: tokens.brandPrimary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'DUKASYNC POS',
                      overflow: TextOverflow.ellipsis,
                      style: DukaSyncTheme.displayLabel(
                        fontSize: 13,
                        color: tokens.textPrimary,
                      ),
                    ),
                  ),
                  _ThemeModeRocker(
                    currentMode: controller.themeMode,
                    tokens: tokens,
                    onChanged: controller.setThemeMode,
                  ),
                  const SizedBox(width: 4),
                  IconButton(
                    onPressed: () => controller.logout(),
                    icon: const Icon(Icons.logout, size: 17),
                    tooltip: 'Sign out',
                    visualDensity: VisualDensity.compact,
                    color: tokens.textSecondary,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: DukaSyncTheme.keycapDecoration(tokens),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: tokens.brandSecondarySoft,
                          border: Border.all(color: tokens.brandSecondary, width: 1.2),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Icon(
                          Icons.desktop_windows_outlined,
                          size: 20,
                          color: tokens.brandSecondary,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              'WEB FINANCE CONSOLE ONLY',
                              style: DukaSyncTheme.displayLabel(
                                fontSize: 14,
                                color: tokens.textPrimary,
                              ),
                            ),
                            Text(
                              '$orgLabel • $userLabel',
                              overflow: TextOverflow.ellipsis,
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                color: tokens.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Text(
                    'Accountant accounts are restricted to read-only finance and KRA eTIMS audit consoles on the Web app (/etims and /inventory). Mobile POS checkout and field van sales are disabled for this role.',
                    style: TextStyle(fontSize: 13, color: tokens.textSecondary, height: 1.4),
                  ),
                  const SizedBox(height: 18),
                  ElevatedButton.icon(
                    onPressed: () => controller.logout(),
                    icon: const Icon(Icons.logout, size: 16),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: tokens.brandPrimary,
                      foregroundColor: tokens.onBrand,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(4),
                        side: BorderSide(color: tokens.borderStrong, width: 1.5),
                      ),
                    ),
                    label: Text(
                      'SIGN OUT',
                      style: DukaSyncTheme.displayLabel(
                        fontSize: 12,
                        color: tokens.onBrand,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _KillSwitchPill extends StatelessWidget {
  const _KillSwitchPill({
    required this.isOffline,
    required this.tokens,
    required this.onTap,
  });

  final bool isOffline;
  final DukaSyncTokens tokens;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Color fg = isOffline ? tokens.offlineQueuedFg : tokens.etimsSignedFg;
    final Color bg = isOffline ? tokens.offlineQueuedBg : tokens.etimsSignedBg;

    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: bg,
          border: Border.all(color: fg, width: 1.5),
          borderRadius: BorderRadius.circular(2),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              isOffline ? Icons.wifi_off : Icons.wifi,
              size: 13,
              color: fg,
            ),
            const SizedBox(width: 4),
            Text(
              isOffline ? 'OFFLINE' : 'ONLINE',
              style: DukaSyncTheme.monoTabular(
                fontSize: 10,
                fontWeight: FontWeight.w800,
                color: fg,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ThemeModeRocker extends StatelessWidget {
  const _ThemeModeRocker({
    required this.currentMode,
    required this.tokens,
    required this.onChanged,
  });

  final ThemeMode currentMode;
  final DukaSyncTokens tokens;
  final ValueChanged<ThemeMode> onChanged;

  @override
  Widget build(BuildContext context) {
    final List<(ThemeMode, String)> options = <(ThemeMode, String)>[
      (ThemeMode.system, 'SYS'),
      (ThemeMode.light, 'LGT'),
      (ThemeMode.dark, 'DRK'),
    ];

    return Container(
      decoration: BoxDecoration(
        color: tokens.surfaceSubtle,
        border: Border.all(color: tokens.borderStrong, width: 1),
        borderRadius: BorderRadius.circular(2),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: options.map(((ThemeMode, String) item) {
          final bool active = item.$1 == currentMode;
          return InkWell(
            onTap: () => onChanged(item.$1),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
              color: active ? tokens.brandPrimary : Colors.transparent,
              child: Text(
                item.$2,
                style: DukaSyncTheme.monoTabular(
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  color: active ? tokens.onBrand : tokens.textSecondary,
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _ReceiptsTab extends StatelessWidget {
  const _ReceiptsTab({required this.controller});

  final OutboxSyncController controller;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final OfflineSaleRecord? active = controller.activeReceipt ??
        (controller.receipts.isNotEmpty ? controller.receipts.first : null);
    final branch = controller.activeBranchSummary;

    if (controller.receipts.isEmpty || active == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            'NO THERMAL RECEIPTS YET. RING UP ITEMS ON THE REGISTER TAB TO ISSUE A PROVISIONAL OR eTIMS-SIGNED TICKET.',
            textAlign: TextAlign.center,
            style: DukaSyncTheme.monoTabular(
              fontSize: 12,
              color: tokens.textMuted,
            ),
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(14),
      children: <Widget>[
        SizedBox(
          height: 36,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: controller.receipts.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (BuildContext context, int index) {
              final OfflineSaleRecord item = controller.receipts[index];
              final bool selected = item.clientTxId == active.clientTxId;
              return InkWell(
                onTap: () => controller.selectReceipt(item),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: selected ? tokens.brandPrimary : tokens.surface,
                    border: Border.all(color: tokens.borderStrong, width: 1.5),
                    borderRadius: BorderRadius.circular(2),
                  ),
                  child: Text(
                    item.provisionalReceiptNo,
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: selected ? tokens.onBrand : tokens.textPrimary,
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 14),
        ThermalReceiptSheet(
          receipt: active,
          organizationName: controller.organization?.name ?? 'DUKASYNC POS',
          branchName: branch?.name ?? '',
          kraPin: branch?.kraPin.isNotEmpty == true
              ? branch!.kraPin
              : (controller.organization?.kraPin ?? ''),
          mpesaTillNumber: branch?.mpesaTillNumber ?? '',
        ),
      ],
    );
  }
}
