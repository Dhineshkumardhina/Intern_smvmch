-- ==============================================================================
-- Migration: 20261129000034_fix_profiles_rls_recursion.sql
-- Description: Fix infinite recursion (42P17) in public.profiles SELECT policies
--              by dropping legacy self-referential profiles_select_policy and
--              using SECURITY DEFINER helpers in profiles_select_scoped.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_auth_user_department_code()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT department_code FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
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
                        OR profiles.department_code IS NULL
                        OR replace(upper(COALESCE(profiles.department_code, '')), '-', '') = replace(upper(COALESCE(public.get_auth_user_department_code(), '')), '-', '')
                    )
                )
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
