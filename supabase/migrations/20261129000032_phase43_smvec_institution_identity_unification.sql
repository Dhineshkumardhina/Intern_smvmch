-- ==============================================================================
-- PHASE 43: SMVEC INSTITUTIONAL IDENTITY UNIFICATION
-- Canonical Parent Institution: Sri Manakula Vinayagar Engineering College (SMVEC)
-- Canonical UUID: a0000000-0000-0000-0000-000000000001
-- Verified Legacy Alias UUID: a0000000-0000-0000-0000-000000000002
-- ==============================================================================

BEGIN;

-- 1. Auditable Legacy Institution Alias Mapping Table (supports rollback & traceability)
CREATE TABLE IF NOT EXISTS public.institution_id_aliases (
    legacy_id TEXT PRIMARY KEY,
    canonical_institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    alias_reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.institution_id_aliases (legacy_id, canonical_institution_id, alias_reason)
VALUES
    ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Canonical SMVEC UUID'),
    ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Verified legacy SMVEC/SMVMCH campus UUID unified into SMVEC parent institution'),
    ('inst-smvec-001', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Legacy string identifier for SMVEC'),
    ('inst-smvmch-001', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Legacy string identifier for SMVMCH campus'),
    ('smvec', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Short institutional code for SMVEC'),
    ('sri manakula vinayagar engineering college', 'a0000000-0000-0000-0000-000000000001'::uuid, 'Canonical full name of SMVEC')
ON CONFLICT (legacy_id) DO UPDATE
SET canonical_institution_id = EXCLUDED.canonical_institution_id;

-- 2. Centralized Server-Side Institution Resolution Function
CREATE OR REPLACE FUNCTION public.resolve_canonical_institution_id(p_raw TEXT)
RETURNS UUID AS $$
DECLARE
    v_clean TEXT := LOWER(TRIM(COALESCE(p_raw, '')));
    v_mapped UUID;
BEGIN
    IF v_clean = '' THEN
        RETURN NULL;
    END IF;

    SELECT canonical_institution_id INTO v_mapped
    FROM public.institution_id_aliases
    WHERE LOWER(legacy_id) = v_clean
    LIMIT 1;

    IF v_mapped IS NOT NULL THEN
        RETURN v_mapped;
    END IF;

    -- Check active institutions by UUID or exact name/code (never merge unrelated colleges)
    SELECT id INTO v_mapped
    FROM public.institutions
    WHERE id::TEXT = v_clean
       OR LOWER(code) = v_clean
       OR LOWER(name) = v_clean
    LIMIT 1;

    RETURN v_mapped;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- 3. Repair Existing Records Safely (migrate legacy ...0002 -> canonical ...0001)
-- Note: Temporarily disable permanent geofence update trigger only if needed for institution_id unification,
-- then immediately re-enable it.
ALTER TABLE public.internship_locations DISABLE TRIGGER trg_protect_permanent_geofence_update;
UPDATE public.internship_locations
SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
WHERE institution_id = 'a0000000-0000-0000-0000-000000000002'::uuid;
ALTER TABLE public.internship_locations ENABLE TRIGGER trg_protect_permanent_geofence_update;

UPDATE public.departments
SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
WHERE institution_id = 'a0000000-0000-0000-0000-000000000002'::uuid;

UPDATE public.profiles
SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
WHERE institution_id = 'a0000000-0000-0000-0000-000000000002'::uuid
   OR (institution_id IS NULL AND (email ILIKE '%@smvec.ac.in' OR email ILIKE '%@smvmch.ac.in'));

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'institution_id') THEN
        UPDATE public.students
        SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        WHERE institution_id::TEXT = 'a0000000-0000-0000-0000-000000000002';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'mentors' AND column_name = 'institution_id') THEN
        UPDATE public.mentors
        SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        WHERE institution_id::TEXT = 'a0000000-0000-0000-0000-000000000002';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'attendance_sessions' AND column_name = 'institution_id') THEN
        UPDATE public.attendance_sessions
        SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        WHERE institution_id::TEXT = 'a0000000-0000-0000-0000-000000000002';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'internship_assignments' AND column_name = 'institution_id') THEN
        UPDATE public.internship_assignments
        SET institution_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        WHERE institution_id::TEXT = 'a0000000-0000-0000-0000-000000000002';
    END IF;
END $$;

-- 4. Update Auth Institution Helper to Always Resolve Through Canonical Mapping
CREATE OR REPLACE FUNCTION public.get_auth_user_institution_id()
RETURNS UUID AS $$
DECLARE
    v_inst UUID;
BEGIN
    SELECT public.resolve_canonical_institution_id(institution_id::TEXT)
    INTO v_inst
    FROM public.profiles
    WHERE id = auth.uid();

    RETURN v_inst;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- 5. Enforce Department + Canonical Institution RLS on profiles
DROP POLICY IF EXISTS "profiles_select_scoped" ON public.profiles;
CREATE POLICY "profiles_select_scoped" ON public.profiles
    FOR SELECT TO authenticated
    USING (
        auth.uid() = id
        OR (
            public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
            AND (
                public.is_super_admin()
                OR (
                    public.get_auth_user_role() = 'hod'
                    AND (
                        public.is_hod_for_department(profiles.department_id)
                        OR EXISTS (
                            SELECT 1 FROM public.profiles h
                            WHERE h.id = auth.uid()
                              AND h.role = 'hod'
                              AND h.is_active = true
                              AND (
                                  profiles.department_code IS NULL
                                  OR replace(upper(COALESCE(profiles.department_code, '')), '-', '') = replace(upper(COALESCE(h.department_code, '')), '-', '')
                              )
                        )
                    )
                )
                OR (
                    public.get_auth_user_role() = 'mentor'
                    AND public.is_mentor_authorized_for_student(profiles.id)
                )
            )
        )
    );

COMMIT;
