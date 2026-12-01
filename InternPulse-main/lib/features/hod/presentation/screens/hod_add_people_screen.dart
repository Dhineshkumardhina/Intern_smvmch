import 'package:flutter/material.dart';
import '../../../../core/auth/neon_auth_service.dart';
import '../../../../core/constants/academic_constants.dart';
import '../../../../core/constants/status_constants.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../repositories/neon_department_repository.dart';

class HodAddPeopleScreen extends StatefulWidget {
  final List<Map<String, dynamic>> existingMentors;
  final List<Map<String, dynamic>> existingStudents;
  final List<DepartmentInfo> availableDepartments;
  final ValueChanged<Map<String, dynamic>>? onMentorAdded;
  final ValueChanged<String>? onMentorDeleted;
  final ValueChanged<Map<String, dynamic>>? onStudentAdded;
  final ValueChanged<String>? onStudentDeleted;

  const HodAddPeopleScreen({
    super.key,
    this.existingMentors = const [],
    this.existingStudents = const [],
    this.availableDepartments = const [],
    this.onMentorAdded,
    this.onMentorDeleted,
    this.onStudentAdded,
    this.onStudentDeleted,
  });

  @override
  State<HodAddPeopleScreen> createState() => _HodAddPeopleScreenState();
}

class _HodAddPeopleScreenState extends State<HodAddPeopleScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  final _mentorFormKey = GlobalKey<FormState>();
  final _studentFormKey = GlobalKey<FormState>();

  bool _isSaving = false;
  late List<Map<String, dynamic>> _mentors;
  late List<Map<String, dynamic>> _students;
  late List<DepartmentInfo> _departments;
  String? _editingMentorId;
  String? _editingStudentId;

  // Mentor form controllers
  final _mentorNameCtrl = TextEditingController();
  final _mentorEmailCtrl = TextEditingController();
  final _mentorPasswordCtrl = TextEditingController();
  final _mentorIdCtrl = TextEditingController();
  final _mentorDesignationCtrl =
      TextEditingController(text: 'Assistant Professor');
  final _mentorCapacityCtrl = TextEditingController(text: '15');
  String _mentorDept = 'UNASSIGNED';
  bool _obscureMentorPassword = true;

  // Student form controllers
  final _studentRegCtrl = TextEditingController();
  final _studentNameCtrl = TextEditingController();
  final _studentEmailCtrl = TextEditingController();
  final _studentPasswordCtrl = TextEditingController();
  final _studentPhoneCtrl = TextEditingController();
  final _studentCompanyCtrl = TextEditingController(text: 'SMVMCH');
  String _studentYear = '3rd Year';
  String _studentDept = 'UNASSIGNED';
  String? _selectedMentorId;
  bool _obscureStudentPassword = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _mentors = List<Map<String, dynamic>>.from(widget.existingMentors);
    _students = List<Map<String, dynamic>>.from(widget.existingStudents);
    _departments = List<DepartmentInfo>.from(widget.availableDepartments);
    if (_departments.isNotEmpty) {
      _mentorDept = _departments.first.code;
      _studentDept = _departments.first.code;
    } else {
      _loadDepartments();
    }
  }

  Future<void> _loadDepartments() async {
    final loaded = await NeonDepartmentRepository.fetchDepartments();
    if (!mounted || loaded.isEmpty) return;
    setState(() {
      _departments = loaded;
      if (_mentorDept == 'UNASSIGNED') _mentorDept = loaded.first.code;
      if (_studentDept == 'UNASSIGNED') _studentDept = loaded.first.code;
    });
  }

  @override
  void dispose() {
    _tabController.dispose();
    _mentorNameCtrl.dispose();
    _mentorEmailCtrl.dispose();
    _mentorPasswordCtrl.dispose();
    _mentorIdCtrl.dispose();
    _mentorDesignationCtrl.dispose();
    _mentorCapacityCtrl.dispose();
    _studentRegCtrl.dispose();
    _studentNameCtrl.dispose();
    _studentEmailCtrl.dispose();
    _studentPasswordCtrl.dispose();
    _studentPhoneCtrl.dispose();
    _studentCompanyCtrl.dispose();
    super.dispose();
  }

  void _startEditMentor(Map<String, dynamic> mentor) {
    setState(() {
      _editingMentorId = mentor['id'] as String?;
      _mentorIdCtrl.text = mentor['id'] as String? ?? '';
      _mentorNameCtrl.text = mentor['name'] as String? ?? '';
      _mentorEmailCtrl.text = mentor['email'] as String? ?? '';
      _mentorPasswordCtrl.clear();
      _mentorDept = (mentor['departmentCode'] as String?) ??
          (_departments.isNotEmpty ? _departments.first.code : 'UNASSIGNED');
      _mentorDesignationCtrl.text =
          mentor['designation'] as String? ?? 'Assistant Professor';
      _mentorCapacityCtrl.text = '${mentor['capacity'] ?? 15}';
    });
  }

  Future<void> _deleteMentor(Map<String, dynamic> mentor) async {
    final id = mentor['id'] as String;
    try {
      final client = NeonAuthService().client;
      if (client != null) {
        await client.from('mentors').delete().eq('mentor_id', id);
      }
    } catch (e) {
      debugPrint('[HodAddPeopleScreen] Delete mentor note: $e');
    }
    if (!mounted) return;
    setState(() {
      _mentors.removeWhere((m) => m['id'] == id);
      if (_editingMentorId == id) _editingMentorId = null;
    });
    widget.onMentorDeleted?.call(id);
  }

  void _startEditStudent(Map<String, dynamic> student) {
    setState(() {
      _editingStudentId = student['studentId'] as String?;
      _studentRegCtrl.text = student['studentId'] as String? ?? '';
      _studentNameCtrl.text = student['name'] as String? ?? '';
      _studentEmailCtrl.text = student['email'] as String? ?? '';
      _studentPasswordCtrl.clear();
      _studentPhoneCtrl.text = student['phone'] as String? ?? '';
      _studentYear = (student['year'] as String?) ?? '3rd Year';
      _studentDept = (student['deptCode'] as String?) ??
          (_departments.isNotEmpty ? _departments.first.code : 'UNASSIGNED');
      _selectedMentorId = student['mentorId'] as String?;
      _studentCompanyCtrl.text = student['company'] as String? ?? 'SMVMCH';
    });
  }

  Future<void> _deleteStudent(Map<String, dynamic> student) async {
    final regNo = student['studentId'] as String;
    try {
      final client = NeonAuthService().client;
      if (client != null) {
        await client.from('students').delete().eq('student_id', regNo);
      }
    } catch (e) {
      debugPrint('[HodAddPeopleScreen] Delete student note: $e');
    }
    if (!mounted) return;
    setState(() {
      _students.removeWhere((s) => s['studentId'] == regNo);
      if (_editingStudentId == regNo) _editingStudentId = null;
    });
    widget.onStudentDeleted?.call(regNo);
  }

  Future<void> _submitMentor() async {
    if (!_mentorFormKey.currentState!.validate()) return;

    setState(() => _isSaving = true);
    final name = _mentorNameCtrl.text.trim();
    final email = _mentorEmailCtrl.text.trim().toLowerCase();
    final mentorId = (_mentorIdCtrl.text.trim().isNotEmpty
            ? _mentorIdCtrl.text.trim()
            : 'MENTOR_${_mentorDept}_${DateTime.now().millisecondsSinceEpoch % 10000}')
        .toUpperCase();
    final capacity = int.tryParse(_mentorCapacityCtrl.text.trim()) ?? 15;
    final designation = _mentorDesignationCtrl.text.trim().isNotEmpty
        ? _mentorDesignationCtrl.text.trim()
        : 'Faculty Mentor';

    final mentorRecord = <String, dynamic>{
      'id': mentorId,
      'mentorId': mentorId,
      'name': name,
      'email': email,
      'departmentCode': _mentorDept,
      'designation': designation,
      'capacity': capacity,
    };

    try {
      final authService = NeonAuthService();
      final client = authService.client;
      if (client != null) {
        await client.from('mentors').upsert({
          'mentor_id': mentorId,
          'name': name,
          'email': email,
          'department_code': _mentorDept,
          'designation': designation,
          'capacity': capacity,
        }, onConflict: 'mentor_id');
      }
      await authService.provisionAccount(
        email: email,
        password: _mentorPasswordCtrl.text,
        role: 'mentor',
        fullName: name,
        departmentCode: _mentorDept,
        mentorId: mentorId,
      );
    } catch (e) {
      debugPrint('[HodAddPeopleScreen] Neon mentor save note: $e');
    }

    if (!mounted) return;
    setState(() {
      _mentors.removeWhere((m) => m['id'] == mentorId);
      _mentors.insert(0, mentorRecord);
      _selectedMentorId ??= mentorId;
      _editingMentorId = null;
      _isSaving = false;
    });
    widget.onMentorAdded?.call(mentorRecord);

    _mentorNameCtrl.clear();
    _mentorEmailCtrl.clear();
    _mentorPasswordCtrl.clear();
    _mentorIdCtrl.clear();

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
            'Mentor "$name" ($mentorId) added with login credentials ($email).'),
        backgroundColor: PulseColors.success,
      ),
    );
  }

  Future<void> _submitStudent() async {
    if (!_studentFormKey.currentState!.validate()) return;

    setState(() => _isSaving = true);
    final regNo = _studentRegCtrl.text.trim().toUpperCase();
    final name = _studentNameCtrl.text.trim();
    final email = (_studentEmailCtrl.text.trim().isNotEmpty
            ? _studentEmailCtrl.text.trim()
            : '${regNo.toLowerCase()}@smvmch.ac.in')
        .toLowerCase();
    final phone = _studentPhoneCtrl.text.trim();
    final company = _studentCompanyCtrl.text.trim().isNotEmpty
        ? _studentCompanyCtrl.text.trim()
        : 'SMVMCH';

    final assignedMentor = _mentors.cast<Map<String, dynamic>?>().firstWhere(
          (m) => m?['id'] == _selectedMentorId,
          orElse: () => null,
        );
    final mentorName = assignedMentor?['name'] as String? ?? 'Unassigned';

    final studentRecord = <String, dynamic>{
      'id': 'st_${regNo.toLowerCase()}',
      'studentId': regNo,
      'name': name,
      'email': email,
      'phone': phone,
      'year': _studentYear,
      'deptCode': _studentDept,
      'mentorId': _selectedMentorId ?? '',
      'mentor': mentorName,
      'company': company,
      'progress': 0.0,
      'status': InternshipStatus.onTrack,
      'lastActivity': 'Just now',
    };

    try {
      final authService = NeonAuthService();
      final client = authService.client;
      if (client != null) {
        await client.from('students').upsert({
          'student_id': regNo,
          'student_name': name,
          'email': email,
          'department_code': _studentDept,
          'academic_year': _studentYear,
          'company': company,
          'role': 'Intern',
          'mentor_id': _selectedMentorId ?? '',
          'mentor_name': mentorName,
          'status': 'onTrack',
          'progress': 0,
          'hours': 0,
          'work': 'Added by HOD.',
        }, onConflict: 'student_id');
      }
      await authService.provisionAccount(
        email: email,
        password: _studentPasswordCtrl.text,
        role: 'student',
        fullName: name,
        departmentCode: _studentDept,
        studentId: regNo,
        phone: phone,
      );
    } catch (e) {
      debugPrint('[HodAddPeopleScreen] Neon student save note: $e');
    }

    if (!mounted) return;
    setState(() {
      _students.removeWhere((s) => s['studentId'] == regNo);
      _students.insert(0, studentRecord);
      _editingStudentId = null;
      _isSaving = false;
    });
    widget.onStudentAdded?.call(studentRecord);

    _studentRegCtrl.clear();
    _studentNameCtrl.clear();
    _studentEmailCtrl.clear();
    _studentPasswordCtrl.clear();
    _studentPhoneCtrl.clear();

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
            'Student "$name" ($regNo) added with login credentials ($email).'),
        backgroundColor: PulseColors.success,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text(
          'Add Mentor & Student',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
        ),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(
                icon: Icon(Icons.supervisor_account_outlined),
                text: 'Add Mentor'),
            Tab(icon: Icon(Icons.school_outlined), text: 'Add Student'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildAddMentorTab(),
          _buildAddStudentTab(),
        ],
      ),
    );
  }

  Widget _buildAddMentorTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Form(
        key: _mentorFormKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: PulseColors.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: PulseColors.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Faculty Mentor Details',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _mentorNameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Full Name *',
                      hintText: 'e.g. Prof. Anitha Kumar',
                      prefixIcon: Icon(Icons.person_outline),
                    ),
                    validator: (v) => (v == null || v.trim().isEmpty)
                        ? 'Enter mentor name'
                        : null,
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _mentorEmailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Institutional Email *',
                      hintText: 'e.g. faculty@smvmch.ac.in',
                      prefixIcon: Icon(Icons.email_outlined),
                    ),
                    validator: (v) => (v == null || !v.contains('@'))
                        ? 'Enter a valid email address'
                        : null,
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _mentorPasswordCtrl,
                    obscureText: _obscureMentorPassword,
                    decoration: InputDecoration(
                      labelText: 'Login Password *',
                      hintText: 'Minimum 6 characters',
                      prefixIcon: const Icon(Icons.lock_outline),
                      suffixIcon: IconButton(
                        icon: Icon(
                          _obscureMentorPassword
                              ? Icons.visibility_off_outlined
                              : Icons.visibility_outlined,
                        ),
                        onPressed: () => setState(() =>
                            _obscureMentorPassword = !_obscureMentorPassword),
                      ),
                    ),
                    validator: (v) {
                      if (_editingMentorId != null &&
                          (v == null || v.isEmpty)) {
                        return null;
                      }
                      return (v == null || v.length < 6)
                          ? 'Password must be at least 6 characters'
                          : null;
                    },
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _mentorIdCtrl,
                    decoration: InputDecoration(
                      labelText: 'Mentor ID (optional)',
                      hintText: 'e.g. MENTOR_${_mentorDept}_01',
                      prefixIcon: const Icon(Icons.badge_outlined),
                    ),
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: _departments.any((d) => d.code == _mentorDept)
                        ? _mentorDept
                        : null,
                    decoration: const InputDecoration(
                      labelText: 'Department',
                      prefixIcon: Icon(Icons.account_balance_outlined),
                    ),
                    items: _departments
                        .map((d) => DropdownMenuItem(
                            value: d.code,
                            child: Text('${d.code} - ${d.name}')))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _mentorDept = v);
                    },
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextFormField(
                          controller: _mentorDesignationCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Designation',
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _mentorCapacityCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'Capacity',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  FilledButton.icon(
                    onPressed: _isSaving ? null : _submitMentor,
                    icon: const Icon(Icons.person_add_alt_1_rounded),
                    label: Text(_isSaving
                        ? 'Saving...'
                        : _editingMentorId != null
                            ? 'Update Mentor'
                            : 'Add Mentor'),
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ],
              ),
            ),
            if (_mentors.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(
                'Added Teachers / Mentors (${_mentors.length})',
                style:
                    const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              ..._mentors.map((m) => Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      title: Text('${m['name']}'),
                      subtitle: Text('${m['email']} • ${m['id']}'),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            icon: const Icon(Icons.edit_outlined, size: 20),
                            onPressed: () => _startEditMentor(m),
                          ),
                          IconButton(
                            icon: const Icon(Icons.delete_outline, size: 20),
                            onPressed: () => _deleteMentor(m),
                          ),
                        ],
                      ),
                    ),
                  )),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildAddStudentTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Form(
        key: _studentFormKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: PulseColors.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: PulseColors.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Student Intern Details',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _studentRegCtrl,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(
                      labelText: 'Register Number *',
                      hintText: 'e.g. SMVMCH-INT-001',
                      prefixIcon: Icon(Icons.badge_outlined),
                    ),
                    validator: (v) => (v == null || v.trim().isEmpty)
                        ? 'Enter student register number'
                        : null,
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _studentNameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Student Full Name *',
                      hintText: 'e.g. Dhinesh Kumar R',
                      prefixIcon: Icon(Icons.person_outline),
                    ),
                    validator: (v) => (v == null || v.trim().isEmpty)
                        ? 'Enter student name'
                        : null,
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _studentEmailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Email *',
                      hintText: 'intern@smvmch.ac.in',
                      prefixIcon: Icon(Icons.email_outlined),
                    ),
                    validator: (v) => (v == null || !v.contains('@'))
                        ? 'Enter a valid email address'
                        : null,
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _studentPasswordCtrl,
                    obscureText: _obscureStudentPassword,
                    decoration: InputDecoration(
                      labelText: 'Login Password *',
                      hintText: 'Minimum 6 characters',
                      prefixIcon: const Icon(Icons.lock_outline),
                      suffixIcon: IconButton(
                        icon: Icon(
                          _obscureStudentPassword
                              ? Icons.visibility_off_outlined
                              : Icons.visibility_outlined,
                        ),
                        onPressed: () => setState(() =>
                            _obscureStudentPassword = !_obscureStudentPassword),
                      ),
                    ),
                    validator: (v) {
                      if (_editingMentorId != null &&
                          (v == null || v.isEmpty)) {
                        return null;
                      }
                      return (v == null || v.length < 6)
                          ? 'Password must be at least 6 characters'
                          : null;
                    },
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _studentPhoneCtrl,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Phone (optional)',
                      hintText: '+91 98400 00000',
                      prefixIcon: Icon(Icons.phone_outlined),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _studentYear,
                          decoration: const InputDecoration(labelText: 'Year'),
                          items: AcademicConstants.academicYears
                              .map((y) =>
                                  DropdownMenuItem(value: y, child: Text(y)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _studentYear = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _departments.any((d) => d.code == _studentDept)
                              ? _studentDept
                              : null,
                          decoration:
                              const InputDecoration(labelText: 'Department'),
                          items: _departments
                              .map((d) => DropdownMenuItem(
                                  value: d.code, child: Text(d.code)))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _studentDept = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String?>(
                    value: _selectedMentorId,
                    decoration: const InputDecoration(
                      labelText: 'Assign Mentor',
                      prefixIcon: Icon(Icons.supervisor_account_outlined),
                    ),
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('-- Unassigned --'),
                      ),
                      ..._mentors.map(
                        (m) => DropdownMenuItem<String?>(
                          value: m['id'] as String,
                          child: Text('${m['name']} (${m['id']})'),
                        ),
                      ),
                    ],
                    onChanged: (v) => setState(() => _selectedMentorId = v),
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _studentCompanyCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Host Organization',
                      hintText: 'SMVMCH',
                      prefixIcon: Icon(Icons.business_outlined),
                    ),
                  ),
                  const SizedBox(height: 20),
                  FilledButton.icon(
                    onPressed: _isSaving ? null : _submitStudent,
                    icon: const Icon(Icons.school_rounded),
                    label: Text(_isSaving
                        ? 'Saving...'
                        : _editingStudentId != null
                            ? 'Update Student'
                            : 'Add Student'),
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ],
              ),
            ),
            if (_students.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(
                'Added Students (${_students.length})',
                style:
                    const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              ..._students.map((s) => Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      title: Text('${s['name']} (${s['studentId']})'),
                      subtitle: Text(
                          '${s['deptCode']} • ${s['year']} • Mentor: ${s['mentor']}'),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            icon: const Icon(Icons.edit_outlined, size: 20),
                            onPressed: () => _startEditStudent(s),
                          ),
                          IconButton(
                            icon: const Icon(Icons.delete_outline, size: 20),
                            onPressed: () => _deleteStudent(s),
                          ),
                        ],
                      ),
                    ),
                  )),
            ],
          ],
        ),
      ),
    );
  }
}
