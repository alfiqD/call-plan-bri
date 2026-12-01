-- =========================================================
-- e-VisitBRI
-- REPAIR: Lengkapi kolom audit_logs
-- Migration: 20261201000003
-- =========================================================

BEGIN;

ALTER TABLE public.audit_logs
    ADD COLUMN IF NOT EXISTS actor_email TEXT,
    ADD COLUMN IF NOT EXISTS actor_name TEXT,
    ADD COLUMN IF NOT EXISTS actor_role TEXT;

COMMIT;

-- Refresh schema cache PostgREST
NOTIFY pgrst, 'reload schema';