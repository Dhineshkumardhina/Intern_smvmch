// Academic Classification Constants for Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)

class DepartmentInfo {
  final String code;
  final String name;
  final String shortName;
  final String? id;
  final String status;

  const DepartmentInfo({
    required this.code,
    required this.name,
    required this.shortName,
    this.id,
    this.status = 'active',
  });
}

class AcademicConstants {
  AcademicConstants._();

  static const String collegeName =
      'Sri Manakula Vinayagar Medical College & Hospital';
  static const String collegeCode = 'SMVMCH';
  static const String collegeId = 'smvmch_puducherry_main';
  static const String canonicalInstitutionUuid =
      'a0000000-0000-0000-0000-000000000001';

  static const List<String> academicYears = [
    '1st Year',
    '2nd Year',
    '3rd Year',
    '4th Year',
    'CRMI / Intern',
  ];

  static const List<String> studentBatches = [
    '2026-2027 (Batch A)',
    '2026-2027 (Batch B)',
    '2025-2026',
    '2024-2025',
    '2023-2024',
  ];

  /// Departments are dynamically configured by the HOD in Neon (`public.departments`).
  /// No hardcoded engineering departments exist in SMVMCH Medical College Edition.
  static const List<DepartmentInfo> departments = [];

  static List<String> get departmentCodes =>
      departments.map((d) => d.code).toList();

  static DepartmentInfo? getDepartmentByCode(String code) {
    final normalized = code.trim().toUpperCase();
    for (final d in departments) {
      if (d.code == normalized) return d;
    }
    return null;
  }
}
