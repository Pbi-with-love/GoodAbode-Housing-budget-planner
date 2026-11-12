import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

/**
 * Demo photos for the seeded demo listings. The listing cards read
 * `images[0].urls.medium`, so each photo is rendered to the same three WebP
 * variants the upload pipeline produces (see src/modules/media/media.image.ts).
 *
 * The files are bundled under media/, so nothing is fetched at runtime; only
 * `npm run media:demo` (or a first `seed:demo-images`) needs network access.
 *
 * Photos: Pexels (https://www.pexels.com/license/) — see media/listings/demo/CREDITS.md.
 */
export const IMAGE_SIZES = { thumb: 320, medium: 1024, large: 1920 } as const;
export type ImageSize = keyof typeof IMAGE_SIZES;

/** Cards are landscape (~16:10); 3:2 keeps the photos usable on detail pages too. */
const ASPECT_RATIO = 3 / 2;
/** Wider than the largest variant, so the 1920px version is downscaled, not upscaled. */
const SOURCE_WIDTH = 2400;

export interface DemoPhoto {
  /** Storage key, exactly as housing_images.storage_key holds it. */
  key: string;
  /** Seeded listing the photo belongs to (matched by name). */
  listing: string;
  room: string;
  sizeM2: number;
  /** Pexels photo id; the source URLs live in media/listings/demo/CREDITS.md. */
  pexelsId: number;
}

export const DEMO_PHOTOS: DemoPhoto[] = [
  {
    key: 'listings/demo/tammela-1',
    listing: 'Tammela Demo Studio',
    room: 'Studio',
    sizeM2: 32,
    pexelsId: 813692,
  },
  {
    key: 'listings/demo/kaleva-1',
    listing: 'Kaleva Demo Apartment',
    room: 'Living room',
    sizeM2: 56,
    pexelsId: 11296221,
  },
  {
    key: 'listings/demo/hervanta-shared-1',
    listing: 'Hervanta Demo Shared Home',
    room: 'Shared living room',
    sizeM2: 78,
    pexelsId: 9565782,
  },
  {
    key: 'listings/demo/hervanta-family-1',
    listing: 'Hervanta Demo Family Home',
    room: 'Family room',
    sizeM2: 94,
    pexelsId: 2988860,
  },
  {
    key: 'listings/demo/pyynikki-1',
    listing: 'Pyynikki Demo Apartment',
    room: 'Living room',
    sizeM2: 61,
    pexelsId: 4846101,
  },
  {
    key: 'listings/demo/hatanpaa-1',
    listing: 'Hatanpää Demo Shared Home',
    room: 'Kitchen and living room',
    sizeM2: 85,
    pexelsId: 19916702,
  },
];

export function mediaRoot(): string {
  return process.env.MEDIA_ROOT ? resolve(process.env.MEDIA_ROOT) : join(import.meta.dirname, '..', 'media');
}

export function variantPath(key: string, size: ImageSize): string {
  return join(mediaRoot(), `${key}-${size}.webp`);
}

function photoUrl(pexelsId: number): string {
  return `https://images.pexels.com/photos/${pexelsId}/pexels-photo-${pexelsId}.jpeg?auto=compress&cs=tinysrgb&w=${SOURCE_WIDTH}`;
}

export async function downloadPhoto(photo: DemoPhoto): Promise<Buffer> {
  const response = await fetch(photoUrl(photo.pexelsId), {
    headers: { 'user-agent': 'sp-hephaestus-demo-seed/1.0' },
  });
  if (!response.ok) {
    throw new Error(`Pexels photo ${photo.pexelsId} failed: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Writes the three WebP variants for one photo. Portrait shots are centre-cropped
 * with sharp's attention strategy, so the result stays a usable landscape card.
 */
export async function renderDemoImage(
  photo: DemoPhoto,
  options: { source?: Buffer } = {},
): Promise<{ width: number; height: number; bytes: Record<ImageSize, number> }> {
  const source = options.source ?? (await downloadPhoto(photo));
  const bytes = {} as Record<ImageSize, number>;
  const sizeNames = Object.keys(IMAGE_SIZES) as ImageSize[];

  const written = await Promise.all(
    sizeNames.map(async (size) => {
      const width = IMAGE_SIZES[size];
      const buffer = await sharp(source)
        .rotate()
        .resize({ width, height: Math.round(width / ASPECT_RATIO), fit: 'cover', position: sharp.strategy.attention })
        .webp({ quality: 82 })
        .toBuffer();
      const path = variantPath(photo.key, size);
      await mkdir(join(path, '..'), { recursive: true });
      await writeFile(path, buffer);
      bytes[size] = buffer.length;
      return { size, buffer };
    }),
  );

  const large = await sharp(written.find((w) => w.size === 'large')!.buffer).metadata();
  return { width: large.width ?? 0, height: large.height ?? 0, bytes };
}

/** Renders any variant that is missing from disk; existing files are left alone. */
export async function ensureDemoImages(): Promise<void> {
  const missing = [] as DemoPhoto[];
  for (const photo of DEMO_PHOTOS) {
    const present = await stat(variantPath(photo.key, 'large')).then(() => true, () => false);
    if (!present) missing.push(photo);
  }
  for (const photo of missing) await renderDemoImage(photo);
}

/** Metadata of an already-rendered photo, read back from disk. */
export async function localImageMeta(photo: DemoPhoto): Promise<{ width: number; height: number; bytes: Record<ImageSize, number> }> {
  const large = await stat(variantPath(photo.key, 'large'));
  const meta = await sharp(variantPath(photo.key, 'large')).metadata();
  const sizes = await Promise.all(
    (Object.keys(IMAGE_SIZES) as ImageSize[]).map(async (size) => [size, (await stat(variantPath(photo.key, size))).size] as const),
  );
  return {
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    bytes: Object.fromEntries(sizes) as Record<ImageSize, number>,
  };
}
