import { STEPS, STEP_GROUPS, type StepGroup } from '@/lib/permissions';

/**
 * Step settings. The flow can hide or rename the 10 built-in steps, rename and reorder the 5 main steps (groups) and
 * add sub-steps of its own inside a main step.
 *
 *  - A step has a stable ID: 1..10 are the built-in ones, 11..60 the flow's own. The stage log records the ID.
 *  - the flow's FLOW is its shown steps in order: main steps in the flow's order, and inside each the built-in steps
 *    (by number) then the flow's own (in the order added).
 *  - A challan's `steps_done` is how many steps of the flow are finished. With the default flow, position N is step N.
 *  - Step 10 (Delivered) always shows.
 */
/** Translations of a name the flow typed. The typed name itself is the default; a missing translation falls back to it. */
export interface Names { gu?: string; hi?: string }
/** A main step the flow added. Its steps are done by whoever may do the built-in main step it sits behind. */
export interface CustomGroup { key: string; label: string; l10n?: Names }
/** `group` is a main-step key: one of the 5 built-in ones, or the flow's own (see CustomGroup). */
export interface CustomStep { id: number; group: string; label: string; l10n?: Names }

export interface StepConfig {
  /** Steps hidden (built-in or own). At least one step must stay shown. */
  hidden: number[];
  /** Renamed built-in steps, by step ID (the default name; see stepL10n for translations). */
  stepNames: Record<number, string>;
  /** Translations of renamed built-in steps. */
  stepL10n: Record<number, Names>;
  /** Renamed built-in main steps. */
  groupNames: Partial<Record<StepGroup, string>>;
  /** Translations of renamed built-in main steps. */
  groupL10n: Partial<Record<StepGroup, Names>>;
  /** Every main step in the order flow uses them: the 5 built-in keys and the flow's own keys. */
  groupOrder: string[];
  /** the flow's own main steps. */
  customGroups: CustomGroup[];
  /** the flow's own sub-steps. */
  custom: CustomStep[];
  /** The order the admin gave the steps (all step IDs). Inside a main step the steps follow this order; a step not listed follows the default order. */
  stepOrder: number[];
  /** Built-in steps the admin moved into another main step (step ID -> main step key). An own step carries its main step itself. */
  moved: Record<number, string>;
}

export const BUILTIN_LAST = 10;

export const DEFAULT_STEP_CONFIG: StepConfig = {
  hidden: [], stepNames: {}, stepL10n: {}, groupNames: {}, groupL10n: {}, groupOrder: [...STEP_GROUPS],
  customGroups: [], custom: [], stepOrder: [], moved: {},
};

export const isBuiltinGroup = (key: string): key is StepGroup => (STEP_GROUPS as readonly string[]).includes(key);

/** What to show for a name in `lang`: the translation if there is one, else the name the flow typed, else the original. */
export function pickName(lang: 'en' | 'gu' | 'hi', base: string | undefined, l10n: Names | undefined, original: string): string {
  const b = base?.trim();
  if (lang !== 'en') return l10n?.[lang]?.trim() || b || original;
  return b || original;
}

/**
 * The built-in main step whose permissions, colour and tile a main step uses. A built-in one is itself; the flow's own one
 * takes the built-in main step just before it in the order (or the first built-in one if it comes first), so its steps stay in
 * one block with that main step.
 */
export function baseGroup(cfg: StepConfig, key: string): StepGroup {
  if (isBuiltinGroup(key)) return key;
  const at = cfg.groupOrder.indexOf(key);
  for (let i = at - 1; i >= 0; i--) if (isBuiltinGroup(cfg.groupOrder[i])) return cfg.groupOrder[i] as StepGroup;
  return (cfg.groupOrder.find(isBuiltinGroup) as StepGroup | undefined) ?? 'raw_receive';
}

/** A refinish locks a challan's steps against undo; an admin may still take back the delivery. */
export const undoBlockedByRefinish = (cfg: StepConfig, hasRefinish: boolean, stepNo: number, isAdmin: boolean) =>
  hasRefinish && !(isAdmin && stepGroup(cfg, stepNo) === 'delivery');

export const isStepOn = (cfg: StepConfig, id: number) => !cfg.hidden.includes(id);

/** Every step of the flow, shown or not, in flow order. */
export function allStepIds(cfg: StepConfig): number[] {
  const every = [...STEPS.map((s) => s.no), ...cfg.custom.map((c) => c.id)];
  const rank = (id: number) => { const i = cfg.stepOrder.indexOf(id); return i < 0 ? 1000 + every.indexOf(id) : i; };
  const out: number[] = [];
  for (const g of cfg.groupOrder) out.push(...every.filter((id) => stepSection(cfg, id) === g).sort((a, b) => rank(a) - rank(b)));
  return out;
}

/** The main step (built-in or the flow's own) a step is listed under. */
export function stepSection(cfg: StepConfig, id: number): string {
  const own = cfg.custom.find((c) => c.id === id);
  if (own) return own.group;
  return cfg.moved[id] ?? STEPS.find((s) => s.no === id)?.group ?? 'raw_receive';
}

/** The built-in main step a step counts under: it decides who may do it and which tile it is in. */
export function stepGroup(cfg: StepConfig, id: number): StepGroup {
  return baseGroup(cfg, stepSection(cfg, id));
}

/** Shown steps listed under one main step (built-in or own), in flow order. */
export const shownStepsOfSection = (cfg: StepConfig, key: string): number[] => flowOf(cfg).filter((id) => stepSection(cfg, id) === key);

/** the flow's shown steps, in order: step IDs. */
export const flowOf = (cfg: StepConfig): number[] => allStepIds(cfg).filter((id) => isStepOn(cfg, id));
export const totalSteps = (cfg: StepConfig) => flowOf(cfg).length;
/** The main step of each position in the flow, for "who sees a challan at this point". */
export const flowGroups = (cfg: StepConfig): StepGroup[] => flowOf(cfg).map((id) => stepGroup(cfg, id));

/** The step a challan with `done` steps finished does next, or null when it has done them all. */
export const nextStepId = (cfg: StepConfig, done: number): number | null => flowOf(cfg)[Math.max(0, done)] ?? null;
/** The last step it finished (0 = none yet). */
export const lastDoneId = (cfg: StepConfig, done: number): number => {
  const f = flowOf(cfg);
  return done >= 1 ? f[Math.min(done, f.length) - 1] ?? 0 : 0;
};
/** The step IDs it has finished. */
export const doneIdsOf = (cfg: StepConfig, done: number): number[] => flowOf(cfg).slice(0, Math.max(0, done));
export const isFinished = (cfg: StepConfig, done: number) => done >= totalSteps(cfg);

/** "x / N" of a progress bar over the flow's shown steps. */
export const shownProgress = (cfg: StepConfig, done: number) => {
  const total = totalSteps(cfg);
  return { done: Math.min(Math.max(0, done), total), total };
};

/** Shown steps of one main step, in flow order. */
export const shownStepsOfGroup = (cfg: StepConfig, group: StepGroup): number[] => flowOf(cfg).filter((id) => stepGroup(cfg, id) === group);

const STAGE_OF_GROUP: Record<StepGroup, string> = { raw_receive: 'check', machine: 'machine', stitch: 'stitch', value_add: 'value_add', delivery: 'delivery' };

/** The key a main step goes by in stage filters, tiles and counts: the classic one for a built-in main step ('check' for raw_receive), its own key otherwise. */
export const stageKeyOf = (section: string): string => (isBuiltinGroup(section) ? STAGE_OF_GROUP[section] : section);

export interface Stage {
  /** Stage key (see stageKeyOf). */
  stage: string;
  /** The main step: a built-in key or the flow's own. */
  section: string;
  /** The built-in main step whose colour and permissions it uses. */
  base: StepGroup;
  /** Name shown on screen (the flow's own name, else null: the screen uses the original name for the built-in step). */
  label: string | null;
  /** Shown steps in it, in order. */
  steps: number[];
}

/**
 * the flow's main steps that have a shown step, in the flow's order. Each one is its own stage: its own tile, filter and
 * dashboard card. The 5 built-in ones are always returned (empty when all their steps are hidden) so classic stage keys exist.
 */
export function stageSections(cfg: StepConfig, withEmptyBuiltin = false): Stage[] {
  return cfg.groupOrder
    .map((section) => ({
      stage: stageKeyOf(section), section, base: baseGroup(cfg, section),
      label: cfg.customGroups.find((g) => g.key === section)?.label ?? (isBuiltinGroup(section) ? cfg.groupNames[section] ?? null : null),
      steps: shownStepsOfSection(cfg, section),
    }))
    .filter((x) => x.steps.length > 0 || (withEmptyBuiltin && isBuiltinGroup(x.section)));
}

/**
 * The `steps_done` values of each main step's card: the LAST step done is one of its own, so a design is listed under the
 * card its status is named after. One still waiting for a main step stays under the one before. The step that finishes the
 * last main step before Delivery is "ready for delivery" and counts under Delivery. A card with nothing to show gets an
 * empty range. "Awaiting" (nothing done yet, `steps_done` 0) always exists, whichever steps are shown.
 */
export function stageRangesFor(cfg: StepConfig): Record<string, [number, number]> {
  const flow = flowOf(cfg), total = flow.length;
  // Awaiting = a challan nothing has been done on yet. It is always the first tile, whichever steps the flow shows.
  const out: Record<string, [number, number]> = { awaiting: [0, 0], delivered: [total, total] };
  // `steps_done` of a design that is ready for delivery: everything before the first Delivery step is done.
  const ready = flow.findIndex((id) => stepSection(cfg, id) === 'delivery');
  for (const st of stageSections(cfg, true)) {
    const at = sectionPositions(cfg, st.section);
    const delivery = st.section === 'delivery';
    const from = delivery ? Math.max(1, at[0]) : at[0] + 1;
    const to = delivery ? at[at.length - 1] : Math.min(at[at.length - 1] + 1, ready - 1);
    out[st.stage] = at.length && from <= to ? [from, to] : [-1, -1];
  }
  return out;
}

/** Where a main step's shown steps sit in the flow (0 = the first step). */
export const sectionPositions = (cfg: StepConfig, key: string): number[] =>
  flowOf(cfg).map((id, i) => (stepSection(cfg, id) === key ? i : -1)).filter((i) => i >= 0);

/** The `steps_done` at which each main step's own work is finished (just past its last step in the flow). */
export function stageDoneAtFor(cfg: StepConfig): Record<string, number> {
  const flow = flowOf(cfg);
  const out: Record<string, number> = {};
  let prev = 0;
  for (const st of stageSections(cfg, true)) {
    let last = -1;
    flow.forEach((id, i) => { if (stepSection(cfg, id) === st.section) last = i; });
    prev = last >= 0 ? last + 1 : prev;
    out[st.stage] = prev;
  }
  return out;
}
