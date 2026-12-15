import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { assertStorageKey, type StorageDriver } from './media.storage.js';

/** The one S3Client method this adapter needs, so tests can pass a stub. */
export type S3Sender = { send(command: unknown): Promise<unknown> };

// Keys carry a fresh UUID, so a stored object never changes and can be cached forever.
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Stores images in an S3 bucket that serves them publicly at `publicBaseUrl`. */
export class S3Storage implements StorageDriver {
  private readonly baseUrl: string;

  constructor(
    private readonly client: S3Sender,
    private readonly bucket: string,
    publicBaseUrl: string,
  ) {
    this.baseUrl = publicBaseUrl.replace(/\/+$/, '');
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    assertStorageKey(key);
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType, CacheControl: IMMUTABLE }),
    );
  }

  // S3 treats deleting a missing key as success, like LocalDiskStorage's `force`.
  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  publicUrl(key: string): string {
    assertStorageKey(key);
    return `${this.baseUrl}/${key}`;
  }
}
