import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { AuthSession } from "../lib/auth";
import {
  ACCEPTED_POST_IMAGE_ACCEPT,
  MAX_IMAGES_PER_POST,
  socialInteractionErrorText,
  validatePostImageFiles,
  type PostImage,
} from "../lib/social";
import {
  deletePostImage,
  reorderPostImages,
  uploadPostImage,
} from "../services/socialService";
import CommunityConfirmDialog from "./CommunityConfirmDialog";
import "./PostImagesEditor.css";

export type PostImagesEditorProps = {
  session: AuthSession;
  postId: string;
  images: PostImage[];
  onImagesChange: (nextImages: PostImage[]) => void;
  disabled?: boolean;
};

type BusyAction = "uploading" | "reordering" | "deleting" | null;

const BUSY_STATUS_TEXT: Record<Exclude<BusyAction, null>, string> = {
  uploading: "Uploading photos…",
  reordering: "Reordering photos…",
  deleting: "Deleting photo…",
};

export default function PostImagesEditor({
  session,
  postId,
  images,
  onImagesChange,
  disabled = false,
}: PostImagesEditorProps) {
  const inputId = useId();
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<PostImage | null>(null);

  const sorted = useMemo(
    () => [...images].sort((a, b) => a.display_order - b.display_order),
    [images],
  );
  const latestSortedRef = useRef<PostImage[]>(sorted);
  const mountedRef = useRef(true);

  useEffect(() => {
    latestSortedRef.current = sorted;
  }, [sorted]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const busy = busyAction !== null;
  const atLimit = sorted.length >= MAX_IMAGES_PER_POST;

  async function handleReorder(nextIds: string[]) {
    if (busy || disabled) return;
    setBusyAction("reordering");
    setErrors([]);
    try {
      const reordered = await reorderPostImages(session, postId, nextIds);
      if (!mountedRef.current) return;
      onImagesChange(reordered);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrors([
        socialInteractionErrorText(
          err,
          "image",
          "Could not reorder photos.",
        ),
      ]);
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  }

  function handleMoveFirst(targetId: string) {
    const others = sorted
      .filter((image) => image.id !== targetId)
      .map((image) => image.id);
    void handleReorder([targetId, ...others]);
  }

  function handleSwap(indexA: number, indexB: number) {
    if (
      indexA < 0 ||
      indexB < 0 ||
      indexA >= sorted.length ||
      indexB >= sorted.length
    ) {
      return;
    }
    const nextIds = sorted.map((image) => image.id);
    [nextIds[indexA], nextIds[indexB]] = [nextIds[indexB], nextIds[indexA]];
    void handleReorder(nextIds);
  }

  async function handleAddFiles(files: File[]) {
    if (busy || disabled || files.length === 0) return;

    const { accepted, errors: validationErrors } = validatePostImageFiles(
      files,
      sorted.length,
    );

    if (accepted.length === 0) {
      setErrors(validationErrors);
      return;
    }

    setBusyAction("uploading");
    const nextErrors = [...validationErrors];
    setErrors(nextErrors);

    try {
      for (const file of accepted) {
        try {
          const uploaded = await uploadPostImage(session, postId, file);
          const next = [
            ...latestSortedRef.current.filter((img) => img.id !== uploaded.id),
            uploaded,
          ].sort((a, b) => a.display_order - b.display_order);
          latestSortedRef.current = next;
          if (!mountedRef.current) return;
          onImagesChange(next);
        } catch (err) {
          if (!mountedRef.current) return;
          const message = socialInteractionErrorText(
            err,
            "image",
            "Could not upload photo.",
          );
          nextErrors.push(`${file.name}: ${message}`);
          setErrors([...nextErrors]);
        }
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setBusyAction("deleting");
    setErrors([]);
    try {
      await deletePostImage(session, postId, targetId);
      const remaining = latestSortedRef.current
        .filter((image) => image.id !== targetId)
        .map((image, index) => ({ ...image, display_order: index }));
      latestSortedRef.current = remaining;
      if (mountedRef.current) {
        onImagesChange(remaining);
      }
    } catch (err) {
      const message = socialInteractionErrorText(
        err,
        "image",
        "Could not delete photo.",
      );
      throw new Error(message, { cause: err });
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  }

  return (
    <section
      className="post-images-editor"
      aria-label="Manage post photos"
    >
      <div className="post-images-editor__header">
        <p className="post-images-editor__title">
          Photos ({sorted.length}/{MAX_IMAGES_PER_POST})
        </p>
        <p className="post-images-editor__hint">
          The first photo appears as the cover. JPEG, PNG, WebP, or HEIC, up to
          10 MB each.
        </p>
      </div>

      {sorted.length > 0 && (
        <ul className="post-images-editor__list">
          {sorted.map((image, index) => (
            <li key={image.id} className="post-images-editor__item">
              <div className="post-images-editor__preview">
                <img
                  src={image.urls.thumb}
                  width={image.width}
                  height={image.height}
                  alt={`Photo ${index + 1} of ${sorted.length}`}
                  className="post-images-editor__thumb"
                />
              </div>

              <div className="post-images-editor__details">
                <div className="post-images-editor__badges">
                  <span className="post-images-editor__position">
                    Photo {index + 1} of {sorted.length}
                  </span>
                  {index === 0 && (
                    <span className="community-role-badge post-images-editor__cover">
                      Cover
                    </span>
                  )}
                </div>

                <div className="post-images-editor__actions">
                  <button
                    type="button"
                    className="community-btn post-images-editor__btn"
                    disabled={busy || disabled || index === 0}
                    onClick={() => handleMoveFirst(image.id)}
                  >
                    Move first
                  </button>
                  <button
                    type="button"
                    className="community-btn post-images-editor__btn"
                    disabled={busy || disabled || index === 0}
                    onClick={() => handleSwap(index, index - 1)}
                  >
                    Move earlier
                  </button>
                  <button
                    type="button"
                    className="community-btn post-images-editor__btn"
                    disabled={busy || disabled || index === sorted.length - 1}
                    onClick={() => handleSwap(index, index + 1)}
                  >
                    Move later
                  </button>
                  <button
                    type="button"
                    className="community-btn community-btn--danger post-images-editor__btn"
                    disabled={busy || disabled}
                    onClick={() => setPendingDelete(image)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="post-images-editor__upload">
        <label
          htmlFor={inputId}
          className={`community-btn post-images-editor__upload-btn${busy || disabled || atLimit ? " post-images-editor__upload-btn--disabled" : ""}`}
        >
          <input
            id={inputId}
            type="file"
            className="post-images-editor__input visually-hidden"
            accept={ACCEPTED_POST_IMAGE_ACCEPT}
            multiple
            disabled={busy || disabled || atLimit}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) {
                void handleAddFiles(files);
              }
            }}
          />
          <span>Add photos</span>
        </label>
      </div>

      {busyAction !== null && (
        <p role="status" className="post-images-editor__status">
          {BUSY_STATUS_TEXT[busyAction]}
        </p>
      )}

      {errors.length > 0 && (
        <div role="alert" className="community-alert post-images-editor__alerts">
          <ul className="post-images-editor__error-list">
            {errors.map((message, index) => (
              <li key={`${index}-${message}`}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {pendingDelete && (
        <CommunityConfirmDialog
          title="Delete photo?"
          description="This permanently removes the photo from this post."
          confirmLabel="Delete photo"
          confirmingLabel="Deleting…"
          destructive
          onConfirm={handleConfirmDelete}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </section>
  );
}
