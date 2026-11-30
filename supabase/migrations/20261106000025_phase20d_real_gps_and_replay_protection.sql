-- ==============================================================================
-- PHASE 20D: REAL DEVICE GPS INTEGRATION & REPLAY ATTACK PROTECTION MIGRATION
-- Sri Manakula Vinayagar Engineering College (SMVEC)
--
-- Capabilities:
-- 1. Anti-Tampering: Hardware Mock-Location / Mock GPS Provider Detection
-- 2. Anti-Replay: Timestamp Freshness Window & Duplicate Submission Shield
-- 3. Safety Rule Preservation: GPS/Network/Permission failures are NEVER OUTSIDE_GEOFENCE
-- 4. Upgraded verify_student_geofence RPC supporting p_is_mock_location
-- 5. Strict Historical Audit Trail Immutability
-- ==============================================================================

SET search_path TO public, extensions;

-- 1. Ensure is_mock_location exists on location_verifications
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND table_name = 'location_verifications' 
          AND column_name = 'is_mock_location'
    ) THEN
        ALTER TABLE public.location_verifications
        ADD COLUMN is_mock_location BOOLEAN NOT NULL DEFAULT false;
    END IF;
END $$;

-- 2. Create partial unique index to prevent duplicate telemetry replay attacks
CREATE UNIQUE INDEX IF NOT EXISTS idx_verifications_anti_replay
    ON public.location_verifications(student_id, assignment_id, requested_at, captured_latitude, captured_longitude)
    WHERE captured_latitude IS NOT NULL AND captured_longitude IS NOT NULL;

-- 3. Upgraded Geospatial Verification RPC: verify_student_geofence
CREATE OR REPLACE FUNCTION public.verify_student_geofence(
    p_student_id UUID,
    p_assignment_id UUID,
    p_captured_latitude DOUBLE PRECISION,
    p_captured_longitude DOUBLE PRECISION,
    p_accuracy_meters DOUBLE PRECISION,
    p_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    p_connectivity_status VARCHAR(20) DEFAULT 'WIFI',
    p_gps_available BOOLEAN DEFAULT true,
    p_permission_granted BOOLEAN DEFAULT true,
    p_consent_given BOOLEAN DEFAULT true,
    p_battery_status VARCHAR(40) DEFAULT 'OPTIMIZED',
    p_event_type VARCHAR(30) DEFAULT 'check_in',
    p_session_id UUID DEFAULT NULL,
    p_is_mock_location BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_assignment RECORD;
    v_location RECORD;
    v_assigned_point geography;
    v_captured_point geography;
    v_distance_meters DOUBLE PRECISION;
    v_geofence_radius DOUBLE PRECISION;
    v_result_state VARCHAR(40);
    v_accuracy_threshold CONSTANT DOUBLE PRECISION := 65.0; -- Max allowable horizontal accuracy error in meters
    v_current_time TIME;
    v_is_within_window BOOLEAN := true;
    v_verification_id UUID;
    v_record JSONB;
    v_existing RECORD;
BEGIN
    -- 0. Anti-Replay Duplicate Telemetry Check
    IF p_captured_latitude IS NOT NULL AND p_captured_longitude IS NOT NULL THEN
        SELECT * INTO v_existing
        FROM public.location_verifications
        WHERE student_id = p_student_id
          AND assignment_id = p_assignment_id
          AND requested_at = p_timestamp
          AND captured_latitude = p_captured_latitude
          AND captured_longitude = p_captured_longitude
        LIMIT 1;

        IF FOUND THEN
            -- Return existing immutable verification to prevent replay duplication
            RETURN jsonb_build_object(
                'id', v_existing.id,
                'student_id', v_existing.student_id,
                'assignment_id', v_existing.assignment_id,
                'latitude', v_existing.captured_latitude,
                'longitude', v_existing.captured_longitude,
                'accuracy', v_existing.accuracy_meters,
                'timestamp', v_existing.requested_at,
                'distance_from_assigned_location', v_existing.distance_to_center_meters,
                'geofence_radius', v_existing.geofence_radius_meters,
                'verification_result', v_existing.verification_result,
                'connectivity_status', v_existing.connectivity_status,
                'consent_verified', v_existing.consent_verified,
                'within_monitoring_window', v_existing.within_monitoring_window,
                'is_replay', true
            );
        END IF;
    END IF;

    -- 1. Anti-Surveillance & Consent Check (DPDP Act 2023 Compliance)
    IF NOT p_consent_given THEN
        v_result_state := 'PERMISSION_DENIED';
        INSERT INTO public.location_verifications (
            assignment_id, student_id, session_id, event_type,
            requested_at, responded_at, connectivity_status,
            battery_optimization_status, consent_verified,
            within_monitoring_window, verification_result, remarks,
            is_mock_location
        ) VALUES (
            p_assignment_id, p_student_id, p_session_id, p_event_type,
            p_timestamp, p_timestamp, p_connectivity_status,
            p_battery_status, false, false, 'PERMISSION_DENIED',
            'Verification halted: Informed user consent not granted (DPDP Section 6)',
            p_is_mock_location
        ) RETURNING id INTO v_verification_id;

        RETURN jsonb_build_object(
            'id', v_verification_id,
            'student_id', p_student_id,
            'assignment_id', p_assignment_id,
            'verification_result', 'PERMISSION_DENIED',
            'message', 'Informed consent is required for location collection.'
        );
    END IF;

    -- 2. Anti-Tampering Check: Mock Location Provider Detection
    IF p_is_mock_location THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        INSERT INTO public.location_verifications (
            assignment_id, student_id, session_id, event_type,
            requested_at, responded_at, captured_latitude, captured_longitude,
            accuracy_meters, connectivity_status, battery_optimization_status,
            consent_verified, within_monitoring_window, verification_result,
            status, remarks, is_mock_location
        ) VALUES (
            p_assignment_id, p_student_id, p_session_id, p_event_type,
            p_timestamp, p_timestamp, p_captured_latitude, p_captured_longitude,
            p_accuracy_meters, p_connectivity_status, p_battery_status,
            true, true, 'LOCATION_UNAVAILABLE',
            'spoof_detected',
            'Verification rejected: Mock location provider detected. Physical GPS sensor telemetry is required.',
            true
        ) RETURNING id INTO v_verification_id;

        RETURN jsonb_build_object(
            'id', v_verification_id,
            'student_id', p_student_id,
            'assignment_id', p_assignment_id,
            'verification_result', 'LOCATION_UNAVAILABLE',
            'status', 'spoof_detected',
            'message', 'Mock location provider detected; physical device GPS is required.'
        );
    END IF;

    -- 3. Anti-Replay: Telemetry Timestamp Freshness Check
    IF (p_timestamp > timezone('utc'::text, now()) + interval '2 minutes') OR
       (p_timestamp < timezone('utc'::text, now()) - interval '15 minutes') THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        INSERT INTO public.location_verifications (
            assignment_id, student_id, session_id, event_type,
            requested_at, responded_at, captured_latitude, captured_longitude,
            accuracy_meters, connectivity_status, battery_optimization_status,
            consent_verified, within_monitoring_window, verification_result,
            remarks, is_mock_location
        ) VALUES (
            p_assignment_id, p_student_id, p_session_id, p_event_type,
            p_timestamp, p_timestamp, p_captured_latitude, p_captured_longitude,
            p_accuracy_meters, p_connectivity_status, p_battery_status,
            true, true, 'LOCATION_UNAVAILABLE',
            'Verification rejected: Telemetry timestamp out of allowable window (possible replay or clock tampering).',
            false
        ) RETURNING id INTO v_verification_id;

        RETURN jsonb_build_object(
            'id', v_verification_id,
            'student_id', p_student_id,
            'assignment_id', p_assignment_id,
            'verification_result', 'LOCATION_UNAVAILABLE',
            'message', 'Telemetry timestamp freshness validation failed.'
        );
    END IF;

    -- 4. Retrieve Assignment and Assigned Workplace Location
    SELECT * INTO v_assignment
    FROM public.internship_assignments
    WHERE id = p_assignment_id AND student_id = p_student_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active internship assignment % not found for student %', p_assignment_id, p_student_id;
    END IF;

    SELECT * INTO v_location
    FROM public.internship_locations
    WHERE id = v_assignment.location_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Workplace internship location % not found', v_assignment.location_id;
    END IF;

    v_geofence_radius := COALESCE(v_location.geofence_radius_meters, 200.0);

    -- 5. Anti-Surveillance Monitoring Period Check
    v_current_time := (p_timestamp AT TIME ZONE 'Asia/Kolkata')::time;
    IF v_assignment.monitoring_start_time IS NOT NULL AND v_assignment.monitoring_end_time IS NOT NULL THEN
        IF v_current_time < v_assignment.monitoring_start_time OR v_current_time > v_assignment.monitoring_end_time THEN
            v_is_within_window := false;
        END IF;
    END IF;

    -- 6. Apply Safety Rules & Device State Discrimination
    -- CRITICAL SAFETY RULE: Never classify GPS failure, network failure, permission denial or unavailable location as OUTSIDE_GEOFENCE
    IF p_connectivity_status = 'NONE' THEN
        v_result_state := 'NETWORK_UNAVAILABLE';
    ELSIF NOT p_permission_granted THEN
        v_result_state := 'PERMISSION_DENIED';
    ELSIF NOT p_gps_available THEN
        v_result_state := 'GPS_DISABLED';
    ELSIF p_captured_latitude IS NULL OR p_captured_longitude IS NULL THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
    ELSIF p_accuracy_meters IS NOT NULL AND p_accuracy_meters > v_accuracy_threshold THEN
        v_result_state := 'LOW_ACCURACY';
    ELSE
        -- 7. Calculate Precise Geospatial Distance using PostGIS geography
        v_assigned_point := ST_SetSRID(ST_MakePoint(v_location.longitude, v_location.latitude), 4326)::geography;
        v_captured_point := ST_SetSRID(ST_MakePoint(p_captured_longitude, p_captured_latitude), 4326)::geography;
        v_distance_meters := ST_Distance(v_assigned_point, v_captured_point);

        IF v_distance_meters <= v_geofence_radius THEN
            v_result_state := 'WITHIN_GEOFENCE';
        ELSE
            -- Only high-confidence genuine physical measurements can trigger OUTSIDE_GEOFENCE
            v_result_state := 'OUTSIDE_GEOFENCE';
        END IF;
    END IF;

    -- 8. Store Immutable Verification Record
    INSERT INTO public.location_verifications (
        assignment_id,
        student_id,
        session_id,
        location_id,
        event_type,
        requested_at,
        responded_at,
        captured_latitude,
        captured_longitude,
        accuracy_meters,
        distance_to_center_meters,
        geofence_radius_meters,
        connectivity_status,
        battery_optimization_status,
        consent_verified,
        consent_timestamp,
        within_monitoring_window,
        verification_result,
        remarks,
        verified_at,
        is_mock_location
    ) VALUES (
        p_assignment_id,
        p_student_id,
        p_session_id,
        v_assignment.location_id,
        p_event_type,
        p_timestamp,
        p_timestamp,
        p_captured_latitude,
        p_captured_longitude,
        p_accuracy_meters,
        v_distance_meters,
        v_geofence_radius,
        p_connectivity_status,
        p_battery_status,
        p_consent_given,
        p_timestamp,
        v_is_within_window,
        v_result_state,
        CASE 
            WHEN v_result_state = 'WITHIN_GEOFENCE' THEN 'Device verified within approved workplace geofence radius.'
            WHEN v_result_state = 'OUTSIDE_GEOFENCE' THEN format('Device outside workplace geofence (Distance: %s m, Allowed: %s m).', round(v_distance_meters::numeric, 1), v_geofence_radius)
            WHEN v_result_state = 'LOW_ACCURACY' THEN format('Location rejected due to low GPS accuracy (Accuracy: %s m > Threshold: %s m).', round(p_accuracy_meters::numeric, 1), v_accuracy_threshold)
            WHEN v_result_state = 'GPS_DISABLED' THEN 'Device location services/GPS sensor switched off.'
            WHEN v_result_state = 'NETWORK_UNAVAILABLE' THEN 'Network offline; device could not transmit telemetric verification.'
            WHEN v_result_state = 'PERMISSION_DENIED' THEN 'Location permission not granted by device user.'
            ELSE 'Location unavailable or timed out.'
        END,
        CASE WHEN v_result_state = 'WITHIN_GEOFENCE' THEN p_timestamp ELSE NULL END,
        p_is_mock_location
    )
    RETURNING jsonb_build_object(
        'id', id,
        'student_id', student_id,
        'assignment_id', assignment_id,
        'latitude', captured_latitude,
        'longitude', captured_longitude,
        'accuracy', accuracy_meters,
        'timestamp', requested_at,
        'distance_from_assigned_location', distance_to_center_meters,
        'geofence_radius', geofence_radius_meters,
        'verification_result', verification_result,
        'connectivity_status', connectivity_status,
        'consent_verified', consent_verified,
        'within_monitoring_window', within_monitoring_window,
        'is_mock_location', is_mock_location
    ) INTO v_record;

    RETURN v_record;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execution permissions
GRANT EXECUTE ON FUNCTION public.verify_student_geofence(UUID, UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, VARCHAR, BOOLEAN, BOOLEAN, BOOLEAN, VARCHAR, VARCHAR, UUID, BOOLEAN) TO authenticated;
