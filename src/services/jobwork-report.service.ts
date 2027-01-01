import 'server-only';
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import { challanItems, challans, designs, jobOrderItems, jobOrders, movements } from '@/db/schema';
import { istDay, istToday } from '@/lib/dates';
import type { JobGroup } from '@/lib/jobwork';
import { DEFAULT_STEP_CONFIG, shownStepsOfSection } from '@/lib/steps';

export type JobworkStatus = 'pending' | 'received' | 'overdue';

/** One design given to the job worker. */
export interface JobworkLine {
  id: string;
  challan_no: string;
  design_no: string;
  group: JobGroup;
  pieces: number;
  sent_on: string;
  received_on: string | null;
  status: JobworkStatus;
}

export interface JobworkReport {
  lines: JobworkLine[];
  totals: { pieces: number; received: number; pending: number };
}

/** Everything sent to one job worker between two dates (by the date it was sent). */
export async function jobworkReport(jobWorkerId: string, from: string, to: string): Promise<JobworkReport> {
  const sentLines = await db.select({
    id: jobOrderItems.id,
    challanNo: challans.challanNo,
    designNo: designs.designNo,
    group: jobOrders.department,
    pieces: jobOrderItems.piecesSent,
    sentOn: jobOrders.sentOn,
    dueOn: jobOrders.dueOn,
  }).from(jobOrderItems)
    .innerJoin(jobOrders, eq(jobOrders.id, jobOrderItems.jobOrderId))
    .innerJoin(challanItems, eq(challanItems.id, jobOrderItems.challanItemId))
    .innerJoin(challans, eq(challans.id, challanItems.challanId))
    .innerJoin(designs, eq(designs.id, challanItems.designId))
    .where(and(
      eq(jobOrders.jobWorkerId, jobWorkerId),
      gte(jobOrders.sentOn, from),
      lte(jobOrders.sentOn, to),
      isNull(jobOrders.cancelledAt),
      isNull(jobOrders.deletedAt),
      isNull(jobOrderItems.deletedAt),
      isNull(challanItems.deletedAt),
      isNull(challans.deletedAt),
    ))
    .orderBy(desc(jobOrders.sentOn), asc(challans.challanNo), asc(designs.designNo));

  const receivedOn = await receivedDays(sentLines.map((line) => line.id), sentLines.map((line) => line.group));
  const today = istToday();

  const lines: JobworkLine[] = sentLines.map((line) => {
    const received = receivedOn.get(line.id) ?? null;
    const isLate = line.dueOn < today;
    return {
      id: line.id,
      challan_no: line.challanNo,
      design_no: line.designNo,
      group: line.group as JobGroup,
      pieces: line.pieces,
      sent_on: line.sentOn,
      received_on: received,
      status: received ? 'received' : isLate ? 'overdue' : 'pending',
    };
  });

  const sumPieces = (list: JobworkLine[]) => list.reduce((total, line) => total + line.pieces, 0);
  const pieces = sumPieces(lines);
  const received = sumPieces(lines.filter((line) => line.status === 'received'));
  return { lines, totals: { pieces, received, pending: pieces - received } };
}

/**
 * The day each job line came back. Work comes back when the main step's second step is done for it (a main step with only
 * one step is sent and received at once). An undone move does not count.
 */
async function receivedDays(jobLineIds: string[], groups: string[]): Promise<Map<string, string>> {
  if (jobLineIds.length === 0) return new Map();
  const reversal = alias(movements, 'reversal');
  const moves = await db.select({
    jobLineId: movements.jobOrderItemId,
    toStep: movements.toStep,
    movedAt: movements.createdAt,
    reversalId: reversal.id,
  }).from(movements)
    .leftJoin(reversal, eq(reversal.reversesId, movements.id))
    .where(and(inArray(movements.jobOrderItemId, jobLineIds), eq(movements.kind, 'forward')));

  const receiveStepOfLine = new Map(jobLineIds.map((id, i) => {
    const steps = shownStepsOfSection(DEFAULT_STEP_CONFIG, groups[i]);
    return [id, steps[1] ?? steps[0]];
  }));

  const received = new Map<string, string>();
  for (const move of moves) {
    if (move.reversalId || !move.jobLineId || move.toStep !== receiveStepOfLine.get(move.jobLineId)) continue;
    received.set(move.jobLineId, istDay(move.movedAt));
  }
  return received;
}
