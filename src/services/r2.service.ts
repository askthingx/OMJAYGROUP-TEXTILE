import 'server-only';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError } from '@/lib/api';
import { bucketKey } from '@/lib/r2-key';

/** Photos live in Cloudflare R2. The browser uploads and reads them with short-lived signed links. */

let client: S3Client | undefined;

function storage() {
  const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) return null;
  client ??= new S3Client({ region: 'auto', endpoint: R2_ENDPOINT, credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY } });
  return { client, bucket: R2_BUCKET };
}

export async function presignPut(key: string, contentType: string) {
  const r2 = storage();
  if (!r2) throw new ApiError('Photo storage is not set up', 503);
  return getSignedUrl(r2.client, new PutObjectCommand({ Bucket: r2.bucket, Key: bucketKey(key), ContentType: contentType }), { expiresIn: 900 });
}

/**
 * A viewing link for 7 days (screens are often left open), or null while storage is not set up.
 * Signed as of the start of the day, so a photo keeps one address all day and the browser does not
 * download it again on a page change, refresh or tab switch. It still works for at least 6 more days.
 */
export async function presignView(key: string | null) {
  const r2 = storage();
  if (!r2 || !key) return null;
  const signingDate = new Date();
  signingDate.setUTCHours(0, 0, 0, 0);
  return getSignedUrl(r2.client, new GetObjectCommand({ Bucket: r2.bucket, Key: bucketKey(key) }), { expiresIn: 7 * 24 * 60 * 60, signingDate }).catch(() => null);
}

export async function signPhoto(photoKey: string | null, thumbKey: string | null) {
  const [photoUrl, thumbUrl] = await Promise.all([presignView(photoKey), presignView(thumbKey)]);
  return { photoUrl, thumbUrl: thumbUrl ?? photoUrl };
}
