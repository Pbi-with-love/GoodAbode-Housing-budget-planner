import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useFavorites } from "../favorites/FavoritesContext";
import type { Collection } from "../lib/favorites";
import {
  addToCollection,
  createCollection,
  fetchCollections,
} from "../services/favoritesService";
import SaveToCollectionDialog from "./SaveToCollectionDialog";
import "./FavoriteButton.css";

type FavoriteButtonProps = {
  housingId: string;
  name: string;
};

type CollectionsStatus = "loading" | "ready" | "error";

function HeartIcon() {
  return (
    <svg
      className="favorite-button__icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.3 5 5.6 5c2 0 3.4 1.1 4.4 2.6C11 6.1 12.4 5 14.4 5c3.3 0 5 3.6 3.4 6.8C19.5 16.1 12 21 12 21z" />
    </svg>
  );
}

export default function FavoriteButton({ housingId, name }: FavoriteButtonProps) {
  const { session } = useAuth();
  const { isFavorite, toggleFavorite } = useFavorites();
  const [busy, setBusy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionsStatus, setCollectionsStatus] =
    useState<CollectionsStatus>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);

  const saved = isFavorite(housingId);

  async function openDialog() {
    if (!session) {
      window.location.assign("/login");
      return;
    }

    setDialogOpen(true);
    setSaveError(null);
    setCollectionsStatus("loading");
    try {
      setCollections(await fetchCollections(session));
      setCollectionsStatus("ready");
    } catch {
      setCollectionsStatus("error");
    }
  }

  async function removeSaved() {
    setBusy(true);
    try {
      await toggleFavorite(housingId);
    } catch {
      // The provider already reverted the optimistic update on failure.
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(collectionId: string | null) {
    if (!session) {
      return;
    }

    setBusy(true);
    setSaveError(null);
    try {
      // File into a collection first (idempotent), then mark it a favorite.
      if (collectionId) {
        await addToCollection(session, collectionId, housingId);
      }
      await toggleFavorite(housingId);
      setDialogOpen(false);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save the home.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAndSave(collectionName: string) {
    if (!session) {
      return;
    }

    setBusy(true);
    setSaveError(null);
    try {
      const collection = await createCollection(session, collectionName);
      await addToCollection(session, collection.id, housingId);
      await toggleFavorite(housingId);
      setDialogOpen(false);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save the home.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={`favorite-button${saved ? " favorite-button--saved" : ""}`}
        aria-pressed={saved}
        aria-label={
          saved ? `Remove ${name} from favorites` : `Save ${name} to favorites`
        }
        title={saved ? "Remove from favorites" : "Save to favorites"}
        onClick={saved ? removeSaved : openDialog}
        disabled={busy}
      >
        <HeartIcon />
      </button>

      {dialogOpen && (
        <SaveToCollectionDialog
          name={name}
          collections={collections}
          collectionsStatus={collectionsStatus}
          busy={busy}
          error={saveError}
          onClose={() => setDialogOpen(false)}
          onSave={(collectionId) => void handleSave(collectionId)}
          onCreateAndSave={(collectionName) => void handleCreateAndSave(collectionName)}
        />
      )}
    </>
  );
}
