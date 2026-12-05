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
  srcSet?: string;
  sizes?: string;
  decoding?: "async" | "sync" | "auto";
  fetchPriority?: "high" | "low" | "auto";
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
  srcSet,
  sizes,
  decoding,
  fetchPriority,
}: CardImageProps) {
  const imageUrl =
    images
      .map((img) => img.urls.medium || img.urls.large || img.urls.thumb)
      .find((url) => url.trim().length > 0) ?? "";
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!imageUrl || failedSrc === imageUrl) {
    return (
      <div className={placeholderClassName}>{placeholderText ?? null}</div>
    );
  }

  return (
    <img
      src={imageUrl}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      onError={() => setFailedSrc(imageUrl)}
    />
  );
}
