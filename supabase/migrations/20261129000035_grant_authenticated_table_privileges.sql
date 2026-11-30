-- ==============================================================================
-- Migration: 20261129000035_grant_authenticated_table_privileges.sql
-- Description: Grant standard table and sequence privileges to authenticated role
--              on public schema tables (access remains strictly enforced by RLS).
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO authenticated, anon;
GRANT USAGE ON SCHEMA extensions TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
