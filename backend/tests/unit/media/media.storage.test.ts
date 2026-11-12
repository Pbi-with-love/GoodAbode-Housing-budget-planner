import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isValidStorageKey, LocalDiskStorage } from '../../../src/modules/media/index.js';

const key = 'listings/a/b-thumb.webp';
const buf = Buffer.from('hi');
let dir: string;
let root: string;
let storage: LocalDiskStorage;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'media-'));
  root = join(dir, 'root');
  storage = new LocalDiskStorage(root, 'https://x.test/media');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('LocalDiskStorage', () => {
  it('writes bytes under the root, creating folders', async () => {
    await storage.put(key, buf, 'image/webp');

    expect(await readFile(join(root, key))).toEqual(buf);
  });

  it('deletes a file and ignores a missing one', async () => {
    await storage.put(key, buf, 'image/webp');
    await storage.delete(key);

    expect(existsSync(join(root, key))).toBe(false);
    await expect(storage.delete('listings/nope.webp')).resolves.toBeUndefined();
  });

  it('builds public URLs with or without a trailing slash', () => {
    for (const base of ['https://x.test/media', 'https://x.test/media/']) {
      expect(new LocalDiskStorage(root, base).publicUrl(key)).toBe('https://x.test/media/listings/a/b-thumb.webp');
    }
  });

  it('accepts real keys', () => {
    expect(
      isValidStorageKey('listings/123e4567-e89b-12d3-a456-426614174000/0f8fad5b-d9cb-469f-a165-70867728950e-large.webp'),
    ).toBe(true);
    expect(isValidStorageKey('avatars/u_1/x.webp')).toBe(true);
  });

  it.each([
    '',
    '/etc/passwd',
    '../x',
    'a/../b',
    'a/./b',
    'a//b',
    'a/',
    '.hidden',
    'a\\b',
    'C:/x',
    'https://evil.test/x.webp',
    '%2e%2e/x',
    'a b',
  ])('rejects %j', async (k) => {
    expect(isValidStorageKey(k)).toBe(false);
    await expect(storage.put(k, buf, 'image/webp')).rejects.toThrow('Invalid storage key');
    await expect(storage.delete(k)).rejects.toThrow('Invalid storage key');
    expect(() => storage.publicUrl(k)).toThrow('Invalid storage key');
  });

  it('never writes outside the root', async () => {
    await expect(storage.put('../outside.txt', buf, 'text/plain')).rejects.toThrow();

    expect(existsSync(join(dir, 'outside.txt'))).toBe(false);
  });
});
