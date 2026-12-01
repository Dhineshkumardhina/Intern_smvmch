-- ==============================================================================
-- INTERNPULSE (SMVMCH MEDICAL COLLEGE EDITION) — NEON LAKEBASE POSTGRES SCHEMA
-- Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
-- Consolidated, Idempotent Schema + Triggers + PL/pgSQL RPCs (Zero Dummy Data)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- ==============================================================================
-- 1. AUTH SCHEMA (Session-Scoped Identity & Credential Storage)
-- ==============================================================================
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    raw_app_meta_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_user_meta_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    email_confirmed_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_auth_users_email ON auth.users(LOWER(email));

CREATE TABLE IF NOT EXISTS auth.sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    user_agent TEXT,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth.sessions(user_id);

CREATE TABLE IF NOT EXISTS auth.password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
    SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.current_user_role', true), ''), 'anon');
$$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS JSONB
LANGUAGE sql
STABLE
AS $$
    SELECT jsonb_build_object(
        'sub', NULLIF(current_setting('app.current_user_id', true), ''),
        'email', NULLIF(current_setting('app.current_user_email', true), ''),
        'role', COALESCE(NULLIF(current_setting('app.current_user_role', true), ''), 'anon')
    );
$$;

-- ==============================================================================
-- 2. UTILITY FUNCTIONS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.set_current_timestamp_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- 3. INSTITUTIONS & ALIASES (Canonical SMVMCH Anchor)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.institutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    short_name VARCHAR(100),
    address TEXT,
    city VARCHAR(100) DEFAULT 'Madagadipet, Puducherry',
    state VARCHAR(100) DEFAULT 'Puducherry',
    country VARCHAR(100) DEFAULT 'India',
    postal_code VARCHAR(20) DEFAULT '605107',
    contact_email VARCHAR(255),
    contact_phone VARCHAR(50),
    website VARCHAR(255),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'inactive')),
    created_by UUID,
    updated_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.institution_id_aliases (
    alias TEXT PRIMARY KEY,
    canonical_institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.institutions (
    id, code, name, short_name, address, city, state, country, postal_code, website, status
) VALUES (
    'a0000000-0000-0000-0000-000000000001'::uuid,
    'SMVMCH',
    'Sri Manakula Vinayagar Medical College & Hospital',
    'SMVMCH',
    'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
    'Madagadipet, Puducherry',
    'Puducherry',
    'India',
    '605107',
    'https://smvmch.ac.in',
    'active'
) ON CONFLICT (id) DO UPDATE SET
    code = 'SMVMCH',
    name = 'Sri Manakula Vinayagar Medical College & Hospital',
    short_name = 'SMVMCH',
    address = 'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
    website = 'https://smvmch.ac.in',
    status = 'active',
    updated_at = timezone('utc'::text, now());

INSERT INTO public.institution_id_aliases (alias, canonical_institution_id) VALUES
    ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('inst-smvec-001', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('inst-smvmch-001', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('SMVMCH', 'a0000000-0000-0000-0000-000000000001'::uuid),
    ('SMVEC', 'a0000000-0000-0000-0000-000000000001'::uuid)
ON CONFLICT (alias) DO NOTHING;

CREATE OR REPLACE FUNCTION public.resolve_canonical_institution_id(p_raw TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        (SELECT canonical_institution_id FROM public.institution_id_aliases WHERE alias = TRIM(COALESCE(p_raw, '')) LIMIT 1),
        CASE WHEN TRIM(COALESCE(p_raw, '')) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             THEN TRIM(p_raw)::UUID
             ELSE 'a0000000-0000-0000-0000-000000000001'::uuid
        END
    );
$$;

-- ==============================================================================
-- 4. PROFILES (Authoritative User Identity & 3-Role Model)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL CHECK (role IN ('hod', 'mentor', 'student', 'admin', 'super_admin', 'platform_super_admin')),
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(50),
    institution_id UUID NOT NULL DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id),
    department_id UUID,
    department_code VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
    student_id VARCHAR(50),
    mentor_id VARCHAR(50),
    account_status VARCHAR(30) NOT NULL DEFAULT 'active',
    is_active BOOLEAN NOT NULL DEFAULT true,
    must_change_password BOOLEAN NOT NULL DEFAULT false,
    avatar_url TEXT,
    address TEXT,
    designation VARCHAR(150),
    bio TEXT,
    privacy_settings JSONB NOT NULL DEFAULT '{"showEmailToPeers":false,"showPhoneToPeers":false,"showPhotoToPeers":true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_dept ON public.profiles(department_code);
CREATE INDEX IF NOT EXISTS idx_profiles_inst ON public.profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_profiles_student_id ON public.profiles(student_id);
CREATE INDEX IF NOT EXISTS idx_profiles_mentor_id ON public.profiles(mentor_id);

DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON public.profiles;
CREATE TRIGGER trigger_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.set_current_timestamp_updated_at();

CREATE OR REPLACE FUNCTION public.get_auth_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        (SELECT role FROM public.profiles WHERE id = auth.uid() LIMIT 1),
        auth.role(),
        'anon'
    );
$$;

CREATE OR REPLACE FUNCTION public.get_auth_user_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        (SELECT public.resolve_canonical_institution_id(institution_id::TEXT) FROM public.profiles WHERE id = auth.uid() LIMIT 1),
        'a0000000-0000-0000-0000-000000000001'::uuid
    );
$$;

CREATE OR REPLACE FUNCTION public.get_auth_user_department_code()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE((SELECT department_code FROM public.profiles WHERE id = auth.uid() LIMIT 1), '');
$$;

-- ==============================================================================
-- 5. DYNAMIC DEPARTMENTS (HOD-Managed, Zero Hardcoded Engineering Departments)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id) ON DELETE RESTRICT,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    hod_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    contact_email VARCHAR(255),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_dept_institution_code UNIQUE (institution_id, code)
);

CREATE INDEX IF NOT EXISTS idx_departments_inst ON public.departments(institution_id);
CREATE INDEX IF NOT EXISTS idx_departments_code ON public.departments(code);
CREATE INDEX IF NOT EXISTS idx_departments_status ON public.departments(status);

-- ==============================================================================
-- 6. MENTORS & STUDENTS DOMAIN ENTITIES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.mentors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id) ON DELETE RESTRICT,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    department_code VARCHAR(50),
    mentor_id VARCHAR(50) UNIQUE,
    employee_id VARCHAR(50) UNIQUE,
    name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    designation VARCHAR(100) NOT NULL DEFAULT 'Faculty Mentor',
    academic_years JSONB DEFAULT '[]'::jsonb,
    max_capacity INTEGER NOT NULL DEFAULT 25 CHECK (max_capacity >= 0),
    current_mentee_count INTEGER NOT NULL DEFAULT 0 CHECK (current_mentee_count >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'inactive')),
    office_location VARCHAR(150),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id) ON DELETE RESTRICT,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    department_code VARCHAR(50),
    student_id VARCHAR(50) UNIQUE,
    register_number VARCHAR(50) UNIQUE,
    name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    academic_year VARCHAR(50) NOT NULL DEFAULT 'CRRI / Intern',
    current_semester INTEGER,
    batch_year VARCHAR(20),
    company VARCHAR(255),
    mentor_id TEXT,
    location_id TEXT,
    internship_start_date DATE,
    internship_end_date DATE,
    attendance_rate NUMERIC(5,2) DEFAULT 0.0,
    geofence_compliance NUMERIC(5,2) DEFAULT 0.0,
    risk_level VARCHAR(20) DEFAULT 'low',
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    account_status VARCHAR(30) NOT NULL DEFAULT 'active',
    cgpa NUMERIC(4,2),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_students_dept_code ON public.students(department_code);
CREATE INDEX IF NOT EXISTS idx_students_mentor_id ON public.students(mentor_id);
CREATE INDEX IF NOT EXISTS idx_students_inst ON public.students(institution_id);

-- ==============================================================================
-- 7. INTERNSHIP LOCATIONS & PERMANENT LOCKED SMVMCH GEOFENCE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.internship_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id) ON DELETE RESTRICT,
    location_name VARCHAR(255),
    company_name VARCHAR(255) NOT NULL,
    address TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    geofence_radius_meters DOUBLE PRECISION NOT NULL DEFAULT 150.0,
    internship_start_date DATE,
    internship_end_date DATE,
    monitoring_start_time TIME DEFAULT '08:00:00',
    monitoring_end_time TIME DEFAULT '18:00:00',
    department_code VARCHAR(50) DEFAULT 'ALL',
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_locked BOOLEAN NOT NULL DEFAULT false,
    is_permanent_institutional BOOLEAN NOT NULL DEFAULT false,
    maps_url TEXT,
    locked_by TEXT,
    locked_at TIMESTAMPTZ,
    approved_by TEXT,
    approved_at TIMESTAMPTZ,
    contact_person_name VARCHAR(150),
    contact_person_phone VARCHAR(50),
    contact_person_email VARCHAR(255),
    created_by TEXT,
    updated_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.location_departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    location_id UUID NOT NULL REFERENCES public.internship_locations(id) ON DELETE CASCADE,
    department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_loc_dept UNIQUE (location_id, department_id)
);

CREATE TABLE IF NOT EXISTS public.location_change_history (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    location_id UUID NOT NULL REFERENCES public.internship_locations(id) ON DELETE CASCADE,
    institution_id UUID,
    changed_by TEXT,
    change_type VARCHAR(50) NOT NULL,
    previous_state JSONB,
    new_state JSONB,
    remarks TEXT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_permanent_geofence_radius') THEN
    ALTER TABLE public.internship_locations
    ADD CONSTRAINT chk_permanent_geofence_radius
    CHECK (NOT is_permanent_institutional OR (geofence_radius_meters >= 50.0 AND geofence_radius_meters <= 1000.0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_smvmch_canonical_coordinates') THEN
    ALTER TABLE public.internship_locations
    ADD CONSTRAINT chk_smvmch_canonical_coordinates
    CHECK (
      NOT is_permanent_institutional OR (
        ABS(latitude - 11.9213856) < 0.0000001 AND
        ABS(longitude - 79.6282350) < 0.0000001
      )
    );
  END IF;
END $$;

INSERT INTO public.internship_locations (
    id, institution_id, location_name, company_name, address,
    latitude, longitude, geofence_radius_meters,
    internship_start_date, internship_end_date,
    monitoring_start_time, monitoring_end_time,
    department_code, status, is_active, is_locked, is_permanent_institutional,
    maps_url, locked_by, locked_at, approved_by, approved_at
) VALUES (
    'c0000000-0000-0000-0000-000000000099'::uuid,
    'a0000000-0000-0000-0000-000000000001'::uuid,
    'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
    'Sri Manakula Vinayagar Medical College and Hospital',
    'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
    11.9213856,
    79.6282350,
    150.0,
    '2026-01-01',
    '2026-12-31',
    '08:00:00',
    '18:00:00',
    'ALL',
    'active',
    true,
    true,
    true,
    'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
    'Institutional Governance Authority (SMVMCH)',
    timezone('utc'::text, now()),
    'SMVMCH Governing Council & Dean',
    timezone('utc'::text, now())
) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_protect_permanent_geofence_deletion()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'c0000000-0000-0000-0000-000000000099'::uuid THEN
        RAISE EXCEPTION 'CANNOT_DELETE_PERMANENT_GEOFENCE: Permanent institutional geofence for SMVMCH cannot be deleted.';
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_deletion ON public.internship_locations;
CREATE TRIGGER trg_protect_permanent_geofence_deletion
    BEFORE DELETE ON public.internship_locations
    FOR EACH ROW EXECUTE FUNCTION public.fn_protect_permanent_geofence_deletion();

CREATE OR REPLACE FUNCTION public.fn_protect_permanent_geofence_update()
RETURNS TRIGGER AS $$
DECLARE
    v_caller_uid UUID;
    v_caller_role TEXT;
    v_reason TEXT;
BEGIN
    IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'c0000000-0000-0000-0000-000000000099'::uuid THEN
        IF ABS(NEW.latitude - 11.9213856) > 0.0000001 OR
           ABS(NEW.longitude - 79.6282350) > 0.0000001 OR
           NEW.id IS DISTINCT FROM OLD.id OR
           NEW.institution_id IS DISTINCT FROM OLD.institution_id OR
           NEW.is_permanent_institutional IS DISTINCT FROM TRUE OR
           NEW.is_locked IS DISTINCT FROM TRUE OR
           NEW.status IS DISTINCT FROM 'active' OR
           NEW.is_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'CANNOT_MODIFY_PERMANENT_COORDINATES: Canonical coordinates and identity of SMVMCH permanent geofence are immutable.';
        END IF;

        IF NEW.geofence_radius_meters IS DISTINCT FROM OLD.geofence_radius_meters THEN
            IF NEW.geofence_radius_meters IS NULL OR NEW.geofence_radius_meters < 50.0 OR NEW.geofence_radius_meters > 1000.0 THEN
                RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Radius must be between 50m and 1000m.';
            END IF;

            v_caller_uid := auth.uid();
            IF v_caller_uid IS NOT NULL THEN
                SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_uid;
                IF v_caller_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin') THEN
                    RAISE EXCEPTION 'FORBIDDEN_RADIUS_UPDATE: Only authorized SMVMCH HOD administrators can update geofence radius.';
                END IF;
            END IF;

            v_reason := NULLIF(TRIM(COALESCE(current_setting('app.geofence_change_reason', true), '')), '');
            IF v_reason IS NULL OR LENGTH(v_reason) < 5 THEN
                RAISE EXCEPTION 'CHANGE_REASON_REQUIRED: Radius changes require a justification (minimum 5 characters).';
            END IF;

            INSERT INTO public.location_change_history (
                id, location_id, institution_id, changed_by, change_type, previous_state, new_state, remarks, created_at
            ) VALUES (
                'lch-db-' || gen_random_uuid()::TEXT,
                OLD.id,
                OLD.institution_id,
                COALESCE(v_caller_uid::TEXT, NEW.updated_by, 'SYSTEM_SQL'),
                'geofence_updated',
                jsonb_build_object('geofenceRadiusMeters', OLD.geofence_radius_meters, 'latitude', OLD.latitude, 'longitude', OLD.longitude),
                jsonb_build_object('geofenceRadiusMeters', NEW.geofence_radius_meters, 'latitude', 11.9213856, 'longitude', 79.6282350),
                'Geofence radius updated from ' || OLD.geofence_radius_meters || 'm to ' || NEW.geofence_radius_meters || 'm: ' || v_reason,
                NOW()
            );
        END IF;

        NEW.latitude := 11.9213856;
        NEW.longitude := 79.6282350;
        NEW.is_locked := TRUE;
        NEW.is_permanent_institutional := TRUE;
        NEW.status := 'active';
        NEW.is_active := TRUE;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_update ON public.internship_locations;
CREATE TRIGGER trg_protect_permanent_geofence_update
    BEFORE UPDATE ON public.internship_locations
    FOR EACH ROW EXECUTE FUNCTION public.fn_protect_permanent_geofence_update();

CREATE OR REPLACE FUNCTION public.fn_protect_location_change_history_immutable()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'IMMUTABLE_AUDIT_HISTORY: Location change history records cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_location_change_history_immutable ON public.location_change_history;
CREATE TRIGGER trg_protect_location_change_history_immutable
    BEFORE UPDATE OR DELETE ON public.location_change_history
    FOR EACH ROW EXECUTE FUNCTION public.fn_protect_location_change_history_immutable();

-- ==============================================================================
-- 8. INTERNSHIPS, ASSIGNMENTS, ATTENDANCE, VERIFICATIONS, NOTIFICATIONS, AUDIT
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.internship_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id),
    department_id UUID REFERENCES public.departments(id),
    name VARCHAR(150) NOT NULL,
    academic_year VARCHAR(50),
    start_date DATE,
    end_date DATE,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.internship_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid REFERENCES public.institutions(id),
    department_id UUID REFERENCES public.departments(id),
    batch_id UUID REFERENCES public.internship_batches(id) ON DELETE SET NULL,
    batch_name VARCHAR(100),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    mentor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    location_id UUID REFERENCES public.internship_locations(id) ON DELETE SET NULL,
    role_title VARCHAR(150) NOT NULL DEFAULT 'Medical Intern',
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '90 days')::date,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'terminated')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.student_daily_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    log_date DATE NOT NULL DEFAULT CURRENT_DATE,
    hours_worked DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    work_summary TEXT NOT NULL,
    blockers_faced TEXT,
    review_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'needs_revision')),
    mentor_feedback TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.attendance_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid,
    assignment_id UUID REFERENCES public.internship_assignments(id) ON DELETE SET NULL,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_name VARCHAR(255),
    department_code VARCHAR(50) DEFAULT 'ALL',
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    check_in_at TIMESTAMPTZ,
    check_out_at TIMESTAMPTZ,
    scheduled_start_time TIME DEFAULT '08:00:00',
    scheduled_end_time TIME DEFAULT '18:00:00',
    check_in_location_id UUID REFERENCES public.internship_locations(id) ON DELETE SET NULL,
    check_out_location_id UUID REFERENCES public.internship_locations(id) ON DELETE SET NULL,
    location_name VARCHAR(255),
    total_hours NUMERIC(5,2) DEFAULT 0.0,
    required_hours NUMERIC(5,2) DEFAULT 8.0,
    status VARCHAR(30) NOT NULL DEFAULT 'present',
    is_verified BOOLEAN NOT NULL DEFAULT false,
    geofence_status VARCHAR(30) DEFAULT 'pending',
    check_in_distance_meters DOUBLE PRECISION,
    check_out_distance_meters DOUBLE PRECISION,
    compliance_rate NUMERIC(5,2) DEFAULT 100.0,
    offline_queued BOOLEAN DEFAULT false,
    client_timestamp TIMESTAMPTZ,
    notes TEXT,
    exception_reason TEXT,
    mentor_reviewed_at TIMESTAMPTZ,
    mentor_reviewed_by UUID,
    created_by UUID,
    updated_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_student_session_date UNIQUE (student_id, session_date)
);

CREATE TABLE IF NOT EXISTS public.location_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.attendance_sessions(id) ON DELETE SET NULL,
    assignment_id UUID REFERENCES public.internship_assignments(id) ON DELETE SET NULL,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    location_id UUID REFERENCES public.internship_locations(id) ON DELETE SET NULL,
    event_type VARCHAR(30) NOT NULL DEFAULT 'random_ping',
    requested_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    responded_at TIMESTAMPTZ,
    captured_latitude DOUBLE PRECISION,
    captured_longitude DOUBLE PRECISION,
    captured_location geography(Point, 4326),
    accuracy_meters DOUBLE PRECISION,
    distance_to_center_meters DOUBLE PRECISION,
    is_within_geofence BOOLEAN,
    is_mock_location BOOLEAN NOT NULL DEFAULT false,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    device_metadata JSONB DEFAULT '{}'::jsonb,
    remarks TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.verification_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID REFERENCES public.internship_assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_date DATE NOT NULL DEFAULT CURRENT_DATE,
    check_index INT,
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED',
    result_state TEXT,
    distance_meters DOUBLE PRECISION,
    completed_at TIMESTAMPTZ,
    failure_reason TEXT,
    verification_id UUID REFERENCES public.location_verifications(id) ON DELETE SET NULL,
    dispatched_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_schedules_student_date_check
    ON public.verification_schedules(student_id, target_date, check_index)
    WHERE check_index IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    notification_type VARCHAR(50) NOT NULL DEFAULT 'system_announcement',
    category VARCHAR(50) DEFAULT 'system',
    action_url VARCHAR(255),
    payload JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    attendance_reminders BOOLEAN NOT NULL DEFAULT true,
    verification_updates BOOLEAN NOT NULL DEFAULT true,
    geofence_alerts BOOLEAN NOT NULL DEFAULT true,
    institutional_announcements BOOLEAN NOT NULL DEFAULT true,
    security_alerts BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.fcm_device_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    device_id VARCHAR(255) NOT NULL,
    token TEXT NOT NULL,
    platform VARCHAR(20) NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_user_device UNIQUE (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    institution_id UUID,
    actor_id TEXT,
    actor_role TEXT,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id VARCHAR(150),
    resource_type VARCHAR(100),
    resource_id VARCHAR(150),
    old_values JSONB,
    new_values JSONB,
    details JSONB,
    status VARCHAR(30) DEFAULT 'SUCCESS',
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    actor_id TEXT,
    action VARCHAR(100) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.report_export_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    institution_id UUID,
    exported_by TEXT,
    report_type VARCHAR(100),
    format VARCHAR(20),
    record_count INT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.institution_registration_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_name VARCHAR(255) NOT NULL,
    institution_code VARCHAR(50) NOT NULL,
    contact_email VARCHAR(255) NOT NULL,
    status VARCHAR(30) DEFAULT 'pending',
    payload JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.institution_lifecycle_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID,
    action VARCHAR(100) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.system_health_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status VARCHAR(30) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 9. AUTHORITATIVE PL/pgSQL RPC FUNCTIONS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.get_public_registration_departments(
    p_institution_id UUID DEFAULT 'a0000000-0000-0000-0000-000000000001'::uuid
)
RETURNS TABLE (id UUID, code VARCHAR, name VARCHAR)
LANGUAGE sql
STABLE
AS $$
    SELECT d.id, d.code, d.name
    FROM public.departments d
    WHERE d.status = 'active'
      AND public.resolve_canonical_institution_id(d.institution_id::TEXT) = public.resolve_canonical_institution_id(p_institution_id::TEXT)
    ORDER BY d.code ASC;
$$;

CREATE OR REPLACE FUNCTION public.complete_initial_password_change()
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;
    UPDATE public.profiles SET must_change_password = false, updated_at = NOW() WHERE id = v_uid;
    UPDATE auth.users
    SET raw_app_meta_data = raw_app_meta_data || '{"must_change_password": false}'::jsonb,
        raw_user_meta_data = raw_user_meta_data || '{"must_change_password": false}'::jsonb,
        updated_at = NOW()
    WHERE id = v_uid;
    RETURN jsonb_build_object('success', true, 'user_id', v_uid);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_canonical_geofence()
RETURNS JSONB AS $$
DECLARE
    v_loc RECORD;
BEGIN
    SELECT id, institution_id, location_name, address, latitude, longitude,
           geofence_radius_meters, maps_url, monitoring_start_time, monitoring_end_time,
           is_permanent_institutional, is_locked, status, updated_at
    INTO v_loc
    FROM public.internship_locations
    WHERE id = 'c0000000-0000-0000-0000-000000000099'::uuid OR is_permanent_institutional = TRUE
    ORDER BY is_permanent_institutional DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'id', 'c0000000-0000-0000-0000-000000000099',
            'institution_id', 'a0000000-0000-0000-0000-000000000001',
            'location_name', 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
            'latitude', 11.9213856,
            'longitude', 79.6282350,
            'geofence_radius_meters', 150,
            'maps_url', 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
            'is_permanent_institutional', true,
            'is_locked', true
        );
    END IF;

    RETURN jsonb_build_object(
        'id', v_loc.id,
        'institution_id', v_loc.institution_id,
        'location_name', v_loc.location_name,
        'address', v_loc.address,
        'latitude', 11.9213856,
        'longitude', 79.6282350,
        'geofence_radius_meters', v_loc.geofence_radius_meters,
        'maps_url', COALESCE(v_loc.maps_url, 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'),
        'monitoring_start_time', v_loc.monitoring_start_time,
        'monitoring_end_time', v_loc.monitoring_end_time,
        'is_permanent_institutional', true,
        'is_locked', true,
        'status', v_loc.status,
        'updated_at', v_loc.updated_at
    );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.generate_daily_verification_schedule(
    p_student_id UUID,
    p_assignment_id UUID DEFAULT NULL,
    p_target_date DATE DEFAULT CURRENT_DATE,
    p_start_time TIME DEFAULT '09:00:00',
    p_end_time TIME DEFAULT '17:00:00'
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_existing_count INT;
    v_total_minutes INT;
    v_stratum_minutes INT;
    v_window_duration INT := 15;
    v_offset INT;
    v_start_ts TIMESTAMPTZ;
    v_end_ts TIMESTAMPTZ;
    v_i INT;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    IF v_caller <> p_student_id AND v_caller_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor') THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot generate verification schedule for another user.';
    END IF;

    SELECT COUNT(*) INTO v_existing_count
    FROM public.verification_schedules
    WHERE student_id = p_student_id AND target_date = p_target_date AND check_index BETWEEN 1 AND 5;

    IF v_existing_count = 5 THEN
        RETURN jsonb_build_object('generated', false, 'existing', true, 'count', 5, 'target_date', p_target_date);
    END IF;

    DELETE FROM public.verification_schedules WHERE student_id = p_student_id AND target_date = p_target_date;

    v_total_minutes := GREATEST(100, EXTRACT(EPOCH FROM (p_end_time - p_start_time))::INT / 60);
    v_stratum_minutes := v_total_minutes / 5;

    FOR v_i IN 1..5 LOOP
        v_offset := ((v_i - 1) * v_stratum_minutes) + floor(random() * GREATEST(1, v_stratum_minutes - v_window_duration))::INT;
        v_start_ts := ((p_target_date::TEXT || ' ' || p_start_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata') + (v_offset || ' minutes')::INTERVAL;
        v_end_ts := v_start_ts + (v_window_duration || ' minutes')::INTERVAL;

        INSERT INTO public.verification_schedules (
            id, student_id, assignment_id, target_date, check_index, window_start, window_end, status
        ) VALUES (
            gen_random_uuid(), p_student_id, p_assignment_id, p_target_date, v_i, v_start_ts, v_end_ts, 'SCHEDULED'
        );
    END LOOP;

    RETURN jsonb_build_object('generated', true, 'existing', false, 'count', 5, 'target_date', p_target_date);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.get_student_attendance_session_progress(
    p_student_id UUID,
    p_target_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_is_student BOOLEAN;
    v_checks JSONB;
    v_total INT := 0;
    v_inside INT := 0;
    v_outside INT := 0;
    v_tech_fail INT := 0;
    v_final_status TEXT := 'IN_PROGRESS';
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    v_is_student := (v_caller_role = 'student' OR (v_caller = p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin')));

    IF v_caller <> p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Unauthorized access to student verification progress.';
    END IF;

    SELECT
        COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', s.id,
                'check_index', s.check_index,
                'status', s.status,
                'result_state', s.result_state,
                'distance_meters', s.distance_meters,
                'completed_at', s.completed_at,
                'failure_reason', s.failure_reason,
                'window_start', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_start END,
                'window_end', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_end END
            )
            ORDER BY s.check_index ASC
        ), '[]'::jsonb),
        COUNT(*),
        COUNT(*) FILTER (WHERE s.result_state = 'WITHIN_GEOFENCE'),
        COUNT(*) FILTER (WHERE s.result_state = 'OUTSIDE_GEOFENCE'),
        COUNT(*) FILTER (WHERE s.result_state IN ('LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'TECHNICAL_FAILURE'))
    INTO v_checks, v_total, v_inside, v_outside, v_tech_fail
    FROM public.verification_schedules s
    WHERE s.student_id = p_student_id AND s.target_date = p_target_date AND s.check_index BETWEEN 1 AND 5;

    IF v_outside > 0 THEN
        v_final_status := 'ABSENT';
    ELSIF v_tech_fail > 0 THEN
        v_final_status := 'PENDING_REVIEW';
    ELSIF v_total = 5 AND v_inside = 5 THEN
        v_final_status := 'PRESENT';
    ELSE
        v_final_status := 'IN_PROGRESS';
    END IF;

    RETURN jsonb_build_object(
        'student_id', p_student_id,
        'target_date', p_target_date,
        'total_checks', v_total,
        'completed_checks', v_inside + v_outside + v_tech_fail,
        'inside_count', v_inside,
        'outside_count', v_outside,
        'technical_failure_count', v_tech_fail,
        'attendance_status', v_final_status,
        'checks', v_checks
    );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.submit_geofence_check_result(
    p_schedule_id UUID,
    p_captured_latitude DOUBLE PRECISION,
    p_captured_longitude DOUBLE PRECISION,
    p_accuracy_meters DOUBLE PRECISION,
    p_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    p_gps_available BOOLEAN DEFAULT true,
    p_permission_granted BOOLEAN DEFAULT true,
    p_is_mock_location BOOLEAN DEFAULT false,
    p_connectivity_status TEXT DEFAULT 'WIFI',
    p_failure_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_sched RECORD;
    v_distance_meters DOUBLE PRECISION := NULL;
    v_radius_meters DOUBLE PRECISION := 150.0;
    v_result_state TEXT;
    v_message TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_dlat DOUBLE PRECISION;
    v_dlon DOUBLE PRECISION;
    v_a DOUBLE PRECISION;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    SELECT * INTO v_sched FROM public.verification_schedules WHERE id = p_schedule_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Verification check schedule not found.';
    END IF;
    IF v_sched.student_id <> v_caller THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot submit verification check for another student.';
    END IF;

    IF v_sched.result_state IS NOT NULL AND v_sched.completed_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'id', v_sched.id, 'check_index', v_sched.check_index, 'result_state', v_sched.result_state,
            'distance_meters', v_sched.distance_meters, 'idempotent_replay', true,
            'message', 'Check already finalized; duplicate submission ignored.'
        );
    END IF;

    IF p_timestamp > (v_now + INTERVAL '60 seconds') THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Future-dated GPS timestamp rejected.';
    ELSIF p_timestamp < (v_now - INTERVAL '10 minutes') THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Stale GPS timestamp rejected (exceeded freshness window).';
    ELSIF p_is_mock_location THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Mock location provider detected. Physical GPS required.';
    ELSIF NOT p_permission_granted THEN
        v_result_state := 'PERMISSION_DENIED';
        v_message := COALESCE(p_failure_reason, 'Location permission not granted.');
    ELSIF NOT p_gps_available OR p_captured_latitude IS NULL OR p_captured_longitude IS NULL THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := COALESCE(p_failure_reason, 'GPS location unavailable.');
    ELSE
        SELECT geofence_radius_meters INTO v_radius_meters
        FROM public.internship_locations
        WHERE id = 'c0000000-0000-0000-0000-000000000099'::uuid OR is_permanent_institutional = TRUE
        ORDER BY is_permanent_institutional DESC LIMIT 1;
        v_radius_meters := COALESCE(v_radius_meters, 150.0);

        v_dlat := radians(p_captured_latitude - 11.9213856);
        v_dlon := radians(p_captured_longitude - 79.6282350);
        v_a := sin(v_dlat / 2)^2 + cos(radians(11.9213856)) * cos(radians(p_captured_latitude)) * sin(v_dlon / 2)^2;
        v_distance_meters := 6371000.0 * 2.0 * atan2(sqrt(v_a), sqrt(1.0 - v_a));

        IF v_distance_meters <= v_radius_meters THEN
            v_result_state := 'WITHIN_GEOFENCE';
            v_message := 'You are inside the institutional attendance zone.';
        ELSE
            v_result_state := 'OUTSIDE_GEOFENCE';
            v_message := 'You are currently outside the institutional attendance zone.';
        END IF;
    END IF;

    UPDATE public.verification_schedules
    SET status = CASE WHEN v_result_state IN ('WITHIN_GEOFENCE', 'OUTSIDE_GEOFENCE') THEN 'VERIFIED' ELSE 'TECHNICAL_FAILURE' END,
        result_state = v_result_state,
        distance_meters = v_distance_meters,
        completed_at = v_now,
        failure_reason = CASE WHEN v_result_state IN ('WITHIN_GEOFENCE', 'OUTSIDE_GEOFENCE') THEN NULL ELSE v_message END,
        updated_at = v_now
    WHERE id = p_schedule_id;

    RETURN jsonb_build_object(
        'id', v_sched.id, 'check_index', v_sched.check_index, 'result_state', v_result_state,
        'distance_meters', v_distance_meters, 'geofence_radius_meters', v_radius_meters,
        'idempotent_replay', false, 'message', v_message
    );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.review_attendance_exception(
    p_student_id UUID,
    p_target_date DATE,
    p_new_status TEXT,
    p_reason TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_clean_reason TEXT := NULLIF(TRIM(COALESCE(p_reason, '')), '');
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;
    v_caller_role := public.get_auth_user_role();
    IF v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Only authorized mentors or HODs can review attendance exceptions.';
    END IF;
    IF p_new_status NOT IN ('PRESENT', 'ABSENT', 'PENDING_REVIEW') THEN
        RAISE EXCEPTION 'INVALID_STATUS: Status must be PRESENT, ABSENT, or PENDING_REVIEW.';
    END IF;
    IF v_clean_reason IS NULL OR LENGTH(v_clean_reason) < 5 THEN
        RAISE EXCEPTION 'REASON_REQUIRED: Attendance review requires a documented reason (minimum 5 characters).';
    END IF;

    INSERT INTO public.audit_logs (
        actor_id, actor_role, action, resource_type, resource_id, entity_type, entity_id, details, new_values, status
    ) VALUES (
        v_caller::TEXT, v_caller_role, 'ATTENDANCE_EXCEPTION_REVIEW', 'AttendanceSession',
        p_student_id::TEXT || ':' || p_target_date::TEXT, 'AttendanceSession',
        p_student_id::TEXT || ':' || p_target_date::TEXT,
        jsonb_build_object('student_id', p_student_id, 'target_date', p_target_date, 'new_status', p_new_status, 'reason', v_clean_reason),
        jsonb_build_object('student_id', p_student_id, 'target_date', p_target_date, 'new_status', p_new_status, 'reason', v_clean_reason),
        'SUCCESS'
    );

    RETURN jsonb_build_object(
        'success', true, 'student_id', p_student_id, 'target_date', p_target_date,
        'new_status', p_new_status, 'reason', v_clean_reason, 'reviewed_by', v_caller
    );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.update_smvmch_geofence_radius(
    p_new_radius DOUBLE PRECISION,
    p_reason TEXT
)
RETURNS public.internship_locations
LANGUAGE plpgsql
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT;
    v_updated public.internship_locations;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required to update SMVMCH geofence radius.';
    END IF;
    SELECT role INTO v_role FROM public.profiles WHERE id = v_uid;
    IF v_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN_RADIUS_UPDATE: Only authorized SMVMCH HOD administrators can update geofence radius.';
    END IF;
    IF p_new_radius IS NULL OR p_new_radius < 50.0 OR p_new_radius > 1000.0 THEN
        RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Geofence radius must be between 50m and 1000m.';
    END IF;
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 5 THEN
        RAISE EXCEPTION 'CHANGE_REASON_REQUIRED: Justification (minimum 5 characters) is required.';
    END IF;

    PERFORM set_config('app.geofence_change_reason', TRIM(p_reason), true);

    UPDATE public.internship_locations
    SET geofence_radius_meters = p_new_radius,
        updated_by = v_uid::TEXT,
        updated_at = NOW()
    WHERE id = 'c0000000-0000-0000-0000-000000000099'::uuid
    RETURNING * INTO v_updated;

    RETURN v_updated;
END;
$$;
