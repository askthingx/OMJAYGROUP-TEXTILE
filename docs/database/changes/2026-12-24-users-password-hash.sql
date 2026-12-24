-- ============================================================================
-- Module:  users
-- Date:    2026-12-24
-- Changes: passwords already stored as plain text become bcrypt hashes. Everyone keeps the same password.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Rows already holding a hash are left as they are.
UPDATE users SET password = crypt(password, gen_salt('bf', 10))
WHERE password !~ '^[$]2[abxy][$][0-9]{2}[$][./A-Za-z0-9]{53}$';
