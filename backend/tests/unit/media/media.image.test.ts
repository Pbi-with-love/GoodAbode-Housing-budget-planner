import sharp from 'sharp';
import { MAX_IMAGE_BYTES, processImage, variantKey, saveVariants, deleteVariants } from '../../../src/modules/media/index.js';

const img = (w: number, h: number, fmt: 'jpeg' | 'png' | 'webp' | 'gif', channels: 3 | 4 = 3) =>
  sharp({ create: { width: w, height: h, channels, background: { r: 51, g: 102, b: 204, alpha: 0.5 } } })
    [fmt]()
    .toBuffer();

const rejectsWith = (buf: Buffer, statusCode: number, code: string) =>
  expect(processImage(buf)).rejects.toMatchObject({ statusCode, code });

const widths = async (variants: Record<string, Buffer>) =>
  Promise.all(['thumb', 'medium', 'large'].map(async (s) => (await sharp(variants[s]).metadata()).width));

describe('processImage', () => {
  it.each(['jpeg', 'png', 'webp'] as const)('makes 3 WebP sizes from a wide %s', async (fmt) => {
    const result = await processImage(await img(2400, 1200, fmt));

    for (const v of Object.values(result.variants)) {
      expect((await sharp(v).metadata()).format).toBe('webp');
    }
    expect(await widths(result.variants)).toEqual([320, 1024, 1920]);
    expect(result).toMatchObject({ width: 1920, height: 960 });
  });

  it('never enlarges small images', async () => {
    expect(await widths((await processImage(await img(500, 300, 'jpeg'))).variants)).toEqual([320, 500, 500]);
    expect(await widths((await processImage(await img(100, 2000, 'jpeg'))).variants)).toEqual([100, 100, 100]);
  });

  it('auto-rotates and strips EXIF', async () => {
    const input = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#000' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(input).metadata()).orientation).toBe(6);

    const result = await processImage(input);

    expect(result).toMatchObject({ width: 20, height: 40 });
    for (const v of Object.values(result.variants)) {
      const meta = await sharp(v).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
    }
  });

  it('keeps transparency', async () => {
    const result = await processImage(await img(400, 300, 'png', 4));

    expect((await sharp(result.variants.large).metadata()).hasAlpha).toBe(true);
  });

  it('rejects files over 10 MiB before decoding', async () => {
    await rejectsWith(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(MAX_IMAGE_BYTES + 1 - 3)]), 413, 'image_too_large');
  });

  it('lets exactly 10 MiB through the size check', async () => {
    await rejectsWith(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(MAX_IMAGE_BYTES - 3)]), 415, 'unsupported_image_type');
  });

  it('rejects images over 50 megapixels', { timeout: 30_000 }, async () => {
    await rejectsWith(await img(7100, 7100, 'jpeg'), 413, 'image_too_large');
  });

  it.each([
    ['GIF', () => img(10, 10, 'gif')],
    ['SVG', async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')],
    ['text', async () => Buffer.from('hello')],
    ['empty', async () => Buffer.alloc(0)],
    [
      'HEIC header only',
      async () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(4), Buffer.from('mif1heic')]),
    ],
    ['truncated JPEG', async () => (await img(400, 300, 'jpeg')).subarray(0, 200)],
  ])('rejects %s with 415', async (_name, make) => {
    await rejectsWith(await make(), 415, 'unsupported_image_type');
  });
});

describe('variantKey', () => {
  it('names variant files', () => {
    expect(variantKey('listings/a/b', 'thumb')).toBe('listings/a/b-thumb.webp');
  });
});

describe('saveVariants / deleteVariants', () => {
  const bufs = { thumb: Buffer.alloc(1), medium: Buffer.alloc(2), large: Buffer.alloc(3) };
  it('saveVariants puts the 3 webp keys', async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    await saveVariants({ put }, 'k', bufs);
    expect(put.mock.calls.map((c) => [c[0], c[2]])).toEqual([
      ['k-thumb.webp', 'image/webp'], ['k-medium.webp', 'image/webp'], ['k-large.webp', 'image/webp'],
    ]);
  });
  it('saveVariants rejects with the failure after all puts settled', async () => {
    const put = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined);
    await expect(saveVariants({ put }, 'k', bufs)).rejects.toThrow('disk');
    expect(put).toHaveBeenCalledTimes(3);
  });
  it('deleteVariants deletes 3 keys and never throws', async () => {
    const del = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    await expect(deleteVariants({ delete: del }, 'k')).resolves.toBeUndefined();
    expect(del.mock.calls.map((c) => c[0])).toEqual(['k-thumb.webp', 'k-medium.webp', 'k-large.webp']);
  });
});
