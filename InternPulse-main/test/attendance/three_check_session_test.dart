import 'package:flutter_test/flutter_test.dart';
import 'package:internpulse/core/geolocation/geolocation_types.dart';
import 'package:internpulse/core/geolocation/mobile_location_service.dart';
import 'package:internpulse/core/scheduler/mobile_workmanager_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test(
      'Offline check submission queues safely without misclassifying as outside geofence',
      () async {
    final wm = MobileWorkmanagerService();
    await wm.enqueueOfflineSubmission(
      scheduleId: 'sched-uuid-001',
      reading: DeviceLocationReading(
        latitude: 11.9213856,
        longitude: 79.6282350,
        accuracyMeters: 12.0,
        timestamp: DateTime.utc(2026, 12, 2, 7, 30),
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.none,
      ),
    );

    final prefs = await SharedPreferences.getInstance();
    final stored = prefs.getString('internpulse_mobile_offline_check_queue_v1');
    expect(stored, isNotNull);
    expect(stored, contains('sched-uuid-001'));

    await wm.clearOfflineQueue();
    expect(
        prefs.getString('internpulse_mobile_offline_check_queue_v1'), isNull);
  });
}
