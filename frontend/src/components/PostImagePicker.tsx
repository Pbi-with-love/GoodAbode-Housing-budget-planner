import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { AuthSession } from "../lib/auth";
import {
  ACCEPTED_POST_IMAGE_ACCEPT,
  MAX_IMAGES_PER_POST,
  socialInteractionErrorText,
  validatePostImageFiles,
  type PostImage,
} from "../lib/social";
import { uploadPostImage } from "../services/socialService";
import "./PostImagePicker.css";

export type QueuedPostImage = {
  id: string;
  file: File;
  previewUrl: string;
  status: "pending" | "uploading" | "uploaded" | "error";
  error?: string;
};

export type PostImagePickerProps = {
  items: QueuedPostImage[];
  onAddFiles: (files: File[]) => void;
  onRemoveItem: (id: string) => void;
  onRetryItem?: (id: string) => void;
  onRetryAll?: () => void;
  validationErrors: string[];
  disabled?: boolean;
  inputId?: string;
};

export type PostImageUploadResult = {
  uploaded: PostImage[];
  failedCount: number;
  remainingFailedCount: number;
};

// eslint-disable-next-line react-refresh/only-export-components
export function usePostImageComposer() {
  const [items, setItems] = useState<QueuedPostImage[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [failedPostId, setFailedPostId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const itemsRef = useRef<QueuedPostImage[]>([]);
  const failedPostIdRef = useRef<string | null>(null);
  const nextIdRef = useRef(0);

  const commitItems = useCallback((next: QueuedPostImage[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const commitFailedPostId = useCallback((next: string | null) => {
    failedPostIdRef.current = next;
    setFailedPostId(next);
  }, []);

  const patchItem = useCallback(
    (id: string, patch: Partial<QueuedPostImage>) => {
      const next = itemsRef.current.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      );
      itemsRef.current = next;
      setItems(next);
    },
    [],
  );

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      itemsRef.current = [];
    };
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      const { accepted, errors } = validatePostImageFiles(
        files,
        itemsRef.current.length,
      );
      setValidationErrors(errors);
      if (accepted.length === 0) {
        return;
      }
      const created: QueuedPostImage[] = accepted.map((file) => {
        nextIdRef.current += 1;
        return {
          id: `queued-image-${nextIdRef.current}`,
          file,
          previewUrl: URL.createObjectURL(file),
          status: "pending",
        };
      });
      commitItems([...itemsRef.current, ...created]);
    },
    [commitItems],
  );

  const removeItem = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) {
        return;
      }
      URL.revokeObjectURL(target.previewUrl);
      const next = itemsRef.current.filter((item) => item.id !== id);
      commitItems(next);
      if (!next.some((item) => item.status === "error")) {
        commitFailedPostId(null);
      }
    },
    [commitFailedPostId, commitItems],
  );

  const clearAll = useCallback(() => {
    for (const item of itemsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    commitItems([]);
    setValidationErrors([]);
    commitFailedPostId(null);
  }, [commitFailedPostId, commitItems]);

  const discardFailed = useCallback(() => {
    const remaining: QueuedPostImage[] = [];
    for (const item of itemsRef.current) {
      if (item.status === "error") {
        URL.revokeObjectURL(item.previewUrl);
      } else {
        remaining.push(item);
      }
    }
    commitItems(remaining);
    commitFailedPostId(null);
  }, [commitFailedPostId, commitItems]);

  const runSequentialUpload = useCallback(
    async (
      session: AuthSession,
      postId: string,
      targets: QueuedPostImage[],
      onImageUploaded?: (image: PostImage) => void,
    ): Promise<PostImageUploadResult> => {
      if (targets.length === 0) {
        const remainingFailedCount = itemsRef.current.filter(
          (item) => item.status === "error",
        ).length;
        return { uploaded: [], failedCount: 0, remainingFailedCount };
      }

      setUploading(true);
      setValidationErrors([]);

      const uploaded: PostImage[] = [];
      const succeededIds = new Set<string>();
      let failedCount = 0;

      try {
        for (const item of targets) {
          patchItem(item.id, { status: "uploading", error: undefined });
          try {
            const image = await uploadPostImage(session, postId, item.file);
            uploaded.push(image);
            succeededIds.add(item.id);
            patchItem(item.id, { status: "uploaded", error: undefined });
            onImageUploaded?.(image);
          } catch (err) {
            failedCount += 1;
            const message = socialInteractionErrorText(
              err,
              "image",
              "Could not upload photo.",
            );
            patchItem(item.id, { status: "error", error: message });
          }
        }

        for (const item of itemsRef.current) {
          if (succeededIds.has(item.id)) {
            URL.revokeObjectURL(item.previewUrl);
          }
        }

        const remaining = itemsRef.current.filter(
          (item) => !succeededIds.has(item.id),
        );
        commitItems(remaining);

        const remainingFailedCount = remaining.filter(
          (item) => item.status === "error",
        ).length;

        if (failedCount === 0 && remainingFailedCount === 0) {
          commitFailedPostId(null);
        } else {
          commitFailedPostId(postId);
        }

        return { uploaded, failedCount, remainingFailedCount };
      } finally {
        setUploading(false);
      }
    },
    [commitFailedPostId, commitItems, patchItem],
  );

  const uploadForPost = useCallback(
    async (
      session: AuthSession,
      postId: string,
      onImageUploaded?: (image: PostImage) => void,
    ): Promise<PostImageUploadResult> => {
      const queue = itemsRef.current.filter(
        (item) => item.status === "pending",
      );
      return runSequentialUpload(session, postId, queue, onImageUploaded);
    },
    [runSequentialUpload],
  );

  const retryFailed = useCallback(
    async (
      session: AuthSession,
      itemId?: string,
      onImageUploaded?: (image: PostImage) => void,
    ): Promise<PostImageUploadResult> => {
      const postId = failedPostIdRef.current;
      if (!postId) {
        return { uploaded: [], failedCount: 0, remainingFailedCount: 0 };
      }
      const targets = itemsRef.current.filter(
        (item) =>
          item.status === "error" &&
          (itemId === undefined || item.id === itemId),
      );
      return runSequentialUpload(session, postId, targets, onImageUploaded);
    },
    [runSequentialUpload],
  );

  return {
    items,
    validationErrors,
    failedPostId,
    uploading,
    addFiles,
    removeItem,
    clearAll,
    discardFailed,
    uploadForPost,
    retryFailed,
  };
}

export default function PostImagePicker({
  items,
  onAddFiles,
  onRemoveItem,
  onRetryItem,
  onRetryAll,
  validationErrors,
  disabled = false,
  inputId,
}: PostImagePickerProps) {
  const generatedId = useId();
  const resolvedInputId = inputId ?? generatedId;
  const atLimit = items.length >= MAX_IMAGES_PER_POST;
  const hasErrors = items.some((item) => item.status === "error");

  const inputDisabled = disabled || atLimit;

  return (
    <div className="post-image-picker">
      <div className="post-image-picker__controls">
        <label
          htmlFor={resolvedInputId}
          className={`community-btn post-image-picker__upload-btn${inputDisabled ? " post-image-picker__upload-btn--disabled" : ""}`}
        >
          <input
            id={resolvedInputId}
            type="file"
            className="post-image-picker__input visually-hidden"
            accept={ACCEPTED_POST_IMAGE_ACCEPT}
            multiple
            disabled={inputDisabled}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) {
                onAddFiles(files);
              }
            }}
          />
          <span>
            Add photos ({items.length}/{MAX_IMAGES_PER_POST})
          </span>
        </label>
        <p className="post-image-picker__hint">
          JPEG, PNG, WebP, or HEIC, up to 10 MB each.
        </p>
        {hasErrors && onRetryAll && (
          <button
            type="button"
            className="community-btn"
            disabled={disabled}
            onClick={onRetryAll}
          >
            Retry failed uploads
          </button>
        )}
      </div>

      {validationErrors.length > 0 && (
        <div role="alert" className="community-alert post-image-picker__alerts">
          <ul className="post-image-picker__error-list">
            {validationErrors.map((message, index) => (
              <li key={`${index}-${message}`}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {items.length > 0 && (
        <ul className="post-image-picker__grid">
          {items.map((item) => (
            <li
              key={item.id}
              className={`post-image-picker__card post-image-picker__card--${item.status}`}
            >
              <img
                src={item.previewUrl}
                alt={item.file.name}
                width={120}
                height={90}
                className="post-image-picker__thumb"
              />
              <div className="post-image-picker__meta">
                <p className="post-image-picker__filename" title={item.file.name}>
                  {item.file.name}
                </p>

                {item.status === "uploading" && (
                  <p role="status" className="post-image-picker__status">
                    Uploading…
                  </p>
                )}

                {item.status === "uploaded" && (
                  <p className="post-image-picker__status post-image-picker__status--ok">
                    Uploaded
                  </p>
                )}

                {item.status === "error" && (
                  <p role="alert" className="post-image-picker__item-error">
                    {item.error || "Could not upload photo."}
                  </p>
                )}

                <div className="post-image-picker__actions">
                  {item.status === "error" && onRetryItem && (
                    <button
                      type="button"
                      className="community-btn post-image-picker__btn"
                      disabled={disabled}
                      onClick={() => onRetryItem(item.id)}
                    >
                      Retry
                    </button>
                  )}

                  {item.status !== "uploading" && (
                    <button
                      type="button"
                      className="community-btn post-image-picker__btn"
                      disabled={disabled}
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => onRemoveItem(item.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
