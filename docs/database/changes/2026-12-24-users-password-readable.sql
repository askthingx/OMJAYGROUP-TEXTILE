-- ============================================================================
-- Module:  users
-- Date:    2026-12-24
-- Changes: users.password_readable, the password encrypted with PASSWORD_VIEW_KEY, so that whoever may reset it can
--          see it. Signing in still uses the hash in users.password. Empty for passwords set before this change.
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_readable text;
