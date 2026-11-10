import { createContext, useContext } from "react";

export type FavoritesStatus = "idle" | "loading" | "ready" | "error";

export type FavoritesContextValue = {
  favoriteIds: ReadonlySet<string>;
  status: FavoritesStatus;
  isFavorite: (housingId: string) => boolean;
  toggleFavorite: (housingId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

// A safe default so cards still render (as not saved) when no provider is
// mounted, e.g. in isolated unit tests.
export const FavoritesContext = createContext<FavoritesContextValue>({
  favoriteIds: new Set(),
  status: "idle",
  isFavorite: () => false,
  toggleFavorite: async () => {
    throw new Error("FavoritesProvider is missing.");
  },
  refresh: async () => {},
});

export function useFavorites(): FavoritesContextValue {
  return useContext(FavoritesContext);
}
