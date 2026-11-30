import { useEffect, useRef, useState } from "react";
import "./ConversationDeleteDialog.css";

type Props = { description: string; onConfirm: () => Promise<void>; onClose: () => void };
export default function ConversationDeleteDialog({ description, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal(); cancel.current?.focus();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  async function confirm() {
    if (pending) return;
    setPending(true); setError("");
    try { await onConfirm(); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not delete the conversation. Try again."); }
    finally { setPending(false); }
  }
  return <dialog ref={dialog} className="conversation-delete-dialog" aria-labelledby="delete-conversation-title" aria-describedby="delete-conversation-description" onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <h2 id="delete-conversation-title">Delete conversation?</h2>
    <p id="delete-conversation-description">{description}</p>
    {error && <p role="alert">{error}</p>}
    <div><button ref={cancel} type="button" disabled={pending} onClick={onClose}>Cancel</button><button className="delete-confirm" type="button" disabled={pending} onClick={() => void confirm()}>{pending ? "Deleting…" : "Delete conversation"}</button></div>
  </dialog>;
}
