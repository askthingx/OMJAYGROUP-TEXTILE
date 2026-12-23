const CRUD = ['view', 'add', 'edit', 'delete'] as const;

/** Every right in the app, grouped the way the Users screen shows them. */
export const PERMISSION_GROUPS = {
  client: CRUD.map((a) => `client.${a}` as const),
  design: CRUD.map((a) => `design.${a}` as const),
  fabric: CRUD.map((a) => `fabric.${a}` as const),
  job_worker: CRUD.map((a) => `job_worker.${a}` as const),
  challan: ['challan.view', 'challan.add', 'challan.edit', 'challan.delete', 'challan.hold', 'challan.edit_remark', 'rate.view', 'loss.record'],
  steps: [
    'step.raw_check.do', 'step.raw_check.undo', 'step.machine.do', 'step.machine.undo', 'step.stitch.do',
    'step.stitch.undo', 'step.value_add.do', 'step.value_add.undo', 'step.delivery.do', 'step.delivery.undo',
  ],
  job_work: ['job_work.view', 'job_work.send', 'job_work.receive'],
  refinish: ['refinish.view', 'refinish.add', 'refinish.edit', 'refinish.delete', 'refinish.move', 'refinish.undo'],
  other: ['report.view', 'bin.restore'],
} as const;

export type Permission = (typeof PERMISSION_GROUPS)[keyof typeof PERMISSION_GROUPS][number];
export const PERMISSIONS = Object.values(PERMISSION_GROUPS).flat() as [Permission, ...Permission[]];

export const PAGE_GROUPS = ['party', 'design', 'challan'] as const;
export const STEP_GROUPS = [
  'raw_receive', 'machine', 'stitch', 'value_add', 'delivery',
] as const;

export type PageGroup = (typeof PAGE_GROUPS)[number];
export type StepGroup = (typeof STEP_GROUPS)[number];
export type Group = PageGroup | StepGroup | 'refinish';

export type Action = 'view' | 'add' | 'advance' | 'edit' | 'delete' | 'reverse' | 'remark';
// `can_view_reports` is a standalone gate (not tied to a page / step / refinish group), like
// `can_remark_challan` — it rides the same key list so the grid, SQL column and route gate stay in sync.
export type PermKey = `can_${Action}_${Group}` | 'can_view_reports';

const PAGE_ACTIONS: Action[] = ['view', 'add', 'edit', 'delete'];
const STEP_ACTIONS: Action[] = ['view', 'add', 'reverse'];
const REFINISH_ACTIONS: Action[] = ['view', 'add', 'advance', 'edit', 'delete', 'reverse'];

export const PERM_KEYS: PermKey[] = [
  ...PAGE_GROUPS.flatMap((g) => PAGE_ACTIONS.map((a) => `can_${a}_${g}` as PermKey)),
  ...STEP_GROUPS.flatMap((g) => STEP_ACTIONS.map((a) => `can_${a}_${g}` as PermKey)),
  ...REFINISH_ACTIONS.map((a) => `can_${a}_refinish` as PermKey),
  // Change the remark typed when a step was done (a challan right of its own, separate from doing the step).
  'can_remark_challan',
  // See per-client reports (orders / pieces / amount over a date range). Standalone gate, admin always.
  'can_view_reports',
];

export type Perms = Record<PermKey, boolean>;

export const PERMS_ALL_FALSE = Object.fromEntries(
  PERM_KEYS.map((k) => [k, false]),
) as Perms;

export const PERMS_ALL_TRUE = Object.fromEntries(
  PERM_KEYS.map((k) => [k, true]),
) as Perms;

/**
 * The 10 challan steps, in order (Raw Received, Raw Check, Raw Checked, then two each for Production, Stitch and Value Add, then Delivered). `steps_done` counts how many are finished:
 * step N (1-based) is "done" once steps_done >= N. The next action is always
 * step number steps_done + 1.
 */
export const STEPS: { no: number; group: StepGroup }[] = [
  { no: 1, group: 'raw_receive' },
  { no: 2, group: 'raw_receive' },
  { no: 3, group: 'raw_receive' },
  { no: 4, group: 'machine' },
  { no: 5, group: 'machine' },
  { no: 6, group: 'stitch' },
  { no: 7, group: 'stitch' },
  { no: 8, group: 'value_add' },
  { no: 9, group: 'value_add' },
  { no: 10, group: 'delivery' },
];

export const TOTAL_STEPS = STEPS.length;

export const REFINISH_STATUSES = ['received', 'completed', 'delivered'] as const;
export type RefinishStatus = (typeof REFINISH_STATUSES)[number];

export function normalizePerms(input: Partial<Record<string, boolean>>): Perms {
  const src = input;
  const out = { ...PERMS_ALL_FALSE };
  for (const k of PERM_KEYS) out[k] = src[k] === true;
  const groups: Group[] = [...PAGE_GROUPS, ...STEP_GROUPS, 'refinish'];
  for (const g of groups) {
    const view = `can_view_${g}` as PermKey;
    const others = (['add', 'advance', 'edit', 'delete', 'reverse', 'remark'] as const)
      .map((a) => `can_${a}_${g}` as PermKey)
      .filter((k) => k in out);
    if (others.some((k) => out[k])) out[view] = true;
  }
  // Undoing a status/step only makes sense together with the right to move it forward again.
  // Step groups: reverse implies "do step" (their only forward action, still called `add`).
  for (const g of STEP_GROUPS) {
    if (out[`can_reverse_${g}` as PermKey]) out[`can_add_${g}` as PermKey] = true;
  }
  // Refinish: "add" now means create-new only; "advance" is do-step, so reverse implies THAT.
  if (out.can_reverse_refinish) out.can_advance_refinish = true;
  if (STEP_GROUPS.some((g) => out[`can_view_${g}` as PermKey])) {
    out.can_view_challan = true;
  }
  return out;
}

/** Which permission group owns a given step number (1..10). */
export function groupForStep(stepNo: number): StepGroup {
  const s = STEPS.find((x) => x.no === stepNo);
  if (!s) throw new Error(`Invalid step ${stepNo}`);
  return s.group;
}

/**
 * Which `steps_done` values a user may see challans at. `null` = all (admins, or
 * anyone with the Challan page's View). A worker with only a step's View sees the
 * challans waiting at their step, so they never wade through other departments' work.
 * A challan at `steps_done = n` is visible to the group that owns the NEXT step (n + 1, waiting for them)
 * and to the group that owns step n (they just finished it, so they can still see and undo it).
 */
export function visibleStepsDone(
  perms: Perms, isAdmin: boolean,
  /** The main step of each position in the flow (default: the 10 built-in steps). */
  groups: StepGroup[] = STEPS.map((s) => s.group),
): number[] | null {
  if (isAdmin || perms.can_view_challan) return null;
  const out: number[] = [];
  for (let n = 0; n <= groups.length; n++) {
    // Waiting for their step: the next action (position n + 1) is theirs to see or do.
    const waiting = n < groups.length ? groups[n] : 'delivery';
    // Just finished their step (position n): still theirs to see, and to undo.
    const justDone = n >= 1 ? groups[n - 1] : null;
    const sees = perms[`can_view_${waiting}` as PermKey]
      || (justDone !== null && (perms[`can_view_${justDone}` as PermKey] || perms[`can_reverse_${justDone}` as PermKey]));
    if (sees) out.push(n);
  }
  return out;
}

/** Any right that lets a user look at challans at all. */
export function canSeeAnyChallan(perms: Perms, isAdmin: boolean) {
  const steps = visibleStepsDone(perms, isAdmin);
  return steps === null || steps.length > 0;
}

/** Default date window for the dashboard & stats: the 1st of this month to today, in India. */
export function istMonthRange() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const to = ist.toISOString().slice(0, 10);
  return { from: `${to.slice(0, 8)}01`, to };
}

/** Rates are money: only an admin or someone who adds / edits challans sees or types them. */
export function canSeeRates(perms: Perms, isAdmin: boolean) {
  return isAdmin || perms.can_add_challan || perms.can_edit_challan;
}

/*
 * Screens and routes speak in can_<action>_<group> flags; the database stores permission strings.
 * The rights below are the ones an admin can tick. A step group has no "view" box: doing or
 * undoing a step gives the view.
 */

/** Stored permission for each tickable right, in the order the Users screen shows them. */
const STEP_STORE = { raw_receive: 'raw_check', machine: 'machine', stitch: 'stitch', value_add: 'value_add', delivery: 'delivery' } as const;
const PAGE_STORE = { party: 'client', design: 'design', challan: 'challan' } as const;

type Right = { key: PermKey; permission: Permission; label: GridLabel };
type GridLabel = 'view' | 'add' | 'edit' | 'delete' | 'edit_remark' | 'doStep' | 'reverseStep' | 'viewClientReport';
type GridTitle = 'clients' | 'designs' | 'challans' | 'rawReceiveCheck' | 'production' | 'stitch' | 'valueAdd' | 'delivery' | 'refinish' | 'report';

const right = (key: string, permission: string, label: GridLabel): Right => ({ key: key as PermKey, permission: permission as Permission, label });
const crud = (group: PageGroup) => (['view', 'add', 'edit', 'delete'] as const).map((a) => right(`can_${a}_${group}`, `${PAGE_STORE[group]}.${a}`, a));
const stepRights = (group: StepGroup) => [
  right(`can_add_${group}`, `step.${STEP_STORE[group]}.do`, 'doStep'),
  right(`can_reverse_${group}`, `step.${STEP_STORE[group]}.undo`, 'reverseStep'),
];

export const PERMISSION_GRID: { title: GridTitle; rights: Right[] }[] = [
  { title: 'clients', rights: crud('party') },
  { title: 'designs', rights: crud('design') },
  { title: 'challans', rights: [...crud('challan'), right('can_remark_challan', 'challan.edit_remark', 'edit_remark')] },
  { title: 'rawReceiveCheck', rights: stepRights('raw_receive') },
  { title: 'production', rights: stepRights('machine') },
  { title: 'stitch', rights: stepRights('stitch') },
  { title: 'valueAdd', rights: stepRights('value_add') },
  { title: 'delivery', rights: stepRights('delivery') },
  {
    title: 'refinish',
    rights: [
      right('can_view_refinish', 'refinish.view', 'view'), right('can_add_refinish', 'refinish.add', 'add'),
      right('can_advance_refinish', 'refinish.move', 'doStep'), right('can_edit_refinish', 'refinish.edit', 'edit'),
      right('can_delete_refinish', 'refinish.delete', 'delete'), right('can_reverse_refinish', 'refinish.undo', 'reverseStep'),
    ],
  },
  { title: 'report', rights: [right('can_view_reports', 'report.view', 'viewClientReport')] },
];

const RIGHTS = PERMISSION_GRID.flatMap((g) => g.rights);

const permsFromStored = (granted: readonly string[]): Partial<Record<string, boolean>> =>
  Object.fromEntries(RIGHTS.map((r) => [r.key, granted.includes(r.permission)]));

/** What a signed-in person may do. Admins have every right. */
export function permsFor(role: string, granted: readonly string[]): Perms {
  return role === 'user' ? normalizePerms(permsFromStored(granted)) : { ...PERMS_ALL_TRUE };
}

/** The rights to save: everything ticked plus everything those rights need. */
export function normalizePermissions(granted: readonly string[]): Permission[] {
  const perms = normalizePerms(permsFromStored(granted));
  return RIGHTS.filter((r) => perms[r.key]).map((r) => r.permission);
}

/** The boxes a right switches on with it. */
function implied(key: PermKey): PermKey[] {
  const [, action, group] = /^can_([a-z]+)_(.+)$/.exec(key) ?? [];
  if (action === 'view' || group === 'reports') return [];
  const out = [`can_view_${group}` as PermKey];
  if (action === 'reverse') out.push((group === 'refinish' ? 'can_advance_refinish' : `can_add_${group}`) as PermKey);
  return out;
}

/**
 * One click on a box of the Users screen. Ticking also ticks what the right needs; unticking also
 * unticks what needs it. Without Challan view no challan or step right makes sense, so all go.
 */
export function toggleRight(current: Perms, key: PermKey): Perms {
  const next = { ...current, [key]: !current[key] };
  if (next[key]) {
    for (const k of implied(key)) next[k] = true;
  } else {
    for (const r of RIGHTS) if (implied(r.key).includes(key)) next[r.key] = false;
    if (key === 'can_view_challan') {
      for (const k of PERM_KEYS) {
        if (k.endsWith('_challan') || STEP_GROUPS.some((g) => k.endsWith(`_${g}`))) next[k] = false;
      }
    }
  }
  if (STEP_GROUPS.some((g) => next[`can_view_${g}` as PermKey])) next.can_view_challan = true;
  return next;
}

/** Every box ticked or none. */
export const allRights = (on: boolean): Perms => (on ? normalizePerms(permsFromStored(RIGHTS.map((r) => r.permission))) : { ...PERMS_ALL_FALSE });
