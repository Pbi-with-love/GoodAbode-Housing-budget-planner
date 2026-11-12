import sharp from 'sharp';
import { AppError } from '../../shared/errors.js';
import type { StorageDriver } from './media.storage.js';

export const IMAGE_SIZES = { thumb: 320, medium: 1024, large: 1920 } as const;
export type ImageSize = keyof typeof IMAGE_SIZES;

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 50_000_000;

export interface ProcessedImage {
  /** Dimensions of the `large` variant. */
  width: number;
  height: number;
  variants: Record<ImageSize, Buffer>;
}

export function variantKey(storageKey: string, size: ImageSize): string {
  return `${storageKey}-${size}.webp`;
}

const tooLarge = () => AppError.payloadTooLarge('Image is too large.', 'image_too_large');
const unsupported = () =>
  AppError.unsupportedMediaType('Unsupported image type. Upload a JPEG, PNG or WebP image.', 'unsupported_image_type');

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

// JPEG, PNG, WebP or HEIC by magic bytes; anything else never reaches sharp.
function isAllowedImage(b: Buffer): boolean {
  const ascii = (start: number, end: number) => b.toString('latin1', start, end);
  return (
    b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') ||
    (ascii(4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(8, 12)))
  );
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length > MAX_IMAGE_BYTES) throw tooLarge();
  if (!isAllowedImage(input)) throw unsupported();

  let pixels: number;
  try {
    const { width = 0, height = 0 } = await sharp(input, { limitInputPixels: false }).metadata();
    pixels = width * height;
  } catch {
    throw unsupported();
  }
  if (pixels > MAX_INPUT_PIXELS) throw tooLarge();

  try {
    // .rotate() applies EXIF orientation; no withMetadata/keepExif, so EXIF and GPS are dropped.
    const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    const [thumb, medium, large] = await Promise.all(
      [IMAGE_SIZES.thumb, IMAGE_SIZES.medium, IMAGE_SIZES.large].map((width) =>
        base.clone().resize({ width, withoutEnlargement: true }).webp().toBuffer({ resolveWithObject: true }),
      ),
    );
    return {
      width: large!.info.width,
      height: large!.info.height,
      variants: { thumb: thumb!.data, medium: medium!.data, large: large!.data },
    };
  } catch {
    throw unsupported();
  }
}

const SIZES = Object.keys(IMAGE_SIZES) as ImageSize[];

export async function saveVariants(
  storage: Pick<StorageDriver, 'put'>,
  key: string,
  variants: Record<ImageSize, Buffer>,
): Promise<void> {
  // allSettled: wait for in-flight puts so cleanup cannot race a late write.
  const puts = await Promise.allSettled(SIZES.map((s) => storage.put(variantKey(key, s), variants[s], 'image/webp')));
  const failed = puts.find((p): p is PromiseRejectedResult => p.status === 'rejected');
  if (failed) throw failed.reason;
}

export async function deleteVariants(storage: Pick<StorageDriver, 'delete'>, key: string): Promise<void> {
  await Promise.allSettled(SIZES.map((s) => storage.delete(variantKey(key, s))));
}
