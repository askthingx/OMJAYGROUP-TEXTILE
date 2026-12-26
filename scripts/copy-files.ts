/**
 * Copies design photos from the old R2 bucket (LEGACY_R2_*) into the new one (R2_*) and points each design at its
 * copy. New path: designs/<id>/<file>, without the outlet folder. The old bucket is only read.
 *
 *   npm run copy-files            check only: what would be copied, what is missing
 *   npm run copy-files -- --apply copy, then update the paths
 *
 * Safe to run again: a file already in the new bucket is not copied twice.
 * `--auto` (used when Docker starts) does nothing, without an error, unless an old and a different new bucket are set.
 */
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Client } from 'pg';
import { bucketKey } from '../src/lib/r2-key';

function need(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

const bucket = (prefix: string) => ({
  name: need(`${prefix}R2_BUCKET`),
  client: new S3Client({
    region: 'auto', endpoint: need(`${prefix}R2_ENDPOINT`),
    credentials: { accessKeyId: need(`${prefix}R2_ACCESS_KEY_ID`), secretAccessKey: need(`${prefix}R2_SECRET_ACCESS_KEY`) },
  }),
});

/** The size of a file, or null when the bucket does not have it. Any other failure (wrong key, no right) stops the run. */
async function size(at: ReturnType<typeof bucket>, key: string) {
  try {
    return (await at.client.send(new HeadObjectCommand({ Bucket: at.name, Key: key }))).ContentLength ?? 0;
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

/** designs/<id>/photo.jpg, whatever folders stood in front of it. null when the path is of another kind. */
const newKey = (key: string) => /(?:^|\/)(designs\/[^/]+\/[^/]+)$/.exec(key)?.[1] ?? null;

async function main() {
  const apply = process.argv.includes('--apply');
  if (process.argv.includes('--auto')) {
    const { LEGACY_R2_BUCKET: old, LEGACY_R2_ENDPOINT: at, R2_BUCKET: next, R2_ENDPOINT: to } = process.env;
    if (!old || !next || (old === next && at === to)) return;
  }
  const from = bucket('LEGACY_');
  const to = bucket('');
  if (from.name === to.name && process.env.LEGACY_R2_ENDPOINT === process.env.R2_ENDPOINT) throw new Error('R2_* still names the old bucket. Put the new bucket there first.');

  const db = new Client({ connectionString: need('DATABASE_URL') });
  await db.connect();
  try {
    const { rows } = await db.query<{ id: string; design_no: string; photo_key: string | null; thumb_key: string | null }>(
      'SELECT id, design_no, photo_key, thumb_key FROM designs WHERE photo_key IS NOT NULL OR thumb_key IS NOT NULL ORDER BY design_no');
    const counts = { designs: rows.length, copied: 0, alreadyThere: 0, toCopy: 0, updated: 0 };
    const missing: string[] = [];
    for (const design of rows) {
      const next = { photo: design.photo_key, thumb: design.thumb_key };
      let complete = true;
      for (const part of ['photo', 'thumb'] as const) {
        const old = next[part];
        if (!old) continue;
        const key = newKey(old);
        if (!key) { missing.push(`${design.design_no}: unknown path ${old}`); complete = false; continue; }
        if ((await size(to, bucketKey(key))) !== null) { counts.alreadyThere++; next[part] = key; continue; }
        const length = await size(from, old);
        if (length === null) { missing.push(`${design.design_no}: ${part} is not in the old bucket`); complete = false; continue; }
        counts.toCopy++;
        if (!apply) continue;
        const file = await from.client.send(new GetObjectCommand({ Bucket: from.name, Key: old }));
        const body = Buffer.from(await file.Body!.transformToByteArray());
        await to.client.send(new PutObjectCommand({ Bucket: to.name, Key: bucketKey(key), Body: body, ContentType: file.ContentType }));
        if ((await size(to, bucketKey(key))) !== length) { missing.push(`${design.design_no}: ${part} did not copy fully`); complete = false; continue; }
        counts.copied++;
        next[part] = key;
      }
      // The design changes over only when every file it names is in the new bucket.
      if (apply && complete && (next.photo !== design.photo_key || next.thumb !== design.thumb_key)) {
        await db.query('UPDATE designs SET photo_key = $2, thumb_key = $3 WHERE id = $1', [design.id, next.photo, next.thumb]);
        counts.updated++;
      }
    }
    console.log(apply ? 'COPY' : 'CHECK ONLY (nothing changed)', `\nFrom: ${from.name}\nTo:   ${to.name}`);
    console.log(counts);
    console.log(missing.length ? `Problems (${missing.length}):\n  ${missing.join('\n  ')}` : 'No problems.');
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  console.error((error as Error).name, (error as Error).message, status ? `(HTTP ${status} from storage)` : '');
  process.exit(1);
});
