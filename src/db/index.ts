import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const url = process.env.DATABASE_URL;

// One pool per process, kept across dev hot reloads.
const store = globalThis as unknown as { pool?: Pool };
const pool = (store.pool ??= new Pool({ connectionString: url, max: 10 }));

export const db = drizzle({ client: pool, schema });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const closeDb = () => pool.end();
