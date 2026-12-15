export const IMAGE_SIZES = { thumb: 320, medium: 1024, large: 1920 } as const;
export type ImageSize = keyof typeof IMAGE_SIZES;

export function variantKey(storageKey: string, size: ImageSize): string {
  return `${storageKey}-${size}.webp`;
}
