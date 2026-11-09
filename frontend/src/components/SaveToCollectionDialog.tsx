import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { Collection } from "../lib/favorites";
import "./SaveToCollectionDialog.css";

type CollectionsStatus = "loading" | "ready" | "error";

type SaveToCollectionDialogProps = {
  name: string;
  collections: Collection[];
  collectionsStatus: CollectionsStatus;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (collectionId: string | null) => void;
  onCreateAndSave: (name: string) => void;
};

export default function SaveToCollectionDialog({
  name,
  collections,
  collectionsStatus,
  busy,
  error,
  onClose,
  onSave,
  onCreateAndSave,
}: SaveToCollectionDialogProps) {
  // `null` means "All Favorites" — save without filing into a collection.
  // The dialog is mounted fresh each time it opens, so this state starts
  // clean without needing an effect to reset it.
  const [selected, setSelected] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  // Close on Escape.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function handleCreateAndSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      return;
    }
    onCreateAndSave(trimmed);
  }

  return createPortal(
    <div className="save-dialog__backdrop" onClick={onClose}>
      <div
        className="save-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="save-dialog__header">
          <h2 id="save-dialog-title">Save {name}</h2>
          <p>Choose where to save this home.</p>
        </div>

        {error && (
          <p role="alert" className="save-dialog__error">
            {error}
          </p>
        )}

        <fieldset className="save-dialog__choices" disabled={busy}>
          <legend className="visually-hidden">Where to save</legend>

          <label className="save-dialog__choice">
            <input
              type="radio"
              name="save-collection"
              checked={selected === null}
              onChange={() => setSelected(null)}
            />
            <span className="save-dialog__choice-body">
              <strong>All Favorites</strong>
              <small>Save to favorites only</small>
            </span>
          </label>

          {collectionsStatus === "loading" && (
            <p className="save-dialog__note">Loading your collections…</p>
          )}

          {collectionsStatus === "error" && (
            <p className="save-dialog__note">
              Couldn&apos;t load your collections. You can still save to
              favorites.
            </p>
          )}

          {collectionsStatus === "ready" &&
            collections.map((collection) => (
              <label key={collection.id} className="save-dialog__choice">
                <input
                  type="radio"
                  name="save-collection"
                  checked={selected === collection.id}
                  onChange={() => setSelected(collection.id)}
                />
                <span className="save-dialog__choice-body">
                  <strong>{collection.name}</strong>
                  <small>
                    {collection.item_count}{" "}
                    {collection.item_count === 1 ? "home" : "homes"}
                  </small>
                </span>
              </label>
            ))}
        </fieldset>

        <form className="save-dialog__new" onSubmit={handleCreateAndSave}>
          <input
            type="text"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="New collection name"
            aria-label="New collection name"
            maxLength={100}
            disabled={busy}
          />
          <button type="submit" disabled={busy || !newName.trim()}>
            Create &amp; save
          </button>
        </form>

        <div className="save-dialog__footer">
          <button
            type="button"
            className="save-dialog__cancel"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="save-dialog__save"
            onClick={() => onSave(selected)}
            disabled={busy}
          >
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
