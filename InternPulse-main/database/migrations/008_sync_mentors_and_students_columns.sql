-- ==============================================================================
-- 008: Synchronize Mentor & Student Relational Columns + Backfill Existing Profiles
-- Ensures HOD-created mentors and students link cleanly via mentor_id and profile_id.
-- ==============================================================================

-- 1. Backfill missing public.mentors rows from public.profiles (role = 'mentor')
INSERT INTO public.mentors (
    profile_id,
    institution_id,
    department_id,
    department_code,
    mentor_id,
    name,
    email,
    phone,
    designation,
    max_capacity,
    status
)
SELECT
    p.id,
    COALESCE(p.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
    p.department_id,
    COALESCE(NULLIF(p.department_code, ''), 'ALLIED'),
    COALESCE(NULLIF(p.mentor_id, ''), p.id::TEXT),
    COALESCE(NULLIF(p.full_name, ''), 'Faculty Mentor'),
    p.email,
    p.phone,
    COALESCE(NULLIF(p.designation, ''), 'Faculty Mentor'),
    15,
    CASE WHEN p.is_active THEN 'active' ELSE 'inactive' END
FROM public.profiles p
WHERE p.role = 'mentor'
  AND NOT EXISTS (
      SELECT 1 FROM public.mentors m WHERE m.profile_id = p.id OR m.mentor_id = COALESCE(NULLIF(p.mentor_id, ''), p.id::TEXT)
  )
ON CONFLICT (profile_id) DO UPDATE SET
    mentor_id = COALESCE(EXCLUDED.mentor_id, public.mentors.mentor_id),
    name = COALESCE(EXCLUDED.name, public.mentors.name),
    email = COALESCE(EXCLUDED.email, public.mentors.email),
    department_code = COALESCE(EXCLUDED.department_code, public.mentors.department_code),
    updated_at = timezone('utc'::text, now());

-- 2. Backfill / repair public.students rows from public.profiles (role = 'student')
INSERT INTO public.students (
    profile_id,
    institution_id,
    department_id,
    department_code,
    student_id,
    register_number,
    name,
    email,
    phone,
    batch_name,
    mentor_id,
    company,
    status,
    account_status
)
SELECT
    p.id,
    COALESCE(p.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
    p.department_id,
    COALESCE(NULLIF(p.department_code, ''), 'ALLIED'),
    COALESCE(NULLIF(p.student_id, ''), p.id::TEXT),
    COALESCE(NULLIF(p.student_id, ''), p.id::TEXT),
    COALESCE(NULLIF(p.full_name, ''), 'Student Intern'),
    p.email,
    p.phone,
    p.batch_name,
    p.mentor_id,
    'SMVMCH',
    'active',
    COALESCE(NULLIF(p.account_status, ''), 'active')
FROM public.profiles p
WHERE p.role = 'student'
ON CONFLICT (profile_id) DO UPDATE SET
    department_code = COALESCE(NULLIF(public.students.department_code, ''), EXCLUDED.department_code),
    student_id = COALESCE(NULLIF(public.students.student_id, ''), EXCLUDED.student_id),
    register_number = COALESCE(NULLIF(public.students.register_number, ''), EXCLUDED.register_number),
    name = COALESCE(NULLIF(public.students.name, ''), EXCLUDED.name),
    email = COALESCE(NULLIF(public.students.email, ''), EXCLUDED.email),
    phone = COALESCE(NULLIF(public.students.phone, ''), EXCLUDED.phone),
    batch_name = COALESCE(NULLIF(public.students.batch_name, ''), EXCLUDED.batch_name),
    mentor_id = COALESCE(NULLIF(public.students.mentor_id, ''), EXCLUDED.mentor_id),
    company = COALESCE(NULLIF(public.students.company, ''), EXCLUDED.company),
    updated_at = timezone('utc'::text, now());
