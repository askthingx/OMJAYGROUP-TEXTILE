-- ============================================================================
-- Module:  uploads
-- Date:    2026-12-24
-- Changes: old_outlets: outlet ids of the old app; the current one is the first folder of new uploads
-- ============================================================================
CREATE TABLE IF NOT EXISTS old_outlets (
  outlet_id text PRIMARY KEY,
  name text NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  -- Filled while the outlet is one the data import brought over; empty for a typed one.
  imported_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT old_outlets_id_check CHECK (outlet_id ~ '^[A-Za-z0-9_-]{1,64}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS old_outlets_one_current ON old_outlets (is_current) WHERE is_current;
