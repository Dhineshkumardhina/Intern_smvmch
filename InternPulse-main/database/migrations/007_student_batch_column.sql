-- ==============================================================================
-- 007: Student Batch Selection Support (batch_name on students & profiles)
-- ==============================================================================

ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS batch_name VARCHAR(100);

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS batch_name VARCHAR(100);
