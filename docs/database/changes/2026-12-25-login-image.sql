-- ============================================================================
-- Module:  settings
-- Date:    2026-12-25
-- Changes: login_image, the sign-in picture the super admin uploads. No row means the built-in picture.
-- ============================================================================

CREATE TABLE IF NOT EXISTS login_image (
  id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data       bytea,
  mime       varchar(30),
  updated_at timestamptz NOT NULL DEFAULT now()
);
