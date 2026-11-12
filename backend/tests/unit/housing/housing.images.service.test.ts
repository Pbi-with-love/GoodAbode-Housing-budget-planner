import { redisClient } from '../../../src/infrastructure/redis.js';
import { HousingService } from '../../../src/modules/housing/housing.service.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: { get: vi.fn(), setex: vi.fn(), del: vi.fn() },
}));
vi.mock('../../../src/modules/media/media.image.js', async (orig) => ({
  ...(await orig<object>()),
  processImage: vi.fn().mockResolvedValue({
    width: 800, height: 600,
    variants: { thumb: Buffer.alloc(1), medium: Buffer.alloc(2), large: Buffer.alloc(3) },
  }),
}));

const H = 'h1';
const IMG = '22222222-2222-4222-8222-222222222222';
const repo = { addImage: vi.fn(), deleteImage: vi.fn(), reorderImages: vi.fn(), delete: vi.fn() };
const storage = { put: vi.fn(), delete: vi.fn(), publicUrl: (k: string) => 'https://m.test/' + k };
const service = new HousingService(repo as never, new DestinationService(), storage as never);
const deletedKeys = () => storage.delete.mock.calls.map((c) => c[0] as string);
const variants = (key: string) => ['thumb', 'medium', 'large'].map((s) => `${key}-${s}.webp`);

beforeEach(() => {
  vi.clearAllMocks();
  storage.put.mockResolvedValue(undefined);
  storage.delete.mockResolvedValue(undefined);
});

describe('HousingService.uploadImage', () => {
  it('stores 3 variants, inserts the row, drops the cache', async () => {
    repo.addImage.mockImplementation(async (_h, i) => ({ id: i.id }));
    const out = await service.uploadImage(H, Buffer.from('x'));
    const [, row, limit] = repo.addImage.mock.calls[0]!;
    expect(repo.addImage.mock.calls[0]![0]).toBe(H);
    expect(row).toMatchObject({ storage_key: `listings/h1/${row.id}`, width: 800, height: 600, size_bytes: 6 });
    expect(limit).toBe(20);
    expect(storage.put.mock.calls.map((c) => c[0])).toEqual(variants(row.storage_key));
    expect(out).toEqual({ id: row.id });
    expect(redisClient.del).toHaveBeenCalledWith('housing:h1');
  });
  it('400 image_file_required without a file', async () => {
    await expect(service.uploadImage(H, undefined)).rejects.toMatchObject({
      statusCode: 400, code: 'image_file_required', message: 'Upload an image in the "file" field.',
    });
    expect(storage.put).not.toHaveBeenCalled();
  });
  it('409 image_limit cleans up the files', async () => {
    repo.addImage.mockResolvedValue('image_limit');
    await expect(service.uploadImage(H, Buffer.from('x'))).rejects.toMatchObject({
      statusCode: 409, code: 'image_limit', message: 'A listing can have at most 20 images.',
    });
    expect(deletedKeys().sort()).toEqual(variants((repo.addImage.mock.calls[0]![1] as any).storage_key).sort());
    expect(redisClient.del).not.toHaveBeenCalled();
  });
  it('404 and cleanup when the listing is gone', async () => {
    repo.addImage.mockResolvedValue(undefined);
    await expect(service.uploadImage(H, Buffer.from('x'))).rejects.toMatchObject({ statusCode: 404, code: 'not_found', message: 'Housing option was not found.' });
    expect(deletedKeys()).toHaveLength(3);
  });
  it('passes on a db failure and cleans up', async () => {
    repo.addImage.mockRejectedValue(new Error('db'));
    await expect(service.uploadImage(H, Buffer.from('x'))).rejects.toThrow('db');
    expect(deletedKeys()).toHaveLength(3);
  });
  it('passes on a put failure, skips the insert, cleans up', async () => {
    storage.put.mockRejectedValueOnce(new Error('disk'));
    await expect(service.uploadImage(H, Buffer.from('x'))).rejects.toThrow('disk');
    expect(repo.addImage).not.toHaveBeenCalled();
    expect(deletedKeys()).toHaveLength(3);
  });
  it('a redis failure does not fail the upload', async () => {
    repo.addImage.mockResolvedValue({ id: 'x' });
    vi.mocked(redisClient.del).mockRejectedValueOnce(new Error('down'));
    await expect(service.uploadImage(H, Buffer.from('x'))).resolves.toEqual({ id: 'x' });
  });
});

describe('HousingService.deleteImage', () => {
  it('400 for a non-uuid imageId', async () => {
    await expect(service.deleteImage(H, 'nope')).rejects.toMatchObject({ statusCode: 400, message: 'Image ID must be a valid UUID.' });
  });
  it('404 image_not_found', async () => {
    repo.deleteImage.mockResolvedValue('image_not_found');
    await expect(service.deleteImage(H, IMG)).rejects.toMatchObject({ statusCode: 404, code: 'image_not_found', message: 'Image was not found.' });
  });
  it('404 not_found when the listing is gone', async () => {
    repo.deleteImage.mockResolvedValue(undefined);
    await expect(service.deleteImage(H, IMG)).rejects.toMatchObject({ statusCode: 404, code: 'not_found' });
  });
  it('deletes the 3 files after the row, ignoring file failures, and drops the cache', async () => {
    repo.deleteImage.mockResolvedValue('listings/h1/i1');
    storage.delete.mockRejectedValue(new Error('x'));
    await expect(service.deleteImage(H, IMG)).resolves.toBeUndefined();
    expect(deletedKeys().sort()).toEqual(variants('listings/h1/i1').sort());
    expect(redisClient.del).toHaveBeenCalledWith('housing:h1');
  });
  it('a redis failure does not fail the delete', async () => {
    repo.deleteImage.mockResolvedValue('listings/h1/i1');
    vi.mocked(redisClient.del).mockRejectedValueOnce(new Error('down'));
    await expect(service.deleteImage(H, IMG)).resolves.toBeUndefined();
  });
});

describe('HousingService.reorderImages', () => {
  it.each([[{ image_ids: 'x' }], [{}], [{ image_ids: Array(21).fill(IMG) }]])('400 bad_request for %j', async (body) => {
    await expect(service.reorderImages(H, body)).rejects.toMatchObject({
      statusCode: 400, message: 'Image IDs must be a list of at most 20 UUIDs.',
    });
  });
  it('lower-cases ids, returns the repo result and drops the cache', async () => {
    repo.reorderImages.mockResolvedValue([{ id: IMG }]);
    const out = await service.reorderImages(H, { image_ids: [IMG.toUpperCase()] });
    expect(repo.reorderImages).toHaveBeenCalledWith(H, [IMG]);
    expect(out).toEqual([{ id: IMG }]);
    expect(redisClient.del).toHaveBeenCalledWith('housing:h1');
  });
  it('400 invalid_image_order', async () => {
    repo.reorderImages.mockResolvedValue('invalid_image_order');
    await expect(service.reorderImages(H, { image_ids: [IMG] })).rejects.toMatchObject({
      statusCode: 400, code: 'invalid_image_order', message: 'Image IDs must list every image of this listing exactly once.',
    });
  });
  it('404 when the listing is gone', async () => {
    repo.reorderImages.mockResolvedValue(undefined);
    await expect(service.reorderImages(H, { image_ids: [IMG] })).rejects.toMatchObject({ statusCode: 404, code: 'not_found' });
  });
});

describe('HousingService.delete', () => {
  it('deletes the files of every returned key', async () => {
    repo.delete.mockResolvedValue(['k1', 'k2']);
    expect(await service.delete(H)).toBe(true);
    expect(deletedKeys().sort()).toEqual([...variants('k1'), ...variants('k2')].sort());
  });
  it('false and no file work when the listing is gone', async () => {
    repo.delete.mockResolvedValue(undefined);
    expect(await service.delete(H)).toBe(false);
    expect(storage.delete).not.toHaveBeenCalled();
  });
  it('still true when a file delete fails', async () => {
    repo.delete.mockResolvedValue(['k1']);
    storage.delete.mockRejectedValue(new Error('x'));
    expect(await service.delete(H)).toBe(true);
  });
});
