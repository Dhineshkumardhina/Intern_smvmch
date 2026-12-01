import 'package:flutter/foundation.dart';
import '../core/auth/neon_auth_service.dart';
import '../core/constants/academic_constants.dart';

/// Dynamic Neon repository for HOD-configured SMVMCH departments.
class NeonDepartmentRepository {
  NeonDepartmentRepository._();

  static Future<List<DepartmentInfo>> fetchDepartments({
    bool activeOnly = true,
  }) async {
    final client = NeonAuthService().client;
    if (client == null) return [];

    try {
      // Unauthenticated public registration fallback via SECURITY DEFINER RPC
      if (client.auth.currentSession == null) {
        final res = await client.rpc(
          'get_public_registration_departments',
          params: {
            'p_institution_id': AcademicConstants.canonicalInstitutionUuid
          },
        );
        if (res is List) {
          return res
              .map((row) {
                final m = Map<String, dynamic>.from(row as Map);
                final code = (m['code'] ?? '').toString().trim().toUpperCase();
                final name = (m['name'] ?? code).toString().trim();
                return DepartmentInfo(
                  id: m['id']?.toString(),
                  code: code,
                  name: name,
                  shortName: code,
                );
              })
              .where((d) => d.code.isNotEmpty)
              .toList();
        }
        return [];
      }

      var query = client.from('departments').select('id, code, name, status');
      if (activeOnly) {
        query = query.eq('status', 'active');
      }
      final res = await query.order('code', ascending: true);
      return (res as List<dynamic>)
          .map((row) {
            final m = Map<String, dynamic>.from(row as Map);
            final code = (m['code'] ?? '').toString().trim().toUpperCase();
            final name = (m['name'] ?? code).toString().trim();
            return DepartmentInfo(
              id: m['id']?.toString(),
              code: code,
              name: name,
              shortName: code,
              status: (m['status'] ?? 'active').toString(),
            );
          })
          .where((d) => d.code.isNotEmpty)
          .toList();
    } catch (e) {
      debugPrint('[NeonDepartmentRepository] Fetch departments note: $e');
      return [];
    }
  }

  static Future<DepartmentInfo> saveDepartment({
    required String code,
    required String name,
    String? description,
    String? contactEmail,
    int maxCapacity = 120,
  }) async {
    final client = NeonAuthService().client;
    if (client == null) {
      throw Exception('Backend client is not initialized.');
    }
    final normCode =
        code.trim().toUpperCase().replaceAll(RegExp(r'[^A-Z0-9_-]'), '');
    final normName = name.trim();
    if (normCode.length < 2) {
      throw Exception('Department code must be at least 2 characters.');
    }
    if (normName.length < 2) {
      throw Exception('Department name must be at least 2 characters.');
    }

    final payload = {
      'institution_id': AcademicConstants.canonicalInstitutionUuid,
      'code': normCode,
      'name': normName,
      'status': 'active',
      'max_student_capacity': maxCapacity,
      if (contactEmail != null && contactEmail.trim().isNotEmpty)
        'contact_email': contactEmail.trim(),
      if (description != null && description.trim().isNotEmpty)
        'description': description.trim(),
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    };

    final existing = await client
        .from('departments')
        .select('id')
        .eq('institution_id', AcademicConstants.canonicalInstitutionUuid)
        .eq('code', normCode)
        .maybeSingle();

    final Map<String, dynamic> row;
    if (existing != null) {
      row = await client
          .from('departments')
          .update(payload)
          .eq('id', existing['id'])
          .select()
          .single();
    } else {
      row = await client.from('departments').insert(payload).select().single();
    }

    return DepartmentInfo(
      id: row['id']?.toString(),
      code: (row['code'] ?? normCode).toString().toUpperCase(),
      name: (row['name'] ?? normName).toString(),
      shortName: (row['code'] ?? normCode).toString().toUpperCase(),
      status: (row['status'] ?? 'active').toString(),
    );
  }

  static Future<void> toggleDepartmentStatus(
      String code, String nextStatus) async {
    final client = NeonAuthService().client;
    if (client == null) return;
    await client
        .from('departments')
        .update({
          'status': nextStatus,
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        })
        .eq('code', code.trim().toUpperCase())
        .eq('institution_id', AcademicConstants.canonicalInstitutionUuid);
  }

  static Future<void> deleteDepartment(String code) async {
    final client = NeonAuthService().client;
    if (client == null) return;
    await client
        .from('departments')
        .delete()
        .eq('code', code.trim().toUpperCase())
        .eq('institution_id', AcademicConstants.canonicalInstitutionUuid);
  }
}
