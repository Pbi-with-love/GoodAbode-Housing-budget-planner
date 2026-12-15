import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

// Allow-list: `/`-separated segments of [A-Za-z0-9._-], none empty, none starting with `.` (blocks `..`, `/x`, `C:`, URLs).
const STORAGE_KEY = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

export function isValidStorageKey(key: string): boolean {
  return STORAGE_KEY.test(key);
}

export function assertStorageKey(key: string): void {
  if (!isValidStorageKey(key)) throw new Error('Invalid storage key');
}

export class LocalDiskStorage implements StorageDriver {
  private readonly root: string;
  private readonly baseUrl: string;

  constructor(root: string, baseUrl: string) {
    this.root = resolve(root);
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  // Nginx serves by file extension, so contentType is not stored.
  async put(key: string, data: Buffer, _contentType: string): Promise<void> {
    assertStorageKey(key);
    const full = join(this.root, key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    await rm(join(this.root, key), { force: true });
  }

  publicUrl(key: string): string {
    assertStorageKey(key);
    return `${this.baseUrl}/${key}`;
  }
}
