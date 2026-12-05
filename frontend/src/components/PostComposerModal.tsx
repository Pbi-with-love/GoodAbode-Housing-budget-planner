import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { AuthSession } from "../lib/auth";
import {
  socialErrorStatus,
  socialErrorText,
  type PostImage,
  type SocialPost,
} from "../lib/social";
import { createPost } from "../services/socialService";
import PostImagePicker, { usePostImageComposer } from "./PostImagePicker";
import UserAvatar from "./UserAvatar";
import "./PostComposerModal.css";

export type PostComposerTriggerProps = {
  userName: string;
  placeholder?: string;
  onOpen: () => void;
  onOpenWithPhotos?: () => void;
};

export type PostComposerModalProps = {
  open: boolean;
  session: AuthSession;
  groupId?: string | null;
  heading?: string;
  loginFrom: string;
  onClose: () => void;
  onPostCreated: (post: SocialPost) => void;
  onPostImageUploaded: (postId: string, image: PostImage) => void;
  onStatusNotice?: (message: string) => void;
};

type ComposerErrorState = {
  message: string;
  status: number | null;
};

export function PostComposerTrigger({
  userName,
  placeholder = "Start a post…",
  onOpen,
  onOpenWithPhotos,
}: PostComposerTriggerProps) {
  return (
    <div className="post-composer-trigger">
      <UserAvatar name={userName} size="md" />
      <button
        type="button"
        className="post-composer-trigger__pill"
        onClick={onOpen}
      >
        {placeholder}
      </button>
      <button
        type="button"
        className="post-composer-trigger__photo-btn"
        aria-label="Add photos to a new post"
        onClick={onOpenWithPhotos ?? onOpen}
      >
        <svg
          className="post-composer-trigger__photo-icon"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
        <span className="post-composer-trigger__photo-label">Photo</span>
      </button>
    </div>
  );
}

export default function PostComposerModal(props: PostComposerModalProps) {
  if (!props.open) {
    return null;
  }
  return <PostComposerDialog {...props} />;
}

function PostComposerDialog({
  session,
  groupId,
  heading = "Create a post",
  loginFrom,
  onClose,
  onPostCreated,
  onPostImageUploaded,
  onStatusNotice,
}: PostComposerModalProps) {
  const headingId = useId();
  const titleInputId = useId();
  const bodyInputId = useId();
  const photosInputId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [composerError, setComposerError] = useState<ComposerErrorState | null>(
    null,
  );
  const imageComposer = usePostImageComposer();

  const busy = publishing || imageComposer.uploading;

  useEffect(() => {
    const element = dialogRef.current;
    const previous = document.activeElement;
    element?.showModal();
    titleInputRef.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, []);

  async function handleRetryImages(itemId?: string) {
    if (!imageComposer.failedPostId || busy) return;
    const targetPostId = imageComposer.failedPostId;
    const { remainingFailedCount } = await imageComposer.retryFailed(
      session,
      itemId,
      (uploaded) => onPostImageUploaded(targetPostId, uploaded),
    );
    if (remainingFailedCount === 0) {
      onStatusNotice?.("All photos uploaded.");
      const hasNewDraft =
        title.trim().length > 0 ||
        body.trim().length > 0 ||
        imageComposer.items.some((item) => item.status === "pending");
      if (!hasNewDraft) {
        onClose();
      }
    }
  }

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const trimmedBody = body.trim();
    const trimmedTitle = title.trim();
    if (!trimmedBody) {
      setComposerError({
        message: "Please write something before publishing.",
        status: null,
      });
      return;
    }

    if (imageComposer.failedPostId !== null) {
      imageComposer.discardFailed();
    }
    const shouldUploadQueued = imageComposer.items.some(
      (item) => item.status === "pending",
    );

    setPublishing(true);
    setComposerError(null);
    try {
      const created = await createPost(session, {
        title: trimmedTitle || null,
        body: trimmedBody,
        ...(groupId ? { group_id: groupId } : {}),
      });
      onPostCreated(created);
      setTitle("");
      setBody("");

      if (shouldUploadQueued) {
        const { failedCount } = await imageComposer.uploadForPost(
          session,
          created.id,
          (uploaded) => onPostImageUploaded(created.id, uploaded),
        );
        if (failedCount === 0) {
          onStatusNotice?.("Post published.");
          onClose();
        }
      } else {
        onStatusNotice?.("Post published.");
        onClose();
      }
    } catch (err) {
      setComposerError({
        message: socialErrorText(err, "Could not publish post."),
        status: socialErrorStatus(err),
      });
    } finally {
      setPublishing(false);
    }
  }

  function handleDismissFailed() {
    if (busy) return;
    imageComposer.clearAll();
    onClose();
  }

  const failedImageCount = imageComposer.items.filter(
    (item) => item.status === "error",
  ).length;

  return (
    <dialog
      ref={dialogRef}
      className="post-composer-modal"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (!busy) onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) {
          onClose();
        }
      }}
    >
      <div className="post-composer-modal__content">
        <header className="post-composer-modal__header">
          <h2 id={headingId}>{heading}</h2>
          <button
            type="button"
            className="post-composer-modal__close"
            aria-label="Close composer"
            disabled={busy}
            onClick={onClose}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <form
          className="post-composer-modal__form"
          noValidate
          onSubmit={(event) => void handlePublish(event)}
        >
          <div className="post-composer-modal__field">
            <label htmlFor={titleInputId}>Title (optional)</label>
            <input
              ref={titleInputRef}
              id={titleInputId}
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Give your post a short headline"
              disabled={busy}
            />
          </div>

          <div className="post-composer-modal__field">
            <label htmlFor={bodyInputId}>Post body</label>
            <textarea
              id={bodyInputId}
              rows={4}
              required
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What would you like to share with the community?"
              disabled={busy}
            />
          </div>

          <PostImagePicker
            inputId={photosInputId}
            items={imageComposer.items}
            onAddFiles={imageComposer.addFiles}
            onRemoveItem={imageComposer.removeItem}
            onRetryItem={
              imageComposer.failedPostId
                ? (id) => void handleRetryImages(id)
                : undefined
            }
            onRetryAll={
              imageComposer.failedPostId
                ? () => void handleRetryImages()
                : undefined
            }
            validationErrors={imageComposer.validationErrors}
            disabled={busy}
          />

          {imageComposer.failedPostId && failedImageCount > 0 && (
            <div className="community-alert" role="alert">
              <span>
                {`Post published; ${failedImageCount} ${failedImageCount === 1 ? "photo" : "photos"} failed to upload.`}
              </span>
              <div className="post-composer-modal__partial-actions">
                <Link
                  className="community-btn"
                  to={`/community/posts/${imageComposer.failedPostId}`}
                >
                  Edit post
                </Link>
                <button
                  type="button"
                  className="community-btn"
                  disabled={busy}
                  onClick={handleDismissFailed}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {composerError && (
            <div className="community-alert" role="alert">
              <span>
                {composerError.status === 401
                  ? "Your session has expired. Please sign in again."
                  : composerError.message}
              </span>
              {composerError.status === 401 && (
                <Link
                  className="community-btn"
                  to="/login"
                  state={{ from: loginFrom }}
                >
                  Sign in
                </Link>
              )}
            </div>
          )}

          <div className="post-composer-modal__actions">
            <button
              type="submit"
              className="community-btn community-btn--primary"
              disabled={busy}
            >
              {busy ? "Publishing…" : "Publish post"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
