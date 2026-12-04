import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PostImage } from "../lib/social";
import "./PostImageGallery.css";

export type PostImageGalleryProps = {
  images: PostImage[];
  variant: "feed" | "detail";
};

function buildSrcSet(image: PostImage): string {
  return `${image.urls.thumb} 320w, ${image.urls.medium} 1024w, ${image.urls.large} 1920w`;
}

type LightboxProps = {
  images: PostImage[];
  activeIndex: number;
  onSelectIndex: (nextIndex: number) => void;
  onClose: () => void;
  restoreFocus: () => void;
};

function PostImageLightbox({
  images,
  activeIndex,
  onSelectIndex,
  onClose,
  restoreFocus,
}: LightboxProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(restoreFocus);
  const active = images[activeIndex];
  const total = images.length;

  useEffect(() => {
    restoreFocusRef.current = restoreFocus;
  }, [restoreFocus]);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    closeButtonRef.current?.focus();
    return () => {
      dialog?.close();
      restoreFocusRef.current();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowLeft" && total > 1) {
        event.preventDefault();
        onSelectIndex((activeIndex - 1 + total) % total);
      } else if (event.key === "ArrowRight" && total > 1) {
        event.preventDefault();
        onSelectIndex((activeIndex + 1) % total);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeIndex, onClose, onSelectIndex, total]);

  if (!active) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className="post-gallery-lightbox"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="post-gallery-lightbox__panel">
        <div className="post-gallery-lightbox__header">
          <p id={titleId} className="post-gallery-lightbox__counter">
            Photo {activeIndex + 1} of {total}
          </p>
          <div className="post-gallery-lightbox__header-actions">
            <a
              href={active.urls.large}
              target="_blank"
              rel="noopener noreferrer"
              className="post-gallery-lightbox__full-link"
            >
              Open full size
            </a>
            <button
              ref={closeButtonRef}
              type="button"
              className="community-btn post-gallery-lightbox__close"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <div className="post-gallery-lightbox__stage">
          <img
            src={active.urls.large}
            width={active.width}
            height={active.height}
            alt={`Photo ${activeIndex + 1} of ${total}`}
            className="post-gallery-lightbox__image"
          />
        </div>

        {total > 1 && (
          <div className="post-gallery-lightbox__nav">
            <button
              type="button"
              className="community-btn"
              onClick={() => onSelectIndex((activeIndex - 1 + total) % total)}
            >
              Previous
            </button>
            <button
              type="button"
              className="community-btn"
              onClick={() => onSelectIndex((activeIndex + 1) % total)}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

export default function PostImageGallery({
  images,
  variant,
}: PostImageGalleryProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const sorted = useMemo(
    () => [...images].sort((a, b) => a.display_order - b.display_order),
    [images],
  );

  if (sorted.length === 0) {
    return null;
  }

  const countClass = `post-gallery--count-${Math.min(sorted.length, 4)}`;
  const sizes =
    variant === "detail"
      ? "(max-width: 720px) 100vw, 960px"
      : "(max-width: 720px) 100vw, 480px";

  const clampedActiveIndex =
    activeIndex !== null && activeIndex < sorted.length ? activeIndex : null;

  function handleRestoreFocus() {
    const trigger = triggerRef.current;
    if (trigger && trigger.isConnected) {
      trigger.focus();
    }
    triggerRef.current = null;
  }

  return (
    <>
      <div
        className={`post-gallery post-gallery--${variant} ${countClass}`}
        aria-label={`Post photos (${sorted.length})`}
      >
        {sorted.map((image, index) => {
          const src =
            variant === "detail"
              ? image.urls.medium
              : sorted.length === 1
                ? image.urls.medium
                : image.urls.thumb;

          return (
            <button
              key={image.id}
              type="button"
              className="post-gallery__item"
              aria-label={`View photo ${index + 1} of ${sorted.length} full size`}
              onClick={(event) => {
                triggerRef.current = event.currentTarget;
                setActiveIndex(index);
              }}
            >
              <img
                src={src}
                srcSet={buildSrcSet(image)}
                sizes={sizes}
                width={image.width}
                height={image.height}
                loading="lazy"
                alt={`Photo ${index + 1} of ${sorted.length}`}
                className="post-gallery__img"
              />
            </button>
          );
        })}
      </div>

      {clampedActiveIndex !== null && (
        <PostImageLightbox
          images={sorted}
          activeIndex={clampedActiveIndex}
          onSelectIndex={setActiveIndex}
          onClose={() => setActiveIndex(null)}
          restoreFocus={handleRestoreFocus}
        />
      )}
    </>
  );
}
