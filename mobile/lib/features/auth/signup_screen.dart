import 'package:flutter/material.dart';

import '../../core/sync/outbox_sync_controller.dart';
import '../../core/theme/dukasync_theme.dart';

/// Business registration & 6-digit Brevo email OTP verification flow.
class SignupScreen extends StatefulWidget {
  const SignupScreen({
    super.key,
    required this.controller,
    this.initialVerifyEmail,
  });

  final OutboxSyncController controller;
  final String? initialVerifyEmail;

  @override
  State<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends State<SignupScreen> {
  final TextEditingController _fullNameController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();
  final TextEditingController _businessController = TextEditingController();
  final TextEditingController _branchController =
      TextEditingController(text: 'Main Store');
  final TextEditingController _kraController = TextEditingController();
  final TextEditingController _otpController = TextEditingController();

  bool _awaitingOtp = false;
  bool _seedStarterCatalog = false;

  @override
  void initState() {
    super.initState();
    if (widget.initialVerifyEmail != null &&
        widget.initialVerifyEmail!.isNotEmpty) {
      _emailController.text = widget.initialVerifyEmail!;
      _awaitingOtp = true;
    }
  }

  @override
  void dispose() {
    _fullNameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _businessController.dispose();
    _branchController.dispose();
    _kraController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _submitRegister() async {
    final bool ok = await widget.controller.registerBusiness(
      fullName: _fullNameController.text,
      email: _emailController.text,
      password: _passwordController.text,
      businessName: _businessController.text,
      kraPin: _kraController.text,
      branchName: _branchController.text,
      seedStarterCatalog: _seedStarterCatalog,
    );
    if (ok && mounted) {
      setState(() => _awaitingOtp = true);
    }
  }

  Future<void> _submitOtp() async {
    final bool ok = await widget.controller.verifyEmailOtp(
      _emailController.text,
      _otpController.text,
    );
    if (ok && mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;

    return AnimatedBuilder(
      animation: widget.controller,
      builder: (BuildContext context, Widget? child) {
        final String? err = widget.controller.authErrorMessage;

        return Scaffold(
          appBar: AppBar(
            title: Text(
              _awaitingOtp ? 'VERIFY BREVO OTP' : 'CREATE BUSINESS WORKSPACE',
              style: DukaSyncTheme.displayLabel(
                fontSize: 13,
                color: tokens.textPrimary,
              ),
            ),
            backgroundColor: tokens.surface,
            foregroundColor: tokens.textPrimary,
            elevation: 0,
          ),
          body: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 460),
                child: Container(
                  padding: const EdgeInsets.all(18),
                  decoration: DukaSyncTheme.keycapDecoration(tokens),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      if (err != null) ...<Widget>[
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: tokens.statusVoidBg,
                            border: Border.all(
                              color: tokens.statusVoidFg,
                              width: 1,
                            ),
                            borderRadius: BorderRadius.circular(3),
                          ),
                          child: Text(
                            err,
                            style: TextStyle(
                              fontSize: 12,
                              color: tokens.statusVoidFg,
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      if (!_awaitingOtp) ...<Widget>[
                        TextField(
                          controller: _fullNameController,
                          decoration: const InputDecoration(
                            labelText: 'Owner Full Name',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _emailController,
                          keyboardType: TextInputType.emailAddress,
                          decoration: const InputDecoration(
                            labelText: 'Work Email',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _passwordController,
                          obscureText: true,
                          decoration: const InputDecoration(
                            labelText: 'Password (min 8 chars)',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _businessController,
                          decoration: const InputDecoration(
                            labelText: 'Business / Duka Name',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _branchController,
                          decoration: const InputDecoration(
                            labelText: 'Main Branch Name',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _kraController,
                          decoration: const InputDecoration(
                            labelText: 'KRA PIN (Optional)',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        CheckboxListTile(
                          value: _seedStarterCatalog,
                          onChanged: (bool? v) => setState(
                            () => _seedStarterCatalog = v ?? false,
                          ),
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: Text(
                            'Optional: Load 5 sample hardware SKUs',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: tokens.textPrimary,
                            ),
                          ),
                          subtitle: Text(
                            'Leave unchecked to start with an empty inventory.',
                            style: TextStyle(
                              fontSize: 11,
                              color: tokens.textSecondary,
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        ElevatedButton(
                          onPressed: widget.controller.isAuthBusy
                              ? null
                              : _submitRegister,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: tokens.brandPrimary,
                            foregroundColor: tokens.onBrand,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(4),
                              side: BorderSide(
                                color: tokens.borderStrong,
                                width: 1.5,
                              ),
                            ),
                          ),
                          child: Text(
                            widget.controller.isAuthBusy
                                ? 'PROVISIONING TENANT...'
                                : 'CREATE WORKSPACE & SEND OTP',
                            style: DukaSyncTheme.displayLabel(
                              fontSize: 12,
                              color: tokens.onBrand,
                            ),
                          ),
                        ),
                      ] else ...<Widget>[
                        Text(
                          'Enter the 6-digit verification code emailed to ${_emailController.text.trim()}:',
                          style: TextStyle(
                            fontSize: 12,
                            color: tokens.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _otpController,
                          maxLength: 6,
                          keyboardType: TextInputType.number,
                          textAlign: TextAlign.center,
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: tokens.textPrimary,
                          ),
                          decoration: const InputDecoration(
                            labelText: '6-Digit Brevo OTP',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 12),
                        ElevatedButton(
                          onPressed:
                              widget.controller.isAuthBusy ? null : _submitOtp,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: tokens.brandPrimary,
                            foregroundColor: tokens.onBrand,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(4),
                              side: BorderSide(
                                color: tokens.borderStrong,
                                width: 1.5,
                              ),
                            ),
                          ),
                          child: Text(
                            widget.controller.isAuthBusy
                                ? 'VERIFYING...'
                                : 'VERIFY OTP & OPEN POS',
                            style: DukaSyncTheme.displayLabel(
                              fontSize: 12,
                              color: tokens.onBrand,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
