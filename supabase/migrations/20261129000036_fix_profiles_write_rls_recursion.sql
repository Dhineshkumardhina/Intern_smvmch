-- ==============================================================================
-- Migration: 20261129000036_fix_profiles_write_rls_recursion.sql
-- Description: Eliminate infinite recursion (42P17) in INSERT, UPDATE, and DELETE
--              RLS policies on public.profiles by using SECURITY DEFINER helpers.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_self_profile_protected_unchanged(
    p_role VARCHAR,
    p_account_status VARCHAR,
    p_is_active BOOLEAN,
    p_institution_id UUID,
    p_department_id UUID,
    p_department_code VARCHAR,
    p_student_id VARCHAR,
    p_mentor_id VARCHAR
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role IS NOT DISTINCT FROM p_role
          AND p.account_status IS NOT DISTINCT FROM p_account_status
          AND p.is_active IS NOT DISTINCT FROM p_is_active
          AND p.institution_id IS NOT DISTINCT FROM p_institution_id
          AND p.department_id IS NOT DISTINCT FROM p_department_id
          AND p.department_code IS NOT DISTINCT FROM p_department_code
          AND p.student_id IS NOT DISTINCT FROM p_student_id
          AND p.mentor_id IS NOT DISTINCT FROM p_mentor_id
    );
$$;

-- Drop all legacy and current write policies on public.profiles
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_registration" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_guarded" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_scoped" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_hod" ON public.profiles;

-- 1. INSERT policy (no self-referential SELECT on profiles)
CREATE POLICY "profiles_insert_policy" ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (
        auth.uid() = id
        OR public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND role IN ('student', 'mentor')
        )
    );

-- 2. UPDATE policy (preserves self-update column guards via SECURITY DEFINER helper)
CREATE POLICY "profiles_update_scoped" ON public.profiles
    FOR UPDATE TO authenticated
    USING (
        auth.uid() = id
        OR public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND (
                profiles.institution_id IS NULL
                OR public.get_auth_user_institution_id() IS NULL
                OR public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
            )
        )
    )
    WITH CHECK (
        (
            auth.uid() = id
            AND public.is_self_profile_protected_unchanged(
                role,
                account_status,
                is_active,
                institution_id,
                department_id,
                department_code,
                student_id,
                mentor_id
            )
        )
        OR public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND role NOT IN ('super_admin', 'admin', 'platform_super_admin')
            AND (
                profiles.institution_id IS NULL
                OR public.get_auth_user_institution_id() IS NULL
                OR public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
            )
        )
    );

-- 3. DELETE policy for HOD / Super Admin
CREATE POLICY "profiles_delete_hod" ON public.profiles
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND role IN ('student', 'mentor')
        )
    );
