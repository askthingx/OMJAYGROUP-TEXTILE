/** Where backups go: Cloudflare R2. Actions on "folder/name". */
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Config } from './config';

export type Stored = { name: string; size: number; modified: number };

export interface Storage {
  label: string;
  list(folder: string): Promise<Stored[]>;
  /** Replaces a file of the same name only when the whole upload arrived, then checks the stored size. */
  put(folder: string, name: string, path: string): Promise<void>;
  remove(folder: string, name: string): Promise<void>;
  /** False when there is no such file. */
  get(folder: string, name: string, path: string): Promise<boolean>;
}

const checkSize = (stored: number, sent: number) => {
  if (stored !== sent) throw new Error(`Upload check failed: ${stored} bytes stored, ${sent} sent.`);
};

export function r2Storage({ endpoint, bucket: Bucket, accessKeyId, secretAccessKey }: Config['r2']): Storage {
  const client = new S3Client({
    region: 'auto',
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    // R2 does not take the SDK's newer default checksums on every request.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return {
    label: 'R2',
    async list(folder) {
      const files: Stored[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: `${folder}/`, ContinuationToken }));
        for (const o of page.Contents ?? []) files.push({ name: o.Key!.slice(folder.length + 1), size: o.Size ?? 0, modified: o.LastModified?.getTime() ?? 0 });
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return files;
    },
    // One PUT is all or nothing, so a failed one keeps the old file. R2 takes up to 5 GB this way.
    async put(folder, name, path) {
      const Key = `${folder}/${name}`;
      const { size } = await stat(path);
      // R2 refuses the upload unless what arrived has this checksum, so a damaged file never replaces a good one.
      const sum = createHash('md5');
      for await (const part of createReadStream(path)) sum.update(part);
      const Body = createReadStream(path);
      try {
        await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentLength: size, ContentMD5: sum.digest('base64') }));
      } finally {
        Body.destroy();
      }
      checkSize((await client.send(new HeadObjectCommand({ Bucket, Key }))).ContentLength ?? -1, size);
    },
    async remove(folder, name) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: `${folder}/${name}` }));
    },
    async get(folder, name, path) {
      try {
        const object = await client.send(new GetObjectCommand({ Bucket, Key: `${folder}/${name}` }));
        await pipeline(object.Body as Readable, createWriteStream(path, { mode: 0o600 }));
        return true;
      } catch (error) {
        if ((error as Error).name === 'NoSuchKey') return false;
        throw error;
      }
    },
  };
}

export const storages = (config: Config) => [r2Storage(config.r2)];
