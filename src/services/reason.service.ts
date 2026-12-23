import 'server-only';
import { and, eq, ilike, isNull } from 'drizzle-orm';
import type { Tx } from '@/db';
import { reasons } from '@/db/schema';
import { likeLiteral } from '@/lib/rules';

/** The stored row for a typed or picked reason; the same words are the same reason. */
export async function reasonId(tx: Tx, kind: 'undo' | 'refinish', text: string) {
  const label = text.slice(0, 80);
  await tx.insert(reasons).values({ kind, label }).onConflictDoNothing();
  const [row] = await tx.select({ id: reasons.id }).from(reasons)
    .where(and(eq(reasons.kind, kind), ilike(reasons.label, likeLiteral(label)), isNull(reasons.deletedAt)));
  return row.id;
}
