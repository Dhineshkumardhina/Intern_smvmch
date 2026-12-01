-- ==============================================================================
-- 003: Neon-backed profile avatar object storage table
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.storage_objects (
    bucket TEXT NOT NULL,
    object_path TEXT NOT NULL,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    content_base64 TEXT NOT NULL,
    size_bytes INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    PRIMARY KEY (bucket, object_path)
);
