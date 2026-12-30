import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:dukasync_mobile/core/auth/auth_models.dart';
import 'package:dukasync_mobile/core/sync/outbox_sync_controller.dart';
import 'package:dukasync_mobile/main.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    GoogleFonts.config.allowRuntimeFetching = false;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets('LoginScreen respects demoLoginEnabled flag (on vs off)',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final OutboxSyncController demoEnabledCtrl = OutboxSyncController(
      initialDemoLoginEnabled: true,
    );
    demoEnabledCtrl.toggleNetworkKillSwitch();

    await tester.pumpWidget(DukaSyncMobileApp(controller: demoEnabledCtrl));
    await tester.pumpAndSettle();

    expect(find.text('SIGN IN TO WORKSPACE'), findsOneWidget);
    expect(find.text('ENTER AS STORE MANAGER'), findsOneWidget);
    expect(find.text('ENTER AS OWNER'), findsOneWidget);
    expect(find.text('ENTER AS CASHIER'), findsOneWidget);
    expect(find.text('ENTER AS VAN SALES'), findsOneWidget);
    expect(find.text('ENTER AS ACCOUNTANT'), findsNothing);

    final OutboxSyncController demoHiddenCtrl = OutboxSyncController(
      initialDemoLoginEnabled: false,
    );
    demoHiddenCtrl.toggleNetworkKillSwitch();

    await tester.pumpWidget(DukaSyncMobileApp(controller: demoHiddenCtrl));
    await tester.pumpAndSettle();

    expect(find.text('SIGN IN TO WORKSPACE'), findsOneWidget);
    expect(find.text('ENTER AS STORE MANAGER'), findsNothing);
  });

  testWidgets('Offline POS register checkout queues receipt and switches theme',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final OutboxSyncController controller = OutboxSyncController(
      initialDemoLoginEnabled: true,
      initialUser: const AuthUser(
        id: 'user-1',
        email: 'manager@dukasync.example',
        fullName: 'Grace Mwangi',
        role: 'STORE_MANAGER',
        isEmailVerified: true,
      ),
      initialOrganization: const AuthOrganization(
        id: 'org-demo-1',
        name: 'Kiambu Builders Hardware',
        slug: 'kiambu-builders-hardware',
        kraPin: 'P051900202K',
        isDemo: true,
      ),
      initialBranches: const <BranchSummary>[
        BranchSummary(
          id: 'branch-1',
          code: 'MAIN-01',
          name: 'Kiambu Main Depot',
          branchType: 'RETAIL_DEPOT',
          kraPin: 'P051900202K',
          mpesaTillNumber: '851200',
        ),
        BranchSummary(
          id: 'branch-2',
          code: 'VAN-KBZ419T',
          name: 'Field Van KBZ 419T',
          branchType: 'MOBILE_VAN',
          kraPin: 'P051900202K',
          mpesaTillNumber: '800100',
        ),
      ],
      initialTerminals: const <TerminalSummary>[
        TerminalSummary(
          terminalCode: 'POS-MOB-01',
          branchCode: 'MAIN-01',
          devicePlatform: 'FLUTTER_TABLET',
        ),
      ],
    );
    controller.toggleNetworkKillSwitch();

    await tester.pumpWidget(DukaSyncMobileApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.text('DUKASYNC POS'), findsOneWidget);
    expect(find.text('Simba Cement 32.5R 50KG Bag'), findsOneWidget);
    expect(controller.themeMode, ThemeMode.system);

    await tester.tap(find.text('DRK'));
    await tester.pumpAndSettle();
    expect(controller.themeMode, ThemeMode.dark);

    await tester.tap(find.text('Simba Cement 32.5R 50KG Bag'));
    await tester.pumpAndSettle();
    expect(controller.cart.length, 1);

    await tester.tap(find.text('COMPLETE OFFLINE SALE (SQLITE WAL)'));
    await tester.pumpAndSettle();

    expect(controller.pendingOutbox.length, 1);
    expect(find.text('PROVISIONAL OFFLINE'), findsOneWidget);
    expect(find.text('KIAMBU MAIN DEPOT'), findsOneWidget);
  });
}
