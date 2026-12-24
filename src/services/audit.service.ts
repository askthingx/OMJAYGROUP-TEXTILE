import 'server-only';
import { isIP } from 'node:net';
import { headers } from 'next/headers';
import { db, type Tx } from '@/db';
import { auditLog } from '@/db/schema';

type AuditEntry = { userId: string; action: string; entity: string; entityId?: string; before?: unknown; after?: unknown };

export async function clientIp() {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim();
  return ip && isIP(ip) ? ip : null;
}

/** Pass the transaction so the entry is saved together with the change. Never pass a password. */
export async function audit(entry: AuditEntry, tx: Tx | typeof db = db) {
  await tx.insert(auditLog).values({ ...entry, ip: await clientIp() });
}
