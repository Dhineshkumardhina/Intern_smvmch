import 'package:flutter/material.dart';
import '../../core/auth/neon_auth_service.dart';
import '../../core/theme/color_schemes.dart';

/// Mandatory first-login password rotation dialog for temporary credentials.
class ForcePasswordChangeDialog extends StatefulWidget {
  final String email;

  const ForcePasswordChangeDialog({super.key, required this.email});

  static Future<bool> enforceIfRequired(BuildContext context) async {
    final user = NeonAuthService().cachedProfile;
    if (user == null || !user.mustChangePassword) return true;
    final changed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => ForcePasswordChangeDialog(email: user.email),
    );
    return changed == true;
  }

  @override
  State<ForcePasswordChangeDialog> createState() =>
      _ForcePasswordChangeDialogState();
}

class _ForcePasswordChangeDialogState extends State<ForcePasswordChangeDialog> {
  final _formKey = GlobalKey<FormState>();
  final _newPassCtrl = TextEditingController();
  final _confirmPassCtrl = TextEditingController();
  bool _obscure = true;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _newPassCtrl.dispose();
    _confirmPassCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await NeonAuthService().completeRequiredPasswordChange(_newPassCtrl.text);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      child: AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.security_rounded, color: PulseColors.primary),
            SizedBox(width: 8),
            Expanded(child: Text('Password Change Required')),
          ],
        ),
        content: SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Account (${widget.email}) signed in with temporary credentials. Set a private permanent password (minimum 8 characters, letters and numbers) to continue.',
                  style: const TextStyle(
                      fontSize: 12, color: PulseColors.onSurfaceVariant),
                ),
                const SizedBox(height: 14),
                if (_error != null) ...[
                  Text(_error!,
                      style: const TextStyle(
                          color: PulseColors.error, fontSize: 12)),
                  const SizedBox(height: 10),
                ],
                TextFormField(
                  controller: _newPassCtrl,
                  obscureText: _obscure,
                  decoration: InputDecoration(
                    labelText: 'New Permanent Password',
                    suffixIcon: IconButton(
                      icon: Icon(_obscure
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    ),
                  ),
                  validator: (val) {
                    if (val == null || val.length < 8) {
                      return 'Minimum 8 characters required';
                    }
                    if (!RegExp(r'[A-Za-z]').hasMatch(val) ||
                        !RegExp(r'[0-9]').hasMatch(val)) {
                      return 'Include both letters and numbers';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _confirmPassCtrl,
                  obscureText: _obscure,
                  decoration: const InputDecoration(
                    labelText: 'Confirm Password',
                  ),
                  validator: (val) => val != _newPassCtrl.text
                      ? 'Passwords do not match'
                      : null,
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: _saving
                ? null
                : () async {
                    await NeonAuthService().signOut();
                    if (context.mounted) Navigator.of(context).pop(false);
                  },
            child: const Text('Sign Out'),
          ),
          FilledButton(
            onPressed: _saving ? null : _submit,
            child: Text(_saving ? 'Saving...' : 'Save Password'),
          ),
        ],
      ),
    );
  }
}
