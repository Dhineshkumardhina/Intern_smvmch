-- ==============================================================================
-- Migration: 20261130000037_smvmch_medical_college_adaptation.sql
-- Description: Complete SMVMCH Medical College & Hospital Institutional Adaptation,
--              Dynamic HOD Department Governance, Mandatory Password Change Flag,
--              and Safe Cleanup of Unreferenced Engineering Seed Templates.
-- Institution: Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ADAPT CANONICAL INSTITUTION TO SMVMCH (MEDICAL COLLEGE & HOSPITAL)
-- ------------------------------------------------------------------------------
UPDATE public.institutions
SET
    code = 'SMVMCH',
    name = 'Sri Manakula Vinayagar Medical College & Hospital',
    short_name = 'SMVMCH',
    city = 'Kalitheerthalkuppam, Madagadipet, Puducherry',
    state = 'Puducherry',
    country = 'India',
    contact_email = COALESCE(NULLIF(contact_email, 'info@smvec.ac.in'), 'info@smvmch.ac.in'),
    website = 'https://smvmch.ac.in',
    status = 'active',
    updated_at = timezone('utc'::text, now())
WHERE id = 'a0000000-0000-0000-0000-000000000001'::uuid;

-- Ensure canonical aliases point to a0000000-0000-0000-0000-000000000001 without
-- breaking historical alias lookups.
INSERT INTO public.institution_id_aliases (alias_key, canonical_institution_id)
VALUES
    ('smvmch', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('sri manakula vinayagar medical college & hospital', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('sri manakula vinayagar medical college and hospital', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('sri manakula vinayagar medical college', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('inst-smvmch-001', 'a0000000-0000-0000-0000-000000000001'::uuid)
ON CONFLICT (alias_key) DO UPDATE SET
    canonical_institution_id = EXCLUDED.canonical_institution_id;

-- ------------------------------------------------------------------------------
-- 2. MANDATORY PASSWORD CHANGE FLAG FOR PROVISIONED TEMPORARY CREDENTIALS
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- RPC callable by authenticated user after updating their password in Supabase Auth
CREATE OR REPLACE FUNCTION public.complete_initial_password_change()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    UPDATE public.profiles
    SET
        must_change_password = FALSE,
        updated_at = timezone('utc'::text, now())
    WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.complete_initial_password_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_initial_password_change() TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. REMOVE HARDCODED ENGINEERING DEFAULTS IN AUTH USER PROVISIONING TRIGGER
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
    inferred_role VARCHAR(20);
    inferred_dept VARCHAR(50);
    inferred_name VARCHAR(255);
    inferred_phone VARCHAR(50);
    inferred_student_id VARCHAR(50);
    inferred_mentor_id VARCHAR(50);
    inferred_institution_id UUID;
    inferred_must_change BOOLEAN;
BEGIN
    inferred_role := COALESCE(
        NEW.raw_app_meta_data->>'role',
        NEW.raw_user_meta_data->>'role',
        'student'
    );

    IF inferred_role NOT IN ('hod', 'mentor', 'student') THEN
        inferred_role := 'student';
    END IF;

    inferred_name := COALESCE(
        NEW.raw_user_meta_data->>'fullName',
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );

    inferred_dept := NULLIF(TRIM(COALESCE(
        NEW.raw_user_meta_data->>'departmentCode',
        NEW.raw_user_meta_data->>'department',
        ''
    )), '');

    IF inferred_dept IS NULL THEN
        inferred_dept := CASE WHEN inferred_role = 'hod' THEN 'ADMIN' ELSE 'UNASSIGNED' END;
    END IF;

    inferred_phone := NEW.raw_user_meta_data->>'phone';
    inferred_student_id := NEW.raw_user_meta_data->>'studentId';
    inferred_mentor_id := NEW.raw_user_meta_data->>'mentorId';
    inferred_must_change := COALESCE((NEW.raw_user_meta_data->>'mustChangePassword')::BOOLEAN, FALSE);

    BEGIN
        inferred_institution_id := public.resolve_canonical_institution_id(
            COALESCE(NULLIF(NEW.raw_user_meta_data->>'institutionId', ''), 'a0000000-0000-0000-0000-000000000001')
        );
    EXCEPTION WHEN OTHERS THEN
        inferred_institution_id := 'a0000000-0000-0000-0000-000000000001'::uuid;
    END;

    INSERT INTO public.profiles (
        id,
        role,
        full_name,
        email,
        phone,
        department_code,
        student_id,
        mentor_id,
        institution_id,
        must_change_password,
        is_active
    ) VALUES (
        NEW.id,
        inferred_role,
        inferred_name,
        NEW.email,
        inferred_phone,
        inferred_dept,
        inferred_student_id,
        inferred_mentor_id,
        inferred_institution_id,
        inferred_must_change,
        TRUE
    ) ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        student_id = COALESCE(EXCLUDED.student_id, public.profiles.student_id),
        mentor_id = COALESCE(EXCLUDED.mentor_id, public.profiles.mentor_id),
        institution_id = COALESCE(EXCLUDED.institution_id, public.profiles.institution_id),
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 4. SAFE NON-DESTRUCTIVE REMOVAL OF UNREFERENCED SEEDED ENGINEERING DEPARTMENTS
-- ------------------------------------------------------------------------------
-- Only removes legacy template engineering rows (CSEBS, IT, ECE, EEE, MECH,
-- CIVIL, BME, MECT, ICE, CSE) when NO profiles, mentors, students, assignments,
-- or batches reference them. Never removes active or referenced departments.
DELETE FROM public.location_departments ld
WHERE ld.department_id IN (
    SELECT d.id
    FROM public.departments d
    WHERE UPPER(d.code) IN ('CSEBS', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL', 'BME', 'MECT', 'ICE', 'CSE')
      AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.department_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.mentors m WHERE m.department_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.students s WHERE s.department_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.internship_batches b WHERE b.department_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.internship_assignments a WHERE a.department_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.student_department_enrollments e WHERE e.department_id = d.id)
);

DELETE FROM public.departments d
WHERE UPPER(d.code) IN ('CSEBS', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL', 'BME', 'MECT', 'ICE', 'CSE')
  AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.mentors m WHERE m.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.students s WHERE s.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.internship_batches b WHERE b.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.internship_assignments a WHERE a.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.student_department_enrollments e WHERE e.department_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM public.location_departments ld WHERE ld.department_id = d.id);

-- ------------------------------------------------------------------------------
-- 5. DYNAMIC HOD DEPARTMENT MANAGEMENT RLS & PUBLIC REGISTRATION RPC
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "departments_select_scoped" ON public.departments;
DROP POLICY IF EXISTS "departments_insert_admin" ON public.departments;
DROP POLICY IF EXISTS "departments_update_scoped" ON public.departments;
DROP POLICY IF EXISTS "departments_delete_admin" ON public.departments;

-- Authenticated members read active/institutional departments in their canonical institution
CREATE POLICY "departments_select_scoped" ON public.departments
    FOR SELECT TO authenticated
    USING (
        public.resolve_canonical_institution_id(institution_id::TEXT) = public.get_auth_user_institution_id()
        OR public.is_super_admin()
    );

-- HOD (Super Administrator in 3-role model) & platform admins create departments in own institution
CREATE POLICY "departments_insert_hod_or_admin" ON public.departments
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(institution_id::TEXT) = public.get_auth_user_institution_id()
        )
    );

-- HOD & admins update departments in own institution
CREATE POLICY "departments_update_hod_or_admin" ON public.departments
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(institution_id::TEXT) = public.get_auth_user_institution_id()
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(institution_id::TEXT) = public.get_auth_user_institution_id()
        )
    );

-- HOD & admins delete empty/unused departments in own institution
CREATE POLICY "departments_delete_hod_or_admin" ON public.departments
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(institution_id::TEXT) = public.get_auth_user_institution_id()
        )
    );

-- Safe registration helper RPC returning only active department code + name (no PII)
CREATE OR REPLACE FUNCTION public.get_public_registration_departments(
    p_institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid
)
RETURNS TABLE (
    id UUID,
    code VARCHAR,
    name VARCHAR
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT d.id, d.code, d.name
    FROM public.departments d
    WHERE d.status = 'active'
      AND public.resolve_canonical_institution_id(d.institution_id::TEXT) = public.resolve_canonical_institution_id(p_institution_id::TEXT)
    ORDER BY d.code ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_registration_departments(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_registration_departments(UUID) TO anon, authenticated;

-- Expand HOD profiles SELECT scope within canonical institution so HOD Super Admin
-- can oversee all departments and assign mentors across dynamic clinical departments.
DROP POLICY IF EXISTS "profiles_select_scoped" ON public.profiles;
CREATE POLICY "profiles_select_scoped" ON public.profiles
    FOR SELECT TO authenticated
    USING (
        auth.uid() = id
        OR (
            public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
            AND (
                public.is_super_admin()
                OR public.get_auth_user_role() = 'hod'
                OR (
                    public.get_auth_user_role() = 'mentor'
                    AND (
                        profiles.mentor_id = auth.uid()::text
                        OR profiles.id IN (
                            SELECT ia.student_id
                            FROM public.internship_assignments ia
                            WHERE ia.mentor_id = auth.uid()
                              AND ia.status = 'active'
                        )
                    )
                )
            )
        )
    );

-- Ensure service_role retains administrative access for secure provisioning/backup CLIs
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
