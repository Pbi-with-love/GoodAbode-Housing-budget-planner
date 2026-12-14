import { S3Client } from '@aws-sdk/client-s3';
import { S3Storage } from './media.s3-storage.js';
import { LocalDiskStorage, type StorageDriver } from './media.storage.js';

export type StorageSettings = {
  mediaRoot: string;
  mediaBaseUrl: string;
  /** Present only when an S3 bucket is configured. */
  s3?: { region: string; bucket: string; publicBaseUrl: string };
};

/** The only place that chooses a storage backend; everything else talks to `StorageDriver`. */
export function createStorage(settings: StorageSettings): StorageDriver {
  const { s3 } = settings;
  if (!s3) return new LocalDiskStorage(settings.mediaRoot, settings.mediaBaseUrl);
  // Credentials come from the SDK's default chain (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).
  return new S3Storage(new S3Client({ region: s3.region }), s3.bucket, s3.publicBaseUrl);
}
