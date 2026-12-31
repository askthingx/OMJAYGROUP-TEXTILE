-- ============================================================================
-- Module:  design
-- Date:    2026-12-31
-- Changes: designs get an optional category, stored as 1 to 4 (names are in src/lib/i18n.ts)
-- ============================================================================

ALTER TABLE designs ADD COLUMN IF NOT EXISTS category smallint CHECK (category BETWEEN 1 AND 4);
