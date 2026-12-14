import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createStorage, LocalDiskStorage, S3Storage } from '../../../src/modules/media/index.js';

const key = 'listings/a/b-thumb.webp';
const buf = Buffer.from('hi');
const BASE = 'https://bucket.s3.eu-north-1.amazonaws.com';

function stub() {
  const send = vi.fn().mockResolvedValue({});
  return { send, storage: new S3Storage({ send }, 'bucket', BASE) };
}

describe('S3Storage', () => {
  it('uploads with content type and a long cache lifetime', async () => {
    const { send, storage } = stub();
    await storage.put(key, buf, 'image/webp');

    const command = send.mock.calls[0]![0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'bucket', Key: key, Body: buf, ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });

  it('deletes by key', async () => {
    const { send, storage } = stub();
    await storage.delete(key);

    const command = send.mock.calls[0]![0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({ Bucket: 'bucket', Key: key });
  });

  it('builds public URLs with or without a trailing slash', () => {
    for (const base of [BASE, `${BASE}/`]) {
      expect(new S3Storage({ send: vi.fn() }, 'bucket', base).publicUrl(key)).toBe(`${BASE}/${key}`);
    }
  });

  it.each(['', '../x', '/etc/passwd', 'a//b', '.hidden', 'https://evil.test/x.webp'])(
    'rejects key %j without calling S3',
    async (bad) => {
      const { send, storage } = stub();
      await expect(storage.put(bad, buf, 'image/webp')).rejects.toThrow('Invalid storage key');
      await expect(storage.delete(bad)).rejects.toThrow('Invalid storage key');
      expect(() => storage.publicUrl(bad)).toThrow('Invalid storage key');
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('lets an S3 failure reach the caller', async () => {
    const send = vi.fn().mockRejectedValue(new Error('AccessDenied'));
    await expect(new S3Storage({ send }, 'bucket', BASE).put(key, buf, 'image/webp')).rejects.toThrow('AccessDenied');
  });
});

describe('createStorage', () => {
  const base = { mediaRoot: '/tmp/media', mediaBaseUrl: '/media' };

  it('uses local disk when no bucket is configured', () => {
    expect(createStorage(base)).toBeInstanceOf(LocalDiskStorage);
  });

  it('uses S3 and its public URL when a bucket is configured', () => {
    const storage = createStorage({ ...base, s3: { region: 'eu-north-1', bucket: 'bucket', publicBaseUrl: BASE } });

    expect(storage).toBeInstanceOf(S3Storage);
    expect(storage.publicUrl(key)).toBe(`${BASE}/${key}`);
  });
});
