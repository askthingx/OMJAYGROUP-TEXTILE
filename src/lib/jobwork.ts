import { baseGroup, shownStepsOfSection, stepSection, type StepConfig } from '@/lib/steps';

/**
 * Job work: a main step given to an outside person. Only Production, Stitch and Value Add can be (Check and Delivery stay in-house).
 * No server imports, so client code can use it.
 */
export const JOB_GROUPS = ['machine', 'stitch', 'value_add'] as const;
export type JobGroup = (typeof JOB_GROUPS)[number];

export const isJobGroup = (g: string): g is JobGroup => (JOB_GROUPS as readonly string[]).includes(g);

/** A job given out for one design and main step. */
export interface Job {
  worker_id: string;
  name: string;
  firm: string;
  sent_at: string;
  received_at: string | null;
}

/** "Firm name (Name)" — how a job worker is shown everywhere. */
export const jobWorkerLabel = (w: { firm?: string | null; firm_name?: string | null; name: string }) => {
  const firm = (w.firm ?? w.firm_name ?? '').trim();
  return firm ? `${firm} (${w.name})` : w.name;
};

/**
 * The job span of a step: if it sits in Production / Stitch / Value Add, that main step's key with its first shown step and the one that
 * receives the work (sending = doing the first, receiving = doing the NEXT one, e.g. "Stitch Started" then "Stitch Done"; a main step with a
 * single shown step is sent and received at once). null for Check, Delivery and anything outside.
 */
export function jobSpanOfStep(cfg: StepConfig, stepNo: number): { group: JobGroup; first: number; receive: number } | null {
  const section = stepSection(cfg, stepNo);
  const base = baseGroup(cfg, section);
  const shown = shownStepsOfSection(cfg, section);
  if (!isJobGroup(base) || shown.length === 0 || !shown.includes(stepNo)) return null;
  return { group: base, first: shown[0], receive: shown[1] ?? shown[0] };
}

/** The main step a job worker can be chosen for when THIS step is done (only its first step), else null. */
export function jobGroupOfStep(cfg: StepConfig, stepNo: number): JobGroup | null {
  const span = jobSpanOfStep(cfg, stepNo);
  return span && span.first === stepNo ? span.group : null;
}
