-- ============================================================================
-- Module:  <module, e.g. core / challan / users>
-- Date:    <YYYY-MM-DD>
-- Changes: <one line per change>
-- ============================================================================
-- Copy to YYYY-MM-DD-<module>-<short-desc>.sql. One file per date; add later changes at the bottom.
-- Never DELETE business rows: tables use deleted_at and deleted_by.

BEGIN;

-- ALTER TABLE clients ADD COLUMN IF NOT EXISTS city varchar(60);

COMMIT;
