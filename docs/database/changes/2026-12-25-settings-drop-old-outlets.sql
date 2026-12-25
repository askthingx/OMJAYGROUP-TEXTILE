-- ============================================================================
-- Module:  settings
-- Date:    2026-12-25
-- Changes: removes old_outlets, the outlet ids of the removed "image folder" setting. Permanent. Asked for by the owner.
--          No business data is in it. scripts/migrate.ts lets exactly this file delete; every other deletion is refused.
-- ============================================================================

DROP TABLE IF EXISTS old_outlets;
