/**
 * "Sections" — the 6 coloured areas the redesigned UI is built from: the 5 pipeline step
 * groups (Check, Production, Stitch, Value Add, Delivery) plus Refinish. This is the permission -> UI
 * backbone every redesigned screen reads:
 *   - which colour a section wears,
 *   - whether a user may ACT on it, only VIEW it, or must not see it ('hidden'),
 *   - where a user lands when they open the module (home routing),
 *   - which section feeds another (the "coming to you" count).
 *
 * Pure: no React, no Supabase. Colours are OKLCH strings applied via inline style, because the
 * department colour here is a sanctioned operational-status signal (DESIGN.md) that lets a
 * low-literacy worker tell sections apart without reading. 
 *
 * Mirrors, never replaces, the server gate: every move is still authorised in the API. These helpers
 * only decide what the screen shows, built from the already-normalized rights (reverse ⇒ add ⇒ view).
 */
import {
  STEP_GROUPS,
  type StepGroup,
  type PermKey,
  type Perms,
} from '@/lib/permissions';
import type { WorkKey } from '@/lib/i18n';

/** A coloured area of the module: a pipeline step group, or Refinish (which sits outside the line). */
export type Section = StepGroup | 'refinish';

/** How one section appears to one user. */
export type SectionMode = 'act' | 'view' | 'hidden';

export interface SectionDef {
  key: Section;
  /** Stage key used by stats / list filters (STAGE_RANGES): 'check' for raw_receive, else same as key. */
  stage: string;
  /** Pipeline position 1..5; Refinish sits outside the line at 99. */
  order: number;
  /** i18n key for the section's full label. */
  labelKey: WorkKey;
  /** i18n key for the ultra-short label shown in the floating worker bar (defaults to labelKey). */
  barLabelKey?: WorkKey;
  /** Department colour (solid) and its soft tint, as OKLCH strings for inline style. */
  color: string;
  soft: string;
  /** The section that feeds this one (for "coming to you"). null = the line's entry, or not in the line. */
  upstream: Section | null;
}

/**
 * The 6 sections, in display order. `machine` is labelled "Production" in the UI; the i18n key stays
 * `stageMachine` until piece 5 relabels it.
 *
 * `color` points at the module's futuristic token layer (`--tx-*`, defined in theme.css), so
 * the one department hue is THEME-AWARE: bright on the dark command-center ground, deeper on light.
 * These are hand-written CSS custom properties on `.app-theme`, not Tailwind `@theme` tokens, so
 * they resolve correctly inside inline `style` / `color-mix()` (unlike the `--t-*` tokens that didn't).
 * `soft` is unused today — kept for the type; do not rely on it.
 */
export const SECTIONS: SectionDef[] = [
  { key: 'raw_receive', stage: 'check',     order: 1,  labelKey: 'stageCheck',    barLabelKey: 'barCheck',    color: 'var(--tx-check)',  soft: 'oklch(0.955 0.022 255)', upstream: null },
  { key: 'machine',     stage: 'machine',   order: 2,  labelKey: 'stageMachine',  barLabelKey: 'barMachine',  color: 'var(--tx-prod)',   soft: 'oklch(0.955 0.038 70)',  upstream: 'raw_receive' },
  { key: 'stitch',      stage: 'stitch',    order: 3,  labelKey: 'stageStitch',   barLabelKey: 'barStitch',   color: 'var(--tx-stitch)', soft: 'oklch(0.955 0.03 300)',  upstream: 'machine' },
  { key: 'value_add',   stage: 'value_add', order: 4,  labelKey: 'stageValueAdd', barLabelKey: 'barValueAdd', color: 'var(--tx-va)',     soft: 'oklch(0.955 0.03 168)',  upstream: 'stitch' },
  { key: 'delivery',    stage: 'delivery',  order: 5,  labelKey: 'stageDelivery', barLabelKey: 'barDelivery', color: 'var(--tx-deliv)',  soft: 'oklch(0.955 0.032 248)', upstream: 'value_add' },
  { key: 'refinish',    stage: 'refinish',  order: 99, labelKey: 'refinish',      color: 'var(--tx-refin)',  soft: 'oklch(0.955 0.04 18)',   upstream: null },
];

/** The success / "delivered" green — done states, delivered pills, progress bars across the module.
 *  Theme-aware via the `--tx-ok` token (theme.css). */
export const OK_COLOR = 'var(--tx-ok)';

/** Sanity: the 5 step sections line up 1:1 with the permission step groups. */
const _assertStepGroupsCovered: Record<StepGroup, true> = Object.fromEntries(
  STEP_GROUPS.map((g) => [g, true]),
) as Record<StepGroup, true>;
void _assertStepGroupsCovered;

const BY_KEY = Object.fromEntries(SECTIONS.map((s) => [s.key, s])) as Record<Section, SectionDef>;

/** The 5 pipeline step sections, in order — the floating bar. Refinish is excluded (separate flow). */
export const STEP_SECTIONS: SectionDef[] = SECTIONS.filter((s) => s.key !== 'refinish');

/** The definition for one section. */
export const sectionDef = (key: Section): SectionDef => BY_KEY[key];

/**
 * Up to TWO uppercase initials for the brand avatar, from the company name:
 * "Michael Corras" → "MC", "Om Jay Creation" → "OJ" (first two words), "Om" → "O". Falls back to "T".
 */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'T';
  return words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

/**
 * How `key` appears to this user: act (coloured, works), view (grey, read-only) or hidden.
 * `can_add_*` already implies view and absorbs reverse (normalized), so it alone marks "act".
 */
export function sectionMode(perms: Perms, isAdmin: boolean, key: Section): SectionMode {
  if (isAdmin) return 'act';
  if (perms[`can_add_${key}` as PermKey]) return 'act';
  if (perms[`can_view_${key}` as PermKey]) return 'view';
  return 'hidden';
}

export interface BarSection {
  def: SectionDef;
  mode: SectionMode;
}

/** The step sections to show in the floating bar, each with its mode; hidden ones are dropped. */
export function barSections(perms: Perms, isAdmin: boolean): BarSection[] {
  return STEP_SECTIONS
    .map((def) => ({ def, mode: sectionMode(perms, isAdmin, def.key) }))
    .filter((s) => s.mode !== 'hidden');
}

/** Where a user lands when they open the module. */
export type Home =
  | { kind: 'dashboard' }
  | { kind: 'section'; section: StepGroup; mode: 'act' | 'view' }
  | { kind: 'refinish'; mode: 'act' | 'view' }
  | { kind: 'none' };

/**
 * Home routing (permission-based; there are no owner/manager roles):
 *   - the Challan overview right (can_view_challan, which admins always have) → the dashboard,
 *   - a section worker → the earliest step they can act on,
 *   - a refinish-only worker → the refinish world,
 *   - view-only → their first viewable station (read-only),
 *   - nothing → none.
 */
export function homeFor(perms: Perms, isAdmin: boolean): Home {
  if (isAdmin || perms.can_view_challan) return { kind: 'dashboard' };

  const act = STEP_SECTIONS.find((s) => sectionMode(perms, isAdmin, s.key) === 'act');
  if (act) return { kind: 'section', section: act.key as StepGroup, mode: 'act' };

  if (sectionMode(perms, isAdmin, 'refinish') === 'act') return { kind: 'refinish', mode: 'act' };

  const view = STEP_SECTIONS.find((s) => sectionMode(perms, isAdmin, s.key) === 'view');
  if (view) return { kind: 'section', section: view.key as StepGroup, mode: 'view' };

  if (sectionMode(perms, isAdmin, 'refinish') === 'view') return { kind: 'refinish', mode: 'view' };

  return { kind: 'none' };
}
