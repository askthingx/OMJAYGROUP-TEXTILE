-- ============================================================================
-- Module:  challan
-- Date:    2026-12-31
-- Changes: each design line of a challan gets its category, 1 to 4 (old lines stay empty)
-- ============================================================================

ALTER TABLE challan_items ADD COLUMN IF NOT EXISTS category smallint CHECK (category BETWEEN 1 AND 4);
