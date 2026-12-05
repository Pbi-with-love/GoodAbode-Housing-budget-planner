import { useEffect, useId, useRef, useState } from "react";
import "./CommunityConfirmDialog.css";

type Props = {
  title: string;
  description: string;
  confirmLabel: string;
  confirmingLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
};

export default function CommunityConfirmDialog({
  title,
  description,
  confirmLabel,
  confirmingLabel = "Working…",
  destructive = false,
  onConfirm,
  onClose,
}: Props) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialogRef.current;
    const previous = document.activeElement;
    element?.showModal();
    cancelRef.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, []);

  async function handleConfirm() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "That action could not be completed. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="community-confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={descId}>{description}</p>
      {error && <p role="alert" className="community-confirm-dialog__error">{error}</p>}
      <div className="community-confirm-dialog__actions">
        <button ref={cancelRef} type="button" disabled={pending} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={destructive ? "community-confirm-dialog__danger" : "community-confirm-dialog__primary"}
          disabled={pending}
          onClick={() => void handleConfirm()}
        >
          {pending ? confirmingLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
