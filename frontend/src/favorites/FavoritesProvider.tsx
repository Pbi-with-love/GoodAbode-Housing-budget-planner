import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  addFavorite,
  fetchFavoriteIds,
  removeFavorite,
} from "../services/favoritesService";
import { FavoritesContext, type FavoritesStatus } from "./FavoritesContext";

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<FavoritesStatus>("idle");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadIds() {
      if (!session) {
        setFavoriteIds(new Set());
        setStatus("idle");
        return;
      }

      setStatus("loading");
      try {
        const ids = await fetchFavoriteIds(session);
        if (cancelled) {
          return;
        }
        setFavoriteIds(new Set(ids));
        setStatus("ready");
      } catch {
        if (!cancelled) {
          setStatus("error");
        }
      }
    }

    void loadIds();
    return () => {
      cancelled = true;
    };
  }, [session, reloadToken]);

  const isFavorite = useCallback(
    (housingId: string) => favoriteIds.has(housingId),
    [favoriteIds],
  );

  const toggleFavorite = useCallback(
    async (housingId: string) => {
      if (!session) {
        throw new Error("You must be logged in to save a home.");
      }

      const wasSaved = favoriteIds.has(housingId);

      // Optimistically flip the heart; revert if the request fails.
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (wasSaved) {
          next.delete(housingId);
        } else {
          next.add(housingId);
        }
        return next;
      });

      try {
        if (wasSaved) {
          await removeFavorite(session, housingId);
        } else {
          await addFavorite(session, housingId);
        }
      } catch (error) {
        setFavoriteIds((current) => {
          const next = new Set(current);
          if (wasSaved) {
            next.add(housingId);
          } else {
            next.delete(housingId);
          }
          return next;
        });
        throw error;
      }
    },
    [session, favoriteIds],
  );

  const refresh = useCallback(async () => {
    setReloadToken((current) => current + 1);
  }, []);

  const value = useMemo(
    () => ({ favoriteIds, status, isFavorite, toggleFavorite, refresh }),
    [favoriteIds, status, isFavorite, toggleFavorite, refresh],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}
