-- 004: Ensure departments.max_student_capacity column exists for Flutter department manager
ALTER TABLE public.departments
    ADD COLUMN IF NOT EXISTS max_student_capacity INTEGER DEFAULT 120;
