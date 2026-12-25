import "server-only";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * Private file storage in S3, used when KLARITY_BUCKET is set. The browser never sees
 * the bucket: files are read here and served by routes that check access first.
 */
export interface BlobStore {
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: Uint8Array; contentType: string } | null>;
  delete(key: string): Promise<void>;
  /** Delete every object whose key starts with `prefix`. */
  deletePrefix(prefix: string): Promise<void>;
}

class S3Blobs implements BlobStore {
  // A custom endpoint (MinIO, a test server) has no per-bucket host names.
  private s3 = new S3Client({ forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL_S3) });
  constructor(private bucket: string) {}

  async put(key: string, body: Uint8Array | string, contentType: string) {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async get(key: string) {
    try {
      const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!out.Body) return null;
      return { body: await out.Body.transformToByteArray(), contentType: out.ContentType ?? "application/octet-stream" };
    } catch (e) {
      if (e instanceof NoSuchKey) return null;
      throw e;
    }
  }

  async delete(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async deletePrefix(prefix: string) {
    for (;;) {
      // Deleted objects drop out of the listing, so always read from the start.
      const page = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix }));
      const objects = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (!objects.length) return;
      const out = await this.s3.send(
        new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objects, Quiet: true } }),
      );
      if (out.Errors?.length) throw new Error(`Could not delete ${out.Errors.length} files: ${out.Errors[0].Message}`);
    }
  }
}

const g = globalThis as unknown as { __klarityBlobs?: BlobStore };
/** null when no bucket is configured; files then stay in the main table. */
export const blobs = (): BlobStore | null => {
  if (g.__klarityBlobs) return g.__klarityBlobs;
  const bucket = process.env.KLARITY_BUCKET;
  return bucket ? (g.__klarityBlobs = new S3Blobs(bucket)) : null;
};
