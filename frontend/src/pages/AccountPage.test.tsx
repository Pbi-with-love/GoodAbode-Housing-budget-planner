import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import {
  readStoredSession,
  updateAccountName,
} from "../services/authService";
import { fetchCollections, fetchFavorites } from "../services/favoritesService";
import AccountPage from "./AccountPage";

vi.mock("../services/authService", () => ({
  readStoredSession: vi.fn(() => null),
  storeSession: () => {},
  clearStoredSession: () => {},
  loginAccount: vi.fn(),
  registerAccount: vi.fn(),
  revokeSession: vi.fn(),
  updateAccountName: vi.fn(),
}));

vi.mock("../services/budgetService", () => ({
  fetchBudget: vi.fn().mockResolvedValue(null), saveBudget: vi.fn(), removeBudget: vi.fn(),
}));

vi.mock("../services/favoritesService", () => ({
  fetchFavoriteIds: vi.fn().mockResolvedValue([]),
  fetchFavorites: vi.fn().mockResolvedValue([]),
  fetchCollections: vi.fn().mockResolvedValue([]),
  addFavorite: vi.fn().mockResolvedValue(undefined),
  removeFavorite: vi.fn().mockResolvedValue(undefined),
  fetchCollectionItems: vi.fn().mockResolvedValue([]),
  createCollection: vi.fn().mockResolvedValue(undefined),
  renameCollection: vi.fn().mockResolvedValue(undefined),
  deleteCollection: vi.fn().mockResolvedValue(undefined),
  addToCollection: vi.fn().mockResolvedValue(undefined),
  removeFromCollection: vi.fn().mockResolvedValue(undefined),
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

function renderAccountPage(initialEntry = "/account") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<p data-testid="home">Home</p>} />
          <Route path="/account" element={<AccountPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.mocked(readStoredSession).mockReturnValue(session);
    vi.mocked(fetchFavorites).mockResolvedValue([]);
    vi.mocked(fetchCollections).mockResolvedValue([]);
  });

  it("shows the sign-in prompt when logged out", () => {
    vi.mocked(readStoredSession).mockReturnValue(null);

    renderAccountPage();

    expect(
      screen.getByRole("heading", { name: "You are not signed in" }),
    ).toBeInTheDocument();
  });

  it("shows the signed-in user's details", () => {
    renderAccountPage();

    expect(
      screen.getByRole("heading", { name: "My Account" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("test@example.com").length).toBeGreaterThan(0);
  });

  it("shows an empty favorites state", async () => {
    const user = userEvent.setup();

    renderAccountPage();

    await user.click(screen.getByRole("button", { name: "My Favorites" }));

    expect(
      await screen.findByText("No saved homes yet"),
    ).toBeInTheDocument();
  });

  it("shows favorites even when collections fail to load", async () => {
    const option: HousingOption = {
      id: "housing-1",
      location: {
        id: "location-1",
        address: "Example street 1",
        city: "Tampere",
        postal_code: "33720",
        country: "Finland",
        latitude: 61.45,
        longitude: 23.86,
      },
      name: "Hervanta apartment",
      rent: 620,
      utilities: 40,
      internet: 20,
      bedrooms: 1,
      bathrooms: 1,
      size_m2: 35,
      housing_type: "studio",
      description: null,
      images: [],
      amenities: [],
      total: 680,
      budget_status: "within",
    };
    vi.mocked(fetchFavorites).mockResolvedValue([option]);
    vi.mocked(fetchCollections).mockRejectedValue(new Error("collections down"));
    const user = userEvent.setup();

    renderAccountPage();

    await user.click(screen.getByRole("button", { name: "My Favorites" }));

    expect(await screen.findByText("Hervanta apartment")).toBeInTheDocument();
  });

  it("shows an empty collections state", async () => {
    const user = userEvent.setup();

    renderAccountPage();

    await user.click(screen.getByRole("button", { name: "Collections" }));

    expect(await screen.findByText("No collections yet")).toBeInTheDocument();
  });

  it("lists collections with their item counts", async () => {
    vi.mocked(fetchCollections).mockResolvedValue([
      {
        id: "col-1",
        name: "Near TAMK",
        created_at: "2026-01-01T00:00:00Z",
        item_count: 2,
      },
    ]);
    const user = userEvent.setup();

    renderAccountPage();

    await user.click(screen.getByRole("button", { name: "Collections" }));

    expect(await screen.findByText("Near TAMK")).toBeInTheDocument();
    expect(screen.getByText("2 homes")).toBeInTheDocument();
  });

  it("updates the display name from settings", async () => {
    vi.mocked(updateAccountName).mockResolvedValue({
      ...session.user,
      name: "Jane Doe",
    });
    const user = userEvent.setup();

    renderAccountPage();

    await user.click(screen.getByRole("button", { name: "Account settings" }));

    const nameInput = screen.getByLabelText("Display name");
    await user.clear(nameInput);
    await user.type(nameInput, "Jane Doe");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Profile updated.")).toBeInTheDocument();
  });

  it("logs out and returns home", async () => {
    const user = userEvent.setup();

    renderAccountPage();

    const main = screen.getByRole("main");
    await user.click(within(main).getByRole("button", { name: "Log out" }));

    expect(await screen.findByTestId("home")).toBeInTheDocument();
  });
});


it("opens the separate budget tab directly from the housing budget link", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  renderAccountPage("/account?section=budget#housing-budget");
  expect(screen.getByRole("heading", { name: "Budget settings" })).toBeInTheDocument();
  expect(await screen.findByLabelText("Monthly amount (€)")).toBeInTheDocument();
});


it("keeps budget editing separate from account settings", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  renderAccountPage("/account?section=settings");
  expect(screen.getByLabelText("Display name")).toBeInTheDocument();
  expect(screen.getByLabelText("Current password")).toBeInTheDocument();
  expect(screen.queryByLabelText("Monthly amount (€)")).not.toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Budget settings" }));
  expect(await screen.findByLabelText("Monthly amount (€)")).toBeInTheDocument();
  expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
});
it("preserves old budget settings links", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  renderAccountPage("/account?section=settings#housing-budget");
  expect(await screen.findByLabelText("Monthly amount (€)")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Budget settings" })).toBeInTheDocument();
});
