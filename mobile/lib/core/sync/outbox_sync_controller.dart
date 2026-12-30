import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../auth/auth_models.dart';
import '../database/local_pos_store.dart';
import '../models/pos_models.dart';

class OutboxSyncController extends ChangeNotifier {
  OutboxSyncController({
    this.apiBaseUrl = const String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: 'http://10.0.2.2:8000/api/v1',
    ),
    bool? initialDemoLoginEnabled,
    AuthUser? initialUser,
    AuthOrganization? initialOrganization,
    List<BranchSummary>? initialBranches,
    List<TerminalSummary>? initialTerminals,
  })  : _demoLoginEnabled = initialDemoLoginEnabled ?? false,
        _currentUser = initialUser,
        _organization = initialOrganization,
        _branches = initialBranches ?? <BranchSummary>[],
        _terminals = initialTerminals ?? <TerminalSummary>[] {
    if (_branches.isNotEmpty) {
      _branchCode = _branches.first.code;
    }
  }

  final String apiBaseUrl;

  static const String _themePrefKey = 'dukasync_mobile_theme_mode';
  static const String _accessPrefKey = 'dukasync_mobile_access';
  static const String _refreshPrefKey = 'dukasync_mobile_refresh';
  static const String _sessionPrefKey = 'dukasync_mobile_session';

  ThemeMode _themeMode = ThemeMode.system;
  String? _accessToken;
  String? _refreshToken;
  AuthUser? _currentUser;
  AuthOrganization? _organization;
  List<BranchSummary> _branches = <BranchSummary>[];
  List<TerminalSummary> _terminals = <TerminalSummary>[];
  bool _demoLoginEnabled = false;
  List<DemoPersona> _demoPersonas = <DemoPersona>[];

  bool _isAuthBusy = false;
  String? _authErrorMessage;
  String? _pendingVerifyEmail;

  String _branchCode = '';
  bool _isOffline = false;
  bool _isSyncing = false;
  String _selectedCategory = 'ALL';
  String _lastStatusMessage = 'Sign in to hydrate your workspace SQLite ledger.';

  List<PosProduct> _products = <PosProduct>[];
  final List<CartLine> _cart = <CartLine>[];
  List<OfflineSaleRecord> _receipts = <OfflineSaleRecord>[];
  OfflineSaleRecord? _activeReceipt;
  String? _prefillCustomerName;

  List<VanRouteStop> _vanStops = const <VanRouteStop>[
    VanRouteStop(
      stopCode: 'STOP-01',
      dukaName: 'Kamiti Corner Builders',
      town: 'Kiambu Road',
      status: 'DELIVERED_OFFLINE',
      orderSummary: '6x Portland Cement 32.5R + 2x Emulsion Paint 4L',
      amountKsh: 7500.00,
      paymentMode: 'MPESA_OFFLINE_TILL',
    ),
    VanRouteStop(
      stopCode: 'STOP-02',
      dukaName: 'Gatundu Timber & Hardware',
      town: 'Gatundu Town',
      status: 'PENDING',
      orderSummary: '5x Portland Cement 32.5R + 10x PPR Pipe 20mm',
      amountKsh: 7550.00,
      paymentMode: 'CASH',
    ),
    VanRouteStop(
      stopCode: 'STOP-03',
      dukaName: 'Juja Farm Agro-Hardware',
      town: 'Juja Farm',
      status: 'PENDING',
      orderSummary: '1x Chloride Exide 100Ah Solar Battery',
      amountKsh: 18500.00,
      paymentMode: 'DUKA_CREDIT_TAB',
    ),
  ];

  ThemeMode get themeMode => _themeMode;
  bool get isAuthenticated => _currentUser != null && _organization != null;
  AuthUser? get currentUser => _currentUser;
  AuthOrganization? get organization => _organization;
  List<BranchSummary> get branches => List.unmodifiable(_branches);
  List<TerminalSummary> get terminals => List.unmodifiable(_terminals);
  bool get demoLoginEnabled => _demoLoginEnabled;
  List<DemoPersona> get demoPersonas => List.unmodifiable(_demoPersonas);
  bool get isAuthBusy => _isAuthBusy;
  String? get authErrorMessage => _authErrorMessage;
  String? get pendingVerifyEmail => _pendingVerifyEmail;

  String get branchCode =>
      _branchCode.isNotEmpty ? _branchCode : (_branches.isNotEmpty ? _branches.first.code : 'MAIN-01');

  BranchSummary? get activeBranchSummary {
    final String active = branchCode;
    final int idx = _branches.indexWhere((BranchSummary b) => b.code == active);
    return idx != -1 ? _branches[idx] : (_branches.isNotEmpty ? _branches.first : null);
  }

  String? get prefillCustomerName => _prefillCustomerName;

  void queueCustomerPrefill(String name) {
    _prefillCustomerName = name;
    notifyListeners();
  }

  void clearCustomerPrefill() {
    _prefillCustomerName = null;
  }

  String get terminalCode {
    final String active = branchCode;
    final int idx = _terminals.indexWhere((TerminalSummary t) => t.branchCode == active);
    if (idx != -1) {
      return _terminals[idx].terminalCode;
    }
    return active == 'VAN-KBZ419T' ? 'VAN-POS-01' : 'POS-01';
  }

  bool get isOffline => _isOffline;
  bool get isSyncing => _isSyncing;
  String get selectedCategory => _selectedCategory;
  String get lastStatusMessage => _lastStatusMessage;
  List<PosProduct> get products => _products;
  List<CartLine> get cart => List.unmodifiable(_cart);
  List<OfflineSaleRecord> get receipts => List.unmodifiable(_receipts);
  OfflineSaleRecord? get activeReceipt => _activeReceipt;
  List<VanRouteStop> get vanStops => List.unmodifiable(_vanStops);

  List<OfflineSaleRecord> get pendingOutbox =>
      _receipts.where((OfflineSaleRecord r) => !r.isSynced).toList();

  int get outboxPayloadBytes {
    final String jsonStr =
        jsonEncode(pendingOutbox.map((OfflineSaleRecord e) => e.toOutboxPayload()).toList());
    return utf8.encode(jsonStr).length;
  }

  double get cartGrandTotal =>
      _cart.fold<double>(0.0, (double sum, CartLine line) => sum + line.lineTotalKsh);

  double get cartSubtotalNet =>
      _cart.fold<double>(0.0, (double sum, CartLine line) => sum + line.lineNetKsh);

  double get cartTotalVat =>
      _cart.fold<double>(0.0, (double sum, CartLine line) => sum + line.lineVatKsh);

  Future<void> initialize() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? savedTheme = prefs.getString(_themePrefKey);
      if (savedTheme == 'light') {
        _themeMode = ThemeMode.light;
      } else if (savedTheme == 'dark') {
        _themeMode = ThemeMode.dark;
      } else {
        _themeMode = ThemeMode.system;
      }

      if (!isAuthenticated) {
        final String? savedAccess = prefs.getString(_accessPrefKey);
        final String? savedRefresh = prefs.getString(_refreshPrefKey);
        final String? savedSession = prefs.getString(_sessionPrefKey);
        if (savedAccess != null && savedSession != null) {
          final Map<String, dynamic> decoded =
              jsonDecode(savedSession) as Map<String, dynamic>;
          _accessToken = savedAccess;
          _refreshToken = savedRefresh;
          _applySessionSnapshot(decoded);
        }
      }
    } catch (_) {
      _themeMode = ThemeMode.system;
    }

    if (!_isOffline) {
      await fetchAuthConfig();
    }

    if (isAuthenticated) {
      await loadBranchWorkspace(branchCode);
    } else {
      notifyListeners();
    }
  }

  void _applySessionSnapshot(Map<String, dynamic> data) {
    _currentUser = AuthUser.fromJson(
      Map<String, dynamic>.from(data['user'] as Map),
    );
    _organization = AuthOrganization.fromJson(
      Map<String, dynamic>.from(data['organization'] as Map),
    );
    _branches = ((data['branches'] as List<dynamic>?) ?? <dynamic>[])
        .map((dynamic e) => BranchSummary.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    _terminals = ((data['terminals'] as List<dynamic>?) ?? <dynamic>[])
        .map((dynamic e) => TerminalSummary.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    if (data.containsKey('demo_login_enabled')) {
      _demoLoginEnabled = (data['demo_login_enabled'] as bool?) ?? false;
    }
    if (_branches.isNotEmpty &&
        !_branches.any((BranchSummary b) => b.code == _branchCode)) {
      _branchCode = _branches.first.code;
    }
  }

  Future<void> _saveAuthSession(Map<String, dynamic> payload) async {
    _accessToken = payload['access'] as String?;
    _refreshToken = payload['refresh'] as String?;
    _applySessionSnapshot(payload);
    _authErrorMessage = null;
    _pendingVerifyEmail = null;

    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (_accessToken != null) {
        await prefs.setString(_accessPrefKey, _accessToken!);
      }
      if (_refreshToken != null) {
        await prefs.setString(_refreshPrefKey, _refreshToken!);
      }
      await prefs.setString(
        _sessionPrefKey,
        jsonEncode(<String, dynamic>{
          'user': _currentUser?.toJson(),
          'organization': _organization?.toJson(),
          'branches': _branches.map((BranchSummary b) => b.toJson()).toList(),
          'terminals': _terminals.map((TerminalSummary t) => t.toJson()).toList(),
          'demo_login_enabled': _demoLoginEnabled,
        }),
      );
    } catch (_) {}

    await loadBranchWorkspace(branchCode);
  }

  Future<void> fetchAuthConfig() async {
    try {
      final http.Response res = await http
          .get(Uri.parse('$apiBaseUrl/auth/config/'))
          .timeout(const Duration(seconds: 3));
      if (res.statusCode == 200) {
        final Map<String, dynamic> data =
            jsonDecode(res.body) as Map<String, dynamic>;
        _demoLoginEnabled = (data['demo_login_enabled'] as bool?) ?? false;
        _demoPersonas = ((data['demo_personas'] as List<dynamic>?) ?? <dynamic>[])
            .map((dynamic e) => DemoPersona.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<bool> loginWithEmail(String email, String password) async {
    _isAuthBusy = true;
    _authErrorMessage = null;
    _pendingVerifyEmail = null;
    notifyListeners();

    try {
      final http.Response res = await http
          .post(
            Uri.parse('$apiBaseUrl/auth/login/'),
            headers: const <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(<String, String>{
              'email': email.trim(),
              'password': password,
            }),
          )
          .timeout(const Duration(seconds: 8));

      final Map<String, dynamic> body =
          jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200) {
        await _saveAuthSession(body);
        return true;
      }

      if (body['code'] == 'EMAIL_NOT_VERIFIED') {
        _pendingVerifyEmail = (body['email'] ?? email.trim()) as String;
      }
      _authErrorMessage = (body['detail'] ?? 'Invalid email or password.') as String;
      return false;
    } catch (_) {
      _authErrorMessage = 'Unable to reach DukaSync Django server at $apiBaseUrl.';
      return false;
    } finally {
      _isAuthBusy = false;
      notifyListeners();
    }
  }

  Future<bool> loginDemo({String persona = 'manager'}) async {
    if (!_demoLoginEnabled) {
      _authErrorMessage = 'Demo login is disabled by Django settings.';
      notifyListeners();
      return false;
    }

    _isAuthBusy = true;
    _authErrorMessage = null;
    notifyListeners();

    try {
      final http.Response res = await http
          .post(
            Uri.parse('$apiBaseUrl/auth/demo-login/'),
            headers: const <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(<String, String>{'persona': persona}),
          )
          .timeout(const Duration(seconds: 8));
      final Map<String, dynamic> body =
          jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200) {
        await _saveAuthSession(body);
        return true;
      }
      _authErrorMessage = (body['detail'] ?? 'Demo login rejected.') as String;
      return false;
    } catch (_) {
      _authErrorMessage = 'Unable to reach Django demo login endpoint.';
      return false;
    } finally {
      _isAuthBusy = false;
      notifyListeners();
    }
  }

  Future<bool> registerBusiness({
    required String fullName,
    required String email,
    required String password,
    required String businessName,
    String kraPin = '',
    String branchName = 'Main Store',
    bool seedStarterCatalog = false,
  }) async {
    _isAuthBusy = true;
    _authErrorMessage = null;
    notifyListeners();

    try {
      final http.Response res = await http
          .post(
            Uri.parse('$apiBaseUrl/auth/register/'),
            headers: const <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(<String, dynamic>{
              'full_name': fullName.trim(),
              'email': email.trim(),
              'password': password,
              'business_name': businessName.trim(),
              'kra_pin': kraPin.trim(),
              'branch_name': branchName.trim().isEmpty ? 'Main Store' : branchName.trim(),
              'seed_starter_catalog': seedStarterCatalog,
            }),
          )
          .timeout(const Duration(seconds: 12));
      final Map<String, dynamic> body =
          jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 201) {
        _pendingVerifyEmail = email.trim().toLowerCase();
        return true;
      }
      _authErrorMessage = _extractErrorDetail(body, 'Registration failed.');
      return false;
    } catch (_) {
      _authErrorMessage = 'Unable to reach registration server.';
      return false;
    } finally {
      _isAuthBusy = false;
      notifyListeners();
    }
  }

  Future<bool> verifyEmailOtp(String email, String code) async {
    _isAuthBusy = true;
    _authErrorMessage = null;
    notifyListeners();

    try {
      final http.Response res = await http
          .post(
            Uri.parse('$apiBaseUrl/auth/verify-email/'),
            headers: const <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(<String, String>{
              'email': email.trim(),
              'code': code.trim(),
            }),
          )
          .timeout(const Duration(seconds: 8));
      final Map<String, dynamic> body =
          jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200) {
        await _saveAuthSession(body);
        return true;
      }
      _authErrorMessage = _extractErrorDetail(body, 'Invalid verification code.');
      return false;
    } catch (_) {
      _authErrorMessage = 'Unable to verify OTP code.';
      return false;
    } finally {
      _isAuthBusy = false;
      notifyListeners();
    }
  }

  String _extractErrorDetail(Map<String, dynamic> body, String fallback) {
    if (body['detail'] is String) return body['detail'] as String;
    for (final dynamic value in body.values) {
      if (value is List && value.isNotEmpty) return value.first.toString();
      if (value is String) return value;
    }
    return fallback;
  }

  Future<void> logout() async {
    _accessToken = null;
    _refreshToken = null;
    _currentUser = null;
    _organization = null;
    _branches = <BranchSummary>[];
    _terminals = <TerminalSummary>[];
    _products = <PosProduct>[];
    _cart.clear();
    _receipts = <OfflineSaleRecord>[];
    _activeReceipt = null;
    _branchCode = '';
    _authErrorMessage = null;
    _lastStatusMessage = 'Signed out.';

    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove(_accessPrefKey);
      await prefs.remove(_refreshPrefKey);
      await prefs.remove(_sessionPrefKey);
    } catch (_) {}

    notifyListeners();
  }

  Map<String, String> _authHeaders() {
    final Map<String, String> headers = <String, String>{
      'Content-Type': 'application/json',
    };
    if (_accessToken != null && _accessToken!.isNotEmpty) {
      headers['Authorization'] = 'Bearer $_accessToken';
    }
    return headers;
  }

  Future<bool> _refreshAccessToken() async {
    if (_refreshToken == null || _refreshToken!.isEmpty) return false;
    try {
      final http.Response res = await http
          .post(
            Uri.parse('$apiBaseUrl/auth/token/refresh/'),
            headers: const <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(<String, String>{'refresh': _refreshToken!}),
          )
          .timeout(const Duration(seconds: 5));
      if (res.statusCode == 200) {
        final Map<String, dynamic> data =
            jsonDecode(res.body) as Map<String, dynamic>;
        _accessToken = data['access'] as String?;
        if (data['refresh'] is String) {
          _refreshToken = data['refresh'] as String;
        }
        try {
          final SharedPreferences prefs = await SharedPreferences.getInstance();
          if (_accessToken != null) await prefs.setString(_accessPrefKey, _accessToken!);
          if (_refreshToken != null) await prefs.setString(_refreshPrefKey, _refreshToken!);
        } catch (_) {}
        return _accessToken != null;
      }
    } catch (_) {}
    return false;
  }

  Future<http.Response> _authorizedGet(Uri uri) async {
    http.Response res = await http
        .get(uri, headers: _authHeaders())
        .timeout(const Duration(seconds: 4));
    if (res.statusCode == 401 && await _refreshAccessToken()) {
      res = await http
          .get(uri, headers: _authHeaders())
          .timeout(const Duration(seconds: 4));
    }
    return res;
  }

  Future<http.Response> _authorizedPost(Uri uri, String body) async {
    http.Response res = await http
        .post(uri, headers: _authHeaders(), body: body)
        .timeout(const Duration(seconds: 6));
    if (res.statusCode == 401 && await _refreshAccessToken()) {
      res = await http
          .post(uri, headers: _authHeaders(), body: body)
          .timeout(const Duration(seconds: 6));
    }
    return res;
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    _themeMode = mode;
    notifyListeners();
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String value = switch (mode) {
        ThemeMode.light => 'light',
        ThemeMode.dark => 'dark',
        ThemeMode.system => 'system',
      };
      await prefs.setString(_themePrefKey, value);
    } catch (_) {}
  }

  void toggleNetworkKillSwitch() {
    _isOffline = !_isOffline;
    _lastStatusMessage = _isOffline
        ? 'OFFLINE MODE ACTIVE — Writing sales to org-scoped SQLite outbox.'
        : 'ONLINE MODE RESTORED — Ready to sync SQLite outbox to Django.';
    notifyListeners();
  }

  void setCategory(String category) {
    _selectedCategory = category;
    notifyListeners();
  }

  void selectReceipt(OfflineSaleRecord? receipt) {
    _activeReceipt = receipt;
    notifyListeners();
  }

  Future<void> switchBranch(String nextBranch) async {
    if (_branches.isNotEmpty &&
        !_branches.any((BranchSummary b) => b.code == nextBranch)) {
      return;
    }
    _branchCode = nextBranch;
    _cart.clear();
    _activeReceipt = null;
    await loadBranchWorkspace(nextBranch);
  }

  Future<void> loadBranchWorkspace(String targetBranch) async {
    final AuthOrganization? org = _organization;
    if (org == null || targetBranch.isEmpty) {
      return;
    }

    if (!_isOffline && _accessToken != null) {
      try {
        final Uri uri = Uri.parse(
          '$apiBaseUrl/catalog/bootstrap/?branch=${Uri.encodeComponent(targetBranch)}',
        );
        final http.Response res = await _authorizedGet(uri);
        if (res.statusCode == 200) {
          final Map<String, dynamic> body =
              jsonDecode(res.body) as Map<String, dynamic>;
          final List<PosProduct> list = (body['products'] as List<dynamic>)
              .map((dynamic e) =>
                  PosProduct.fromJson(Map<String, dynamic>.from(e as Map)))
              .toList();
          await LocalPosStore.instance.saveCatalog(org.id, targetBranch, list);
          _products = list;

          // Pull committed receipts from Django so Web & other-terminal sales appear on mobile.
          try {
            final Uri salesUri = Uri.parse(
              '$apiBaseUrl/sales/?branch=${Uri.encodeComponent(targetBranch)}',
            );
            final http.Response salesRes = await _authorizedGet(salesUri);
            if (salesRes.statusCode == 200) {
              final Map<String, dynamic> salesBody =
                  jsonDecode(salesRes.body) as Map<String, dynamic>;
              final List<dynamic> serverResults =
                  (salesBody['results'] as List<dynamic>?) ?? <dynamic>[];
              for (final dynamic raw in serverResults) {
                final OfflineSaleRecord serverSale = OfflineSaleRecord.fromApiJson(
                  Map<String, dynamic>.from(raw as Map),
                );
                if (serverSale.clientTxId.isNotEmpty) {
                  await LocalPosStore.instance.upsertSale(org.id, serverSale);
                }
              }
            }
          } catch (_) {
            // Keep existing local SQLite receipts if sales endpoint is temporarily unavailable.
          }

          _receipts = await LocalPosStore.instance.loadSales(org.id, targetBranch);
          _syncActiveReceiptSelection();
          _lastStatusMessage =
              'Hydrated ${list.length} SKUs & ${_receipts.length} receipt(s) from ${org.name}.';
          notifyListeners();
          return;
        }
      } catch (_) {
        // Fallback smoothly to org-scoped SQLite cache
      }
    }

    List<PosProduct> cached =
        await LocalPosStore.instance.loadCatalog(org.id, targetBranch);
    if (cached.isEmpty && org.isDemo) {
      cached = _seedOfflineDemoFallbackCatalog(targetBranch);
      await LocalPosStore.instance.saveCatalog(org.id, targetBranch, cached);
    }
    _products = cached;
    _receipts = await LocalPosStore.instance.loadSales(org.id, targetBranch);
    _syncActiveReceiptSelection();
    _lastStatusMessage =
        'Loaded ${cached.length} SKUs from ${org.name} SQLite store.';
    notifyListeners();
  }

  void _syncActiveReceiptSelection() {
    if (_receipts.isEmpty) {
      _activeReceipt = null;
      return;
    }
    final bool stillPresent = _activeReceipt != null &&
        _receipts.any((OfflineSaleRecord r) => r.clientTxId == _activeReceipt!.clientTxId);
    if (!stillPresent) {
      _activeReceipt = _receipts.first;
    }
  }

  void addToCart(PosProduct product) {
    _activeReceipt = null;
    final int idx = _cart.indexWhere((CartLine c) => c.product.sku == product.sku);
    if (idx == -1) {
      _cart.add(CartLine(product: product, quantity: 1));
    } else {
      final CartLine current = _cart[idx];
      _cart[idx] =
          CartLine(product: current.product, quantity: current.quantity + 1);
    }
    notifyListeners();
  }

  void updateCartQty(String sku, int delta) {
    final int idx = _cart.indexWhere((CartLine c) => c.product.sku == sku);
    if (idx == -1) return;
    final int nextQty = _cart[idx].quantity + delta;
    if (nextQty <= 0) {
      _cart.removeAt(idx);
    } else {
      _cart[idx] = CartLine(product: _cart[idx].product, quantity: nextQty);
    }
    notifyListeners();
  }

  void clearCart() {
    _cart.clear();
    notifyListeners();
  }

  String generateUuidV7() {
    final int ms = DateTime.now().millisecondsSinceEpoch;
    final Random rng = Random.secure();
    final List<int> bytes = List<int>.generate(16, (_) => rng.nextInt(256));
    bytes[0] = (ms >> 40) & 0xff;
    bytes[1] = (ms >> 32) & 0xff;
    bytes[2] = (ms >> 24) & 0xff;
    bytes[3] = (ms >> 16) & 0xff;
    bytes[4] = (ms >> 8) & 0xff;
    bytes[5] = ms & 0xff;
    bytes[6] = (bytes[6] & 0x0f) | 0x70;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final String hex =
        bytes.map((int b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20, 32)}';
  }

  Future<OfflineSaleRecord?> completeSale({
    String paymentMethod = 'CASH',
    String mpesaCode = '',
    String customerName = 'Walk-In Customer',
  }) async {
    final AuthOrganization? org = _organization;
    if (_cart.isEmpty || org == null) return null;

    final String activeBranch = branchCode;
    final String txId = generateUuidV7();
    final String shortCode = txId.substring(txId.length - 5).toUpperCase();
    final String prefix = activeBranch.split('-').first;
    final String receiptNo = 'PROV-$prefix-$shortCode';
    final String nowIso = DateTime.now().toUtc().toIso8601String();

    final List<OfflineSaleLine> saleLines = _cart.map((CartLine line) {
      return OfflineSaleLine(
        sku: line.product.sku,
        productName: line.product.name,
        taxCategory: line.product.taxCategory,
        quantity: line.quantity,
        unitPriceKsh: line.product.retailPriceKsh,
        lineNetKsh: line.lineNetKsh,
        lineVatKsh: line.lineVatKsh,
        lineTotalKsh: line.lineTotalKsh,
        expectedLocalStockBefore: line.product.quantityOnHand,
      );
    }).toList();

    final OfflineSaleRecord record = OfflineSaleRecord(
      clientTxId: txId,
      provisionalReceiptNo: receiptNo,
      branchCode: activeBranch,
      terminalCode: terminalCode,
      cashierName: _currentUser?.fullName ?? 'Counter Cashier',
      customerName: customerName,
      paymentMethod: paymentMethod,
      mpesaReceiptCode: mpesaCode,
      subtotalNetKsh: double.parse(cartSubtotalNet.toStringAsFixed(2)),
      totalVatKsh: double.parse(cartTotalVat.toStringAsFixed(2)),
      grandTotalKsh: double.parse(cartGrandTotal.toStringAsFixed(2)),
      etimsStatus: 'OFFLINE_QUEUED',
      etimsCuSerial: '',
      etimsCuInvoiceNo: '',
      etimsSignatureHash: '',
      etimsQrPayload: '',
      clientCreatedAt: nowIso,
      isSynced: false,
      items: saleLines,
    );

    final Map<String, int> qtyMap = <String, int>{
      for (final CartLine l in _cart) l.product.sku: l.quantity,
    };
    _products = _products.map((PosProduct p) {
      final int delta = qtyMap[p.sku] ?? 0;
      if (delta == 0) return p;
      return p.copyWith(quantityOnHand: p.quantityOnHand - delta);
    }).toList();

    await LocalPosStore.instance.saveCatalog(org.id, activeBranch, _products);
    await LocalPosStore.instance.upsertSale(org.id, record);

    _receipts = await LocalPosStore.instance.loadSales(org.id, activeBranch);
    _activeReceipt = record;
    _cart.clear();
    _lastStatusMessage =
        'Issued provisional receipt $receiptNo (${formatKsh(record.grandTotalKsh)}) -> SQLite outbox.';
    notifyListeners();

    if (!_isOffline && _accessToken != null) {
      await flushOutboxToServer();
    }
    return _activeReceipt;
  }

  Future<void> flushOutboxToServer() async {
    final AuthOrganization? org = _organization;
    if (_isOffline || _isSyncing || org == null) return;
    final List<OfflineSaleRecord> pending = pendingOutbox;
    if (pending.isEmpty) {
      _lastStatusMessage = 'SQLite outbox is empty.';
      notifyListeners();
      return;
    }

    _isSyncing = true;
    notifyListeners();

    try {
      final String activeBranch = branchCode;
      final Uri uri = Uri.parse('$apiBaseUrl/sync/outbox/');
      final http.Response response = await _authorizedPost(
        uri,
        jsonEncode(<String, dynamic>{
          'branch_code': activeBranch,
          'terminal_code': terminalCode,
          'transactions':
              pending.map((OfflineSaleRecord e) => e.toOutboxPayload()).toList(),
        }),
      );

      if (response.statusCode == 200) {
        final Map<String, dynamic> data =
            jsonDecode(response.body) as Map<String, dynamic>;
        final List<dynamic> syncedSales = data['sales'] as List<dynamic>;
        for (final dynamic raw in syncedSales) {
          final Map<String, dynamic> s = Map<String, dynamic>.from(raw as Map);
          final OfflineSaleRecord existing = _receipts.firstWhere(
            (OfflineSaleRecord r) => r.clientTxId == s['client_tx_id'],
            orElse: () => pending.first,
          );
          final OfflineSaleRecord updated = OfflineSaleRecord(
            clientTxId: s['client_tx_id'] as String,
            provisionalReceiptNo: s['provisional_receipt_no'] as String,
            branchCode: s['branch_code'] as String,
            terminalCode: s['terminal_code'] as String,
            cashierName: s['cashier_name'] as String,
            customerName: s['customer_name'] as String,
            paymentMethod: s['payment_method'] as String,
            mpesaReceiptCode: (s['mpesa_receipt_code'] ?? '') as String,
            subtotalNetKsh: (s['subtotal_net_ksh'] as num).toDouble(),
            totalVatKsh: (s['total_vat_ksh'] as num).toDouble(),
            grandTotalKsh: (s['grand_total_ksh'] as num).toDouble(),
            etimsStatus: s['etims_status'] as String,
            etimsCuSerial: (s['etims_cu_serial'] ?? '') as String,
            etimsCuInvoiceNo: (s['etims_cu_invoice_no'] ?? '') as String,
            etimsSignatureHash: (s['etims_signature_hash'] ?? '') as String,
            etimsQrPayload: (s['etims_qr_payload'] ?? '') as String,
            clientCreatedAt: s['client_created_at'] as String,
            isSynced: true,
            items: existing.items,
          );
          await LocalPosStore.instance.upsertSale(org.id, updated);
          if (_activeReceipt?.clientTxId == updated.clientTxId) {
            _activeReceipt = updated;
          }
        }
        _receipts = await LocalPosStore.instance.loadSales(org.id, activeBranch);
        final Map<String, dynamic> batch =
            data['batch'] as Map<String, dynamic>;
        _lastStatusMessage =
            'Synced ${batch['newly_committed_count']} receipt(s) -> eTIMS SIGNED (${batch['processing_ms']}ms).';
      } else {
        _lastStatusMessage =
            'Sync HTTP ${response.statusCode}: queued safely in SQLite.';
      }
    } catch (_) {
      _lastStatusMessage =
          'Django unreachable — sales remain safe in local SQLite outbox.';
    } finally {
      _isSyncing = false;
      notifyListeners();
    }
  }

  void completeVanStop(String stopCode, {bool logDamageReturn = false}) {
    _vanStops = _vanStops.map((VanRouteStop stop) {
      if (stop.stopCode != stopCode) return stop;
      return stop.copyWith(
        status: logDamageReturn ? 'RETURN_LOGGED' : 'DELIVERED_OFFLINE',
      );
    }).toList();
    _lastStatusMessage = logDamageReturn
        ? 'Logged offline return/damage note at $stopCode.'
        : 'Recorded offline van delivery at $stopCode.';
    notifyListeners();
  }

  List<PosProduct> _seedOfflineDemoFallbackCatalog(String branch) {
    final bool isVan = branch == 'VAN-KBZ419T';
    return <PosProduct>[
      PosProduct(
        id: '1',
        sku: 'SKU-CEM-001',
        barcode: '6161100010011',
        name: 'Simba Cement 32.5R 50KG Bag',
        categoryCode: 'CEMENT',
        categoryAccentHex: '#F59E0B',
        unitOfMeasure: 'BAG',
        taxCategory: 'A',
        taxRatePercent: 16.0,
        retailPriceKsh: 750.0,
        wholesalePriceKsh: 710.0,
        reorderThreshold: 20,
        quantityOnHand: isVan ? 15 : 48,
        inventoryVersion: 1,
      ),
      PosProduct(
        id: '2',
        sku: 'SKU-PNT-001',
        barcode: '6161100020010',
        name: 'Crown Vinyl Matt Brilliant White 4L',
        categoryCode: 'PAINT',
        categoryAccentHex: '#2563EB',
        unitOfMeasure: 'TIN',
        taxCategory: 'A',
        taxRatePercent: 16.0,
        retailPriceKsh: 1500.0,
        wholesalePriceKsh: 1390.0,
        reorderThreshold: 10,
        quantityOnHand: isVan ? 8 : 22,
        inventoryVersion: 1,
      ),
      PosProduct(
        id: '3',
        sku: 'SKU-ELC-001',
        barcode: '6161100030019',
        name: 'East African Cables 2.5mm Twin & Earth (90m)',
        categoryCode: 'ELECTRICAL',
        categoryAccentHex: '#16A34A',
        unitOfMeasure: 'ROLL',
        taxCategory: 'A',
        taxRatePercent: 16.0,
        retailPriceKsh: 9200.0,
        wholesalePriceKsh: 8750.0,
        reorderThreshold: 5,
        quantityOnHand: isVan ? 2 : 3,
        inventoryVersion: 1,
      ),
      PosProduct(
        id: '4',
        sku: 'SKU-SOL-001',
        barcode: '6161100030033',
        name: 'Chloride Exide 100Ah Solar Battery',
        categoryCode: 'ELECTRICAL',
        categoryAccentHex: '#16A34A',
        unitOfMeasure: 'PC',
        taxCategory: 'Z',
        taxRatePercent: 0.0,
        retailPriceKsh: 18500.0,
        wholesalePriceKsh: 17400.0,
        reorderThreshold: 3,
        quantityOnHand: isVan ? 2 : 6,
        inventoryVersion: 1,
      ),
      PosProduct(
        id: '5',
        sku: 'SKU-PLM-001',
        barcode: '6161100040018',
        name: 'Metro Plastics PPR Pipe 20mm PN20 (4m)',
        categoryCode: 'PLUMBING',
        categoryAccentHex: '#0284C7',
        unitOfMeasure: 'PC',
        taxCategory: 'A',
        taxRatePercent: 16.0,
        retailPriceKsh: 380.0,
        wholesalePriceKsh: 340.0,
        reorderThreshold: 25,
        quantityOnHand: isVan ? 30 : 110,
        inventoryVersion: 1,
      ),
      PosProduct(
        id: '6',
        sku: 'SKU-STL-001',
        barcode: '6161100050017',
        name: 'Devki Deformed Steel Bar Y12 (12m)',
        categoryCode: 'STEEL',
        categoryAccentHex: '#DC2626',
        unitOfMeasure: 'BAR',
        taxCategory: 'A',
        taxRatePercent: 16.0,
        retailPriceKsh: 1350.0,
        wholesalePriceKsh: 1280.0,
        reorderThreshold: 25,
        quantityOnHand: isVan ? 0 : 90,
        inventoryVersion: 1,
      ),
    ];
  }
}
