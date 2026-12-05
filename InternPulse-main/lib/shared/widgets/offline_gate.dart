import 'dart:async';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/neon_config.dart';
import '../screens/offline_screen.dart';

class OfflineGate extends StatefulWidget {
  final Widget child;

  const OfflineGate({super.key, required this.child});

  @override
  State<OfflineGate> createState() => _OfflineGateState();
}

class _OfflineGateState extends State<OfflineGate> with WidgetsBindingObserver {
  bool _isOffline = false;
  Timer? _timer;

  bool get _isTestEnv =>
      !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (!_isTestEnv) {
      unawaited(_checkConnectivity());
      _timer = Timer.periodic(
        const Duration(seconds: 10),
        (_) => unawaited(_checkConnectivity()),
      );
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_isTestEnv) {
      unawaited(_checkConnectivity());
    }
  }

  Future<bool> _checkConnectivity() async {
    if (_isTestEnv) return true;
    bool online = false;

    try {
      final base = NeonConfig.apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
      final res = await http
          .get(Uri.parse('$base/livez'))
          .timeout(const Duration(seconds: 4));
      if (res.statusCode >= 200 && res.statusCode < 500) {
        online = true;
      }
    } catch (_) {
      // Fall back to DNS reachability check in case API is starting up
      if (!kIsWeb) {
        try {
          final result = await InternetAddress.lookup('example.com')
              .timeout(const Duration(seconds: 4));
          online = result.isNotEmpty && result.first.rawAddress.isNotEmpty;
        } catch (_) {
          online = false;
        }
      }
    }

    if (mounted && _isOffline != !online) {
      setState(() => _isOffline = !online);
    }
    return online;
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        if (_isOffline)
          Positioned.fill(
            child: OfflineScreen(onRetry: _checkConnectivity),
          ),
      ],
    );
  }
}
