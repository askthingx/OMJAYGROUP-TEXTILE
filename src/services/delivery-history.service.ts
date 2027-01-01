import 'server-only';
import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import { challanItems, challans, clients, designs, movements } from '@/db/schema';
import { dayEnd, dayStart, istDay } from '@/lib/dates';
import { DEFAULT_STEP_CONFIG, totalSteps } from '@/lib/steps';

/** One design of one challan, delivered on one day. */
export interface DeliveryLine {
  id: string;
  /** The India date it was marked Delivered, yyyy-mm-dd. */
  day: string;
  challan_no: string;
  party: string;
  design_no: string;
  pieces: number;
}

/** Everything marked Delivered between two India dates, newest first. A delivery that was undone is not listed. */
export async function deliveryHistory(from: string, to: string): Promise<{ lines: DeliveryLine[] }> {
  const reversal = alias(movements, 'reversal');
  const deliveries = await db.select({
    id: movements.id,
    deliveredAt: movements.createdAt,
    pieces: movements.pieces,
    challanNo: challans.challanNo,
    party: clients.name,
    designNo: designs.designNo,
  }).from(movements)
    .innerJoin(challanItems, eq(challanItems.id, movements.challanItemId))
    .innerJoin(challans, eq(challans.id, challanItems.challanId))
    .innerJoin(clients, eq(clients.id, challans.clientId))
    .innerJoin(designs, eq(designs.id, challanItems.designId))
    .leftJoin(reversal, eq(reversal.reversesId, movements.id))
    .where(and(
      eq(movements.kind, 'forward'),
      eq(movements.toStep, totalSteps(DEFAULT_STEP_CONFIG)),
      gte(movements.createdAt, dayStart(from)),
      lte(movements.createdAt, dayEnd(to)),
      isNull(reversal.id),
      isNull(challanItems.deletedAt),
      isNull(challans.deletedAt),
    ))
    .orderBy(desc(movements.createdAt), asc(challans.challanNo));

  const lines = deliveries.map((delivery) => ({
    id: delivery.id,
    day: istDay(delivery.deliveredAt),
    challan_no: delivery.challanNo,
    party: delivery.party,
    design_no: delivery.designNo,
    pieces: delivery.pieces,
  }));
  return { lines };
}
