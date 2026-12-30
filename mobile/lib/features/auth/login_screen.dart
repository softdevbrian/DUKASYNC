import 'package:flutter/material.dart';

import '../../core/sync/outbox_sync_controller.dart';
import '../../core/theme/dukasync_theme.dart';
import 'signup_screen.dart';

/// Multi-tenant login screen with conditional Demo Sandbox card controlled by Django settings.
class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.controller,
  });

  final OutboxSyncController controller;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  bool _obscurePassword = true;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submitLogin() async {
    await widget.controller.loginWithEmail(
      _emailController.text,
      _passwordController.text,
    );
  }

  void _openSignup({String? initialVerifyEmail}) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext _) => SignupScreen(
          controller: widget.controller,
          initialVerifyEmail: initialVerifyEmail,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final bool showDemo = widget.controller.demoLoginEnabled;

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
                      'DUKASYNC MOBILE POS',
                      overflow: TextOverflow.ellipsis,
                      style: DukaSyncTheme.displayLabel(
                        fontSize: 13,
                        color: tokens.textPrimary,
                      ),
                    ),
                  ),
                  _ThemeRockerCompact(
                    currentMode: widget.controller.themeMode,
                    tokens: tokens,
                    onChanged: widget.controller.setThemeMode,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      body: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints constraints) {
          final bool wide = constraints.maxWidth >= 780 && showDemo;
          final Widget loginCard = _buildLoginCard(tokens);
          final Widget demoCard = _buildDemoCard(tokens);

          return Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: wide ? 920 : 460),
                child: wide
                    ? Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(flex: 6, child: loginCard),
                          const SizedBox(width: 16),
                          Expanded(flex: 5, child: demoCard),
                        ],
                      )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          loginCard,
                          if (showDemo) ...<Widget>[
                            const SizedBox(height: 16),
                            demoCard,
                          ],
                        ],
                      ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildLoginCard(DukaSyncTokens tokens) {
    final String? err = widget.controller.authErrorMessage;
    final String? pendingVerify = widget.controller.pendingVerifyEmail;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: DukaSyncTheme.keycapDecoration(tokens),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            'SIGN IN TO WORKSPACE',
            style: DukaSyncTheme.displayLabel(
              fontSize: 15,
              color: tokens.textPrimary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Access your store SKUs, van route manifest, and org-isolated SQLite outbox.',
            style: TextStyle(fontSize: 12, color: tokens.textSecondary),
          ),
          if (err != null) ...<Widget>[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: tokens.statusVoidBg,
                border: Border.all(color: tokens.statusVoidFg, width: 1),
                borderRadius: BorderRadius.circular(3),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    err,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: tokens.statusVoidFg,
                    ),
                  ),
                  if (pendingVerify != null) ...<Widget>[
                    const SizedBox(height: 6),
                    TextButton(
                      onPressed: () => _openSignup(initialVerifyEmail: pendingVerify),
                      child: Text(
                        'ENTER 6-DIGIT BREVO OTP CODE ->',
                        style: DukaSyncTheme.monoTabular(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: tokens.brandSecondary,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 14),
          TextField(
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            style: TextStyle(fontSize: 13, color: tokens.textPrimary),
            decoration: InputDecoration(
              labelText: 'Work Email',
              hintText: 'owner@yourduka.co.ke',
              isDense: true,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(3)),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _passwordController,
            obscureText: _obscurePassword,
            style: TextStyle(fontSize: 13, color: tokens.textPrimary),
            decoration: InputDecoration(
              labelText: 'Password',
              isDense: true,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(3)),
              suffixIcon: IconButton(
                icon: Icon(
                  _obscurePassword ? Icons.visibility_off : Icons.visibility,
                  size: 18,
                ),
                onPressed: () =>
                    setState(() => _obscurePassword = !_obscurePassword),
              ),
            ),
          ),
          const SizedBox(height: 14),
          ElevatedButton(
            onPressed: widget.controller.isAuthBusy ? null : _submitLogin,
            style: ElevatedButton.styleFrom(
              backgroundColor: tokens.brandPrimary,
              foregroundColor: tokens.onBrand,
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(4),
                side: BorderSide(color: tokens.borderStrong, width: 1.5),
              ),
            ),
            child: Text(
              widget.controller.isAuthBusy
                  ? 'SIGNING IN...'
                  : 'SIGN IN TO POS',
              style: DukaSyncTheme.displayLabel(
                fontSize: 12,
                color: tokens.onBrand,
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: widget.controller.isAuthBusy ? null : () => _openSignup(),
            style: OutlinedButton.styleFrom(
              foregroundColor: tokens.textPrimary,
              side: BorderSide(color: tokens.borderStrong, width: 1.2),
              padding: const EdgeInsets.symmetric(vertical: 12),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(4),
              ),
            ),
            child: Text(
              'REGISTER NEW BUSINESS WORKSPACE',
              style: DukaSyncTheme.displayLabel(
                fontSize: 11,
                color: tokens.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDemoCard(DukaSyncTokens tokens) {
    final List<({String persona, String label, String subtitle, bool primary})>
        fallbackPersonas =
        const <({String persona, String label, String subtitle, bool primary})>[
      (
        persona: 'owner',
        label: 'ENTER AS OWNER',
        subtitle: 'Samuel Kariuki • All branches • 4 tabs',
        primary: true,
      ),
      (
        persona: 'manager',
        label: 'ENTER AS STORE MANAGER',
        subtitle: 'Grace Mwangi • All branches • 4 tabs',
        primary: true,
      ),
      (
        persona: 'cashier',
        label: 'ENTER AS CASHIER',
        subtitle: 'Mercy Wanjiku • MAIN-01 • 3 tabs',
        primary: false,
      ),
      (
        persona: 'van_sales',
        label: 'ENTER AS VAN SALES',
        subtitle: 'Peter Njoroge • VAN-KBZ419T • 4 tabs',
        primary: false,
      ),
    ];

    final Iterable<({String persona, String label, String subtitle, bool primary})>
        mobilePersonas = widget.controller.demoPersonas.isNotEmpty
            ? widget.controller.demoPersonas
                .where((p) => p.persona != 'accountant' && p.role != 'ACCOUNTANT')
                .map((p) {
                  final String cleanBtn =
                      'ENTER AS ${p.persona.replaceAll('_', ' ').toUpperCase()}';
                  final String tabsNote =
                      p.role == 'CASHIER' ? 'MAIN-01 • 3 tabs' : (p.role == 'VAN_SALES' ? 'VAN-KBZ419T • 4 tabs' : 'All branches • 4 tabs');
                  return (
                    persona: p.persona,
                    label: cleanBtn,
                    subtitle: '${p.role} • $tabsNote',
                    primary: p.persona == 'owner' || p.persona == 'manager',
                  );
                })
            : fallbackPersonas;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: DukaSyncTheme.keycapDecoration(
        tokens,
        fillColor: tokens.surfaceElevated,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            'DEMO SANDBOX ENABLED',
            style: DukaSyncTheme.monoTabular(
              fontSize: 10,
              fontWeight: FontWeight.w700,
              color: tokens.brandPrimary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            'KIAMBU BUILDERS HARDWARE & VAN KBZ 419T',
            style: DukaSyncTheme.displayLabel(
              fontSize: 14,
              color: tokens.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Explore the multi-branch depot, van route & eTIMS receipts across mobile roles. (Accountant is Web-only.)',
            style: TextStyle(fontSize: 12, color: tokens.textSecondary),
          ),
          const SizedBox(height: 14),
          ...mobilePersonas.map((entry) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  if (entry.primary)
                    ElevatedButton(
                      onPressed: widget.controller.isAuthBusy
                          ? null
                          : () => widget.controller.loginDemo(persona: entry.persona),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: tokens.brandPrimary,
                        foregroundColor: tokens.onBrand,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(4),
                          side: BorderSide(color: tokens.borderStrong, width: 1.5),
                        ),
                      ),
                      child: Column(
                        children: <Widget>[
                          Text(
                            entry.label,
                            style: DukaSyncTheme.displayLabel(
                              fontSize: 11,
                              color: tokens.onBrand,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            entry.subtitle,
                            style: DukaSyncTheme.monoTabular(
                              fontSize: 9,
                              color: tokens.onBrand.withValues(alpha: 0.8),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    OutlinedButton(
                      onPressed: widget.controller.isAuthBusy
                          ? null
                          : () => widget.controller.loginDemo(persona: entry.persona),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: tokens.textPrimary,
                        side: BorderSide(color: tokens.borderStrong, width: 1.2),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                      child: Column(
                        children: <Widget>[
                          Text(
                            entry.label,
                            style: DukaSyncTheme.displayLabel(
                              fontSize: 11,
                              color: tokens.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            entry.subtitle,
                            style: DukaSyncTheme.monoTabular(
                              fontSize: 9,
                              color: tokens.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }
}

class _ThemeRockerCompact extends StatelessWidget {
  const _ThemeRockerCompact({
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
