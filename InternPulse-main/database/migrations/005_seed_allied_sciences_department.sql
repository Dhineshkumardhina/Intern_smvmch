-- 005: Configure SMVMCH with its sole institutional department: Department of Allied Sciences
DELETE FROM public.departments
WHERE institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
  AND UPPER(code) <> 'ALLIED';

INSERT INTO public.departments (
    institution_id,
    code,
    name,
    description,
    hod_id,
    contact_email,
    status,
    max_student_capacity
)
VALUES (
    'a0000000-0000-0000-0000-000000000001'::uuid,
    'ALLIED',
    'Department of Allied Sciences',
    'Department of Allied Sciences — Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)',
    (SELECT id FROM public.profiles WHERE LOWER(email) = 'hod@smvmch.ac.in' LIMIT 1),
    'hod@smvmch.ac.in',
    'active',
    120
)
ON CONFLICT (institution_id, code) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    hod_id = COALESCE(EXCLUDED.hod_id, public.departments.hod_id),
    contact_email = COALESCE(EXCLUDED.contact_email, public.departments.contact_email),
    status = 'active',
    max_student_capacity = EXCLUDED.max_student_capacity,
    updated_at = timezone('utc'::text, now());
