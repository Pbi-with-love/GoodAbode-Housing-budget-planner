import { useState, type SyntheticEvent } from "react";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import {
  deleteListingPhoto,
  reorderListingPhotos,
  uploadListingPhoto,
} from "../services/housingService";
import "./ListingPhotos.css";

export type ListingPhotosProps = {
  option: HousingOption;
  session: AuthSession;
  onChanged: () => Promise<void>;
  id?: string;
  open?: boolean;
  onToggle?: (open: boolean) => void;
};

export default function ListingPhotos({
  option,
  session,
  onChanged,
  id,
  open,
  onToggle,
}: ListingPhotosProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sortedImages = [...option.images].sort(
    (a, b) => a.display_order - b.display_order,
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update photos.");
    } finally {
      setBusy(false);
    }
  }

  function handleToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    const nextOpen = event.currentTarget.open;
    if (onToggle && nextOpen !== open) {
      onToggle(nextOpen);
    }
  }

  return (
    <details
      id={id}
      className="listing-photos"
      open={open}
      onToggle={handleToggle}
    >
      <summary className="listing-photos__summary">
        Photos ({sortedImages.length})
      </summary>

      <div className="listing-photos__body">
        <p className="listing-photos__hint">
          At least one photo is required to publish. The first photo is the cover.
        </p>

        {sortedImages.length > 0 && (
          <ul className="listing-photos__list">
            {sortedImages.map((image, index) => (
              <li key={image.id} className="listing-photos__item">
                <div className="listing-photos__thumb-wrap">
                  <img
                    className="listing-photos__thumb"
                    src={image.urls.thumb}
                    alt={`${option.name}, photo ${index + 1}`}
                    width={100}
                    height={75}
                  />
                  {index === 0 && (
                    <span className="listing-photos__cover-tag">Cover</span>
                  )}
                </div>

                <div className="listing-photos__item-actions">
                  <button
                    type="button"
                    className="listing-photos__btn"
                    disabled={busy || index === 0}
                    onClick={() =>
                      void run(() =>
                        reorderListingPhotos(session, option.id, [
                          image.id,
                          ...sortedImages
                            .filter((item) => item.id !== image.id)
                            .map((item) => item.id),
                        ]),
                      )
                    }
                  >
                    Make cover
                  </button>
                  <button
                    type="button"
                    className="listing-photos__btn listing-photos__btn--danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Delete this photo?")) {
                        void run(() =>
                          deleteListingPhoto(session, option.id, image.id),
                        );
                      }
                    }}
                  >
                    Delete photo
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <label className="listing-photos__upload">
          <span className="listing-photos__upload-label">
            Add photo to {option.name}
          </span>
          <input
            className="listing-photos__file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) {
                void run(() => uploadListingPhoto(session, option.id, file));
              }
            }}
          />
        </label>

        {busy && (
          <p className="listing-photos__status" role="status">
            Updating photos…
          </p>
        )}
        {error && (
          <p className="listing-photos__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
