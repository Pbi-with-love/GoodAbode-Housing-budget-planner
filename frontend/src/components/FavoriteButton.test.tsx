import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextValue } from "../auth/AuthContext";
import { AuthContext } from "../auth/AuthContext";
import type { FavoritesContextValue } from "../favorites/FavoritesContext";
import { FavoritesContext } from "../favorites/FavoritesContext";
import type { AuthSession } from "../lib/auth";
import type { Collection } from "../lib/favorites";
import {
  addToCollection,
  createCollection,
  fetchCollections,
} from "../services/favoritesService";
import FavoriteButton from "./FavoriteButton";

vi.mock("../services/favoritesService", () => ({
  fetchCollections: vi.fn().mockResolvedValue([]),
  addToCollection: vi.fn().mockResolvedValue(undefined),
  createCollection: vi.fn().mockResolvedValue(undefined),
}));

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-123",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

function authValue(isAuthenticated: boolean): AuthContextValue {
  return {
    session: isAuthenticated ? session : null,
    user: isAuthenticated ? session.user : null,
    isAuthenticated,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  };
}

function favoritesValue(
  favoriteIds: Set<string>,
  toggleFavorite: (id: string) => Promise<void>,
): FavoritesContextValue {
  return {
    favoriteIds,
    status: "ready",
    isFavorite: (id: string) => favoriteIds.has(id),
    toggleFavorite,
    refresh: vi.fn(),
  };
}

function renderFavoriteButton({
  isAuthenticated = true,
  favoriteIds = new Set<string>(),
  toggleFavorite = vi.fn().mockResolvedValue(undefined),
}: {
  isAuthenticated?: boolean;
  favoriteIds?: Set<string>;
  toggleFavorite?: (id: string) => Promise<void>;
} = {}) {
  return render(
    <AuthContext.Provider value={authValue(isAuthenticated)}>
      <FavoritesContext.Provider
        value={favoritesValue(favoriteIds, toggleFavorite)}
      >
        <FavoriteButton housingId="housing-1" name="Cozy home" />
      </FavoritesContext.Provider>
    </AuthContext.Provider>,
  );
}

describe("FavoriteButton", () => {
  beforeEach(() => {
    vi.mocked(fetchCollections).mockResolvedValue([]);
    vi.mocked(addToCollection).mockResolvedValue(undefined);
    vi.mocked(createCollection).mockResolvedValue({
      id: "col-1",
      name: "Campus",
      created_at: "2026-01-01T00:00:00Z",
      item_count: 0,
    } as Collection);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(fetchCollections).mockReset();
    vi.mocked(addToCollection).mockReset();
    vi.mocked(createCollection).mockReset();
  });

  it("renders an outlined heart for an unsaved home", () => {
    renderFavoriteButton();

    const button = screen.getByRole("button", {
      name: "Save Cozy home to favorites",
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("renders a filled heart for a saved home", () => {
    renderFavoriteButton({ favoriteIds: new Set(["housing-1"]) });

    const button = screen.getByRole("button", {
      name: "Remove Cozy home from favorites",
    });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button.className).toContain("favorite-button--saved");
  });

  it("opens the save dialog instead of toggling when signed in", async () => {
    const user = userEvent.setup();
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);

    renderFavoriteButton({ toggleFavorite });

    await user.click(
      screen.getByRole("button", { name: "Save Cozy home to favorites" }),
    );

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(toggleFavorite).not.toHaveBeenCalled();
  });

  it("saves to favorites only when no collection is selected", async () => {
    const user = userEvent.setup();
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);

    renderFavoriteButton({ toggleFavorite });

    await user.click(
      screen.getByRole("button", { name: "Save Cozy home to favorites" }),
    );
    await user.click(await screen.findByRole("button", { name: "Save" }));

    expect(toggleFavorite).toHaveBeenCalledWith("housing-1");
    expect(addToCollection).not.toHaveBeenCalled();
  });

  it("creates a new collection and files the home into it", async () => {
    const user = userEvent.setup();
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);

    renderFavoriteButton({ toggleFavorite });

    await user.click(
      screen.getByRole("button", { name: "Save Cozy home to favorites" }),
    );
    await user.type(
      await screen.findByLabelText("New collection name"),
      "Campus",
    );
    await user.click(screen.getByRole("button", { name: "Create & save" }));

    expect(createCollection).toHaveBeenCalledWith(session, "Campus");
    expect(addToCollection).toHaveBeenCalledWith(session, "col-1", "housing-1");
    expect(toggleFavorite).toHaveBeenCalledWith("housing-1");
  });

  it("removes an already-saved home without opening the dialog", async () => {
    const user = userEvent.setup();
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);

    renderFavoriteButton({
      favoriteIds: new Set(["housing-1"]),
      toggleFavorite,
    });

    await user.click(
      screen.getByRole("button", { name: "Remove Cozy home from favorites" }),
    );

    expect(toggleFavorite).toHaveBeenCalledWith("housing-1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("redirects to login when signed out", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);

    renderFavoriteButton({ isAuthenticated: false, toggleFavorite });

    await user.click(
      screen.getByRole("button", { name: "Save Cozy home to favorites" }),
    );

    expect(assign).toHaveBeenCalledWith("/login");
    expect(toggleFavorite).not.toHaveBeenCalled();
  });
});
