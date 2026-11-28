import 'package:flutter/material.dart';
import '../../../../core/auth/supabase_auth_service.dart';
import '../../../../core/theme/color_schemes.dart';

class HodLocationRadiusScreen extends StatefulWidget {
  const HodLocationRadiusScreen({super.key});

  @override
  State<HodLocationRadiusScreen> createState() =>
      _HodLocationRadiusScreenState();
}

class _HodLocationRadiusScreenState extends State<HodLocationRadiusScreen> {
  static const String _smvmchId = 'c0000000-0000-0000-0000-000000000000';

  final _reasonController = TextEditingController();
  double _radiusMeters = 150.0;
  bool _isLoading = true;
  bool _isSaving = false;
  String _locationName =
      'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)';
  String _address = 'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107';
  double _latitude = 11.9213856;
  double _longitude = 79.6282350;

  final List<double> _presets = [50, 100, 150, 200, 300, 500, 1000];

  @override
  void initState() {
    super.initState();
    _loadCurrentLocation();
  }

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadCurrentLocation() async {
    try {
      final client = SupabaseAuthService().client;
      if (client != null) {
        final res = await client
            .from('internship_locations')
            .select()
            .eq('id', _smvmchId)
            .maybeSingle();

        if (res != null && mounted) {
          setState(() {
            _locationName = res['location_name'] ?? _locationName;
            _address = res['address'] ?? _address;
            _latitude = (res['latitude'] as num?)?.toDouble() ?? _latitude;
            _longitude = (res['longitude'] as num?)?.toDouble() ?? _longitude;
            _radiusMeters =
                ((res['geofence_radius_meters'] as num?)?.toDouble() ?? 150.0)
                    .clamp(50.0, 1000.0);
          });
        }
      }
    } catch (e) {
      debugPrint('[HodLocationRadiusScreen] Load location note: $e');
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  Future<void> _saveRadius() async {
    final reason = _reasonController.text.trim();
    if (reason.length < 5) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please enter a short reason (at least 5 characters).'),
        ),
      );
      return;
    }

    setState(() => _isSaving = true);
    try {
      final client = SupabaseAuthService().client;
      if (client != null) {
        await client.from('internship_locations').update({
          'geofence_radius_meters': _radiusMeters.round(),
          'updated_at': DateTime.now().toIso8601String(),
        }).eq('id', _smvmchId);
      }

      if (!mounted) return;
      _reasonController.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
              'Geofence radius updated to ${_radiusMeters.round()} meters.'),
          backgroundColor: PulseColors.primary,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Updated locally (${_radiusMeters.round()}m). Sync note: $e'),
        ),
      );
    } finally {
      if (mounted) {
        setState(() => _isSaving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text(
          'Location & Radius',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Location Card
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: PulseColors.surfaceContainerLowest,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: PulseColors.outlineVariant),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(Icons.location_on_outlined,
                                color: PulseColors.primary, size: 20),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _locationName,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: PulseColors.onSurface,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _address,
                          style: const TextStyle(
                            fontSize: 12,
                            color: PulseColors.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: PulseColors.surfaceContainerLow,
                            borderRadius: BorderRadius.circular(8),
                            border:
                                Border.all(color: PulseColors.outlineVariant),
                          ),
                          child: Text(
                            'GPS: ${_latitude.toStringAsFixed(6)}, ${_longitude.toStringAsFixed(6)}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: PulseColors.onSurface,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 20),

                  // Radius Adjustment Card
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: PulseColors.surfaceContainerLowest,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: PulseColors.outlineVariant),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text(
                              'Geofence Radius',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 12, vertical: 6),
                              decoration: BoxDecoration(
                                color: PulseColors.primaryFixed,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                '${_radiusMeters.round()} meters',
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: PulseColors.primary,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Slider(
                          value: _radiusMeters,
                          min: 50,
                          max: 1000,
                          divisions: 19,
                          activeColor: PulseColors.primary,
                          label: '${_radiusMeters.round()}m',
                          onChanged: (v) => setState(() => _radiusMeters = v),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: _presets.map((preset) {
                            final selected = _radiusMeters.round() == preset.round();
                            return ChoiceChip(
                              label: Text('${preset.round()}m'),
                              selected: selected,
                              selectedColor: PulseColors.primary,
                              labelStyle: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: selected
                                    ? Colors.white
                                    : PulseColors.onSurface,
                              ),
                              onSelected: (_) =>
                                  setState(() => _radiusMeters = preset),
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 16),
                        TextField(
                          controller: _reasonController,
                          maxLines: 2,
                          decoration: const InputDecoration(
                            labelText: 'Reason for radius change *',
                            hintText:
                                'e.g., Adjusted boundary for hospital campus coverage',
                          ),
                        ),
                        const SizedBox(height: 18),
                        FilledButton.icon(
                          onPressed: _isSaving ? null : _saveRadius,
                          icon: const Icon(Icons.save_outlined),
                          label: Text(_isSaving
                              ? 'Saving...'
                              : 'Save Radius (${_radiusMeters.round()}m)'),
                          style: FilledButton.styleFrom(
                            backgroundColor: PulseColors.primary,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
