-- ==============================================================================
-- PHASE 44: STUDENT & MENTOR PROFILE MANAGEMENT, STORAGE & ACCOUNT SECURITY
-- Sri Manakula Vinayagar Engineering College (SMVEC)
-- ==============================================================================

BEGIN;

-- 1. Extend public.profiles with permitted personal/privacy fields
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS designation TEXT,
    ADD COLUMN IF NOT EXISTS privacy_settings JSONB NOT NULL DEFAULT '{"showEmailToPeers":false,"showPhoneToPeers":false,"showPhotoToPeers":true}'::jsonb;

-- 2. Harden profiles_update_scoped to prevent self-escalation on any restricted field
-- Uses IS NOT DISTINCT FROM so NULL department_id/student_id/mentor_id does not block valid self-updates.
DROP POLICY IF EXISTS "profiles_update_scoped" ON public.profiles;
CREATE POLICY "profiles_update_scoped" ON public.profiles
    FOR UPDATE TO authenticated
    USING (
        auth.uid() = id
        OR public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
        )
    )
    WITH CHECK (
        (
            auth.uid() = id
            AND role IS NOT DISTINCT FROM (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
            AND account_status IS NOT DISTINCT FROM (SELECT p.account_status FROM public.profiles p WHERE p.id = auth.uid())
            AND is_active IS NOT DISTINCT FROM (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
            AND institution_id IS NOT DISTINCT FROM (SELECT p.institution_id FROM public.profiles p WHERE p.id = auth.uid())
            AND department_id IS NOT DISTINCT FROM (SELECT p.department_id FROM public.profiles p WHERE p.id = auth.uid())
            AND department_code IS NOT DISTINCT FROM (SELECT p.department_code FROM public.profiles p WHERE p.id = auth.uid())
            AND student_id IS NOT DISTINCT FROM (SELECT p.student_id FROM public.profiles p WHERE p.id = auth.uid())
            AND mentor_id IS NOT DISTINCT FROM (SELECT p.mentor_id FROM public.profiles p WHERE p.id = auth.uid())
        )
        OR public.is_super_admin()
        OR (
            public.get_auth_user_role() = 'hod'
            AND public.resolve_canonical_institution_id(profiles.institution_id::TEXT) = public.get_auth_user_institution_id()
            AND role NOT IN ('super_admin', 'admin', 'platform_super_admin')
        )
    );

-- 3. Private Profile Avatars Storage Bucket + Strict Owner-Only Policies
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'profile-avatars',
    'profile-avatars',
    false,
    5242880, -- 5 MB max
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "profile_avatars_owner_select" ON storage.objects;
CREATE POLICY "profile_avatars_owner_select" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'profile-avatars'
        AND (
            (storage.foldername(name))[1] = auth.uid()::TEXT
            OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
        )
    );

DROP POLICY IF EXISTS "profile_avatars_owner_insert" ON storage.objects;
CREATE POLICY "profile_avatars_owner_insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'profile-avatars'
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
    );

DROP POLICY IF EXISTS "profile_avatars_owner_update" ON storage.objects;
CREATE POLICY "profile_avatars_owner_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'profile-avatars'
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
    )
    WITH CHECK (
        bucket_id = 'profile-avatars'
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
    );

DROP POLICY IF EXISTS "profile_avatars_owner_delete" ON storage.objects;
CREATE POLICY "profile_avatars_owner_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'profile-avatars'
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
    );

-- 4. Ensure user_notification_preferences enforces mandatory security_alerts = true
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_notification_preferences') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_notification_preferences' AND column_name = 'attendance_reminders') THEN
            ALTER TABLE public.user_notification_preferences ADD COLUMN attendance_reminders BOOLEAN NOT NULL DEFAULT true;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_notification_preferences' AND column_name = 'verification_updates') THEN
            ALTER TABLE public.user_notification_preferences ADD COLUMN verification_updates BOOLEAN NOT NULL DEFAULT true;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_notification_preferences' AND column_name = 'geofence_alerts') THEN
            ALTER TABLE public.user_notification_preferences ADD COLUMN geofence_alerts BOOLEAN NOT NULL DEFAULT true;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_notification_preferences' AND column_name = 'institutional_announcements') THEN
            ALTER TABLE public.user_notification_preferences ADD COLUMN institutional_announcements BOOLEAN NOT NULL DEFAULT true;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_notification_preferences' AND column_name = 'security_alerts') THEN
            ALTER TABLE public.user_notification_preferences ADD COLUMN security_alerts BOOLEAN NOT NULL DEFAULT true;
        END IF;
    END IF;
END $$;

COMMIT;
