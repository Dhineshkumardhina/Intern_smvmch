-- ==============================================================================
-- PHASE 41: STUDENT & MENTOR ACCOUNT PROVISIONING & RLS REMEDIATION
-- Ensures HOD-created students and mentors receive complete profile rows
-- (including mentor_id, student_id, and institution_id) without disabling RLS.
-- ==============================================================================

-- 1. Update automatic profile provisioning trigger to preserve mentor_id & institution_id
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

    inferred_dept := COALESCE(
        NEW.raw_user_meta_data->>'departmentCode',
        NEW.raw_user_meta_data->>'department',
        'CSEBS'
    );

    inferred_phone := NEW.raw_user_meta_data->>'phone';
    inferred_student_id := NEW.raw_user_meta_data->>'studentId';
    inferred_mentor_id := NEW.raw_user_meta_data->>'mentorId';

    BEGIN
        inferred_institution_id := NULLIF(NEW.raw_user_meta_data->>'institutionId', '')::UUID;
    EXCEPTION WHEN OTHERS THEN
        inferred_institution_id := NULL;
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
        true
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

-- 2. Allow active HODs to insert/upsert profile rows when provisioning students/mentors
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (
        auth.uid() = id
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role = 'hod'
              AND p.is_active = true
        )
    );
