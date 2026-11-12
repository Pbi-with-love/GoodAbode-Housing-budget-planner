import { useState } from "react";
import type { HousingImage } from "../lib/housing";

type CardImageProps = {
  images: HousingImage[];
  alt: string;
  placeholderClassName: string;
  placeholderText?: string;
  width?: string | number;
  height?: string | number;
  loading?: "lazy" | "eager";
};

/** Renders the first valid listing image, falling back to a placeholder if missing or broken. */
export default function CardImage({
  images,
  alt,
  placeholderClassName,
  placeholderText,
  width,
  height,
  loading,
}: CardImageProps) {
  const imageUrl =
    images.find((img) => img.image_url.trim().length > 0)?.image_url ?? "";
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!imageUrl || failedSrc === imageUrl) {
    return (
      <div className={placeholderClassName}>{placeholderText ?? null}</div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      onError={() => setFailedSrc(imageUrl)}
    />
  );
}
