import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, UserRole } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import {
  createHousingOption,
  deleteHousingOption,
  fetchAdminListings,
  fetchMyListingStats,
  fetchMyListings,
  transitionListing,
  updateHousingOption,
} from "../services/housingService";
import HousingPage from "./HousingPage";

vi.mock("../components/LocationPicker", () => ({
  default: ({
    onChange,
  }: {
    onChange: (point: { latitude: number; longitude: number }) => void;
  }) => (
    <button
      type="button"
      onClick={() => onChange({ latitude: 61.45, longitude: 23.86 })}
    >
      Select location on map
    </button>
  ),
}));

vi.mock("../components/MessageUnreadBadge", () => ({
  default: () => null,
}));

vi.mock("../services/housingService", () => ({
  fetchMyListings: vi.fn(),
  fetchMyListingStats: vi.fn(),
  fetchAdminListings: vi.fn(),
  transitionListing: vi.fn(),
  createHousingOption: vi.fn(),
  updateHousingOption: vi.fn(),
  deleteHousingOption: vi.fn(),
}));

const mockSession: AuthSession = {
  user: {
    id: "user-1",
    name: "Test Landlord",
    email: "landlord@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "landlord",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2026-12-31T00:00:00Z",
};

const mockAuthValue: AuthContextValue = {
  session: mockSession,
  user: mockSession.user,
  isAuthenticated: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  updateProfile: async () => {},
};

const owner = {
  id: "user-1",
  name: "Test Landlord",
  avatar_url: null,
  listing_count: 2,
};

const basePhoto = {
  id: "image-1",
  urls: {
    thumb: "https://example.com/1-thumb.webp",
    medium: "https://example.com/1-medium.webp",
    large: "https://example.com/1-large.webp",
  },
  width: 1920,
  height: 1080,
  display_order: 0,
};

const hervanta: HousingOption = {
  id: "housing-1",
  location: {
    id: "location-1",
    address: "Insinoorkatu 1",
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
  description: "Cozy studio",
  images: [basePhoto],
  amenities: [{ id: "amenity-1", name: "Balcony" }],
  total: 680,
  budget_status: "within",
  deposit: 620,
  available_from: "2027-01-01",
  updated_at: "2026-12-03T10:00:00Z",
};

const draftListing: HousingOption = { ...hervanta, status: "draft", owner };

const draftNoPhotosListing: HousingOption = {
  ...hervanta,
  id: "housing-no-photo",
  name: "Keskusta draft studio",
  location: {
    ...hervanta.location,
    id: "location-2",
    address: "Hameenkatu 12",
  },
  status: "draft",
  owner,
  images: [],
  deposit: null,
  available_from: null,
};

const publishedListing: HousingOption = {
  ...hervanta,
  id: "housing-2",
  name: "Published flat",
  location: {
    ...hervanta.location,
    id: "location-3",
    address: "Kalevantie 4",
  },
  status: "published",
  published_at: "2026-12-03T10:00:00Z",
  owner,
};

const rentedListing: HousingOption = {
  ...hervanta,
  id: "housing-3",
  name: "Rented flat",
  status: "rented",
  owner,
};

const archivedListing: HousingOption = {
  ...hervanta,
  id: "housing-4",
  name: "Archived flat",
  status: "archived",
  owner,
};

function authValue(
  role?: UserRole,
  session: AuthSession | null = mockSession,
): AuthContextValue {
  if (!session) {
    return {
      ...mockAuthValue,
      session: null,
      user: null,
      isAuthenticated: false,
    };
  }

  const nextUser = { ...session.user, ...(role ? { role } : {}) };
  return {
    ...mockAuthValue,
    session: { ...session, user: nextUser },
    user: nextUser,
  };
}

function LocationEcho({ label }: { label: string }) {
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? "";
  return (
    <div data-testid="redirect-target">
      {label}:{loc.pathname}:{from}
    </div>
  );
}

function renderHousingPage(
  value: AuthContextValue = authValue("landlord"),
  admin = false,
  initialPath = admin ? "/admin" : "/housing",
) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/housing" element={<HousingPage admin={admin} />} />
          <Route path="/admin" element={<HousingPage admin />} />
          <Route path="/explore" element={<LocationEcho label="explore" />} />
          <Route path="/login" element={<LocationEcho label="login" />} />
          <Route path="/messages" element={<LocationEcho label="messages" />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function rowFor(name: string): HTMLElement {
  const row = screen.getByRole("heading", { name }).closest("li");
  if (!row) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

describe("HousingPage", () => {
  beforeEach(() => {
    vi.mocked(fetchMyListings).mockReset();
    vi.mocked(fetchMyListingStats).mockReset();
    vi.mocked(fetchAdminListings).mockReset();
    vi.mocked(transitionListing).mockReset();
    vi.mocked(createHousingOption).mockReset();
    vi.mocked(updateHousingOption).mockReset();
    vi.mocked(deleteHousingOption).mockReset();

    vi.mocked(fetchMyListingStats).mockResolvedValue(null);
  });

  it("redirects signed-out visitors on /housing to /login with return path", () => {
    renderHousingPage(authValue(undefined, null));

    expect(screen.getByTestId("redirect-target")).toHaveTextContent(
      "login:/login:/housing",
    );
    expect(fetchMyListings).not.toHaveBeenCalled();
    expect(fetchMyListingStats).not.toHaveBeenCalled();
  });

  it("redirects tenants on /housing to /explore", () => {
    renderHousingPage(authValue("tenant"));

    expect(screen.getByTestId("redirect-target")).toHaveTextContent(
      "explore:/explore:",
    );
    expect(fetchMyListings).not.toHaveBeenCalled();
    expect(fetchMyListingStats).not.toHaveBeenCalled();
  });

  it("loads a landlord's own listings and shows tabs with counts", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      draftListing,
      publishedListing,
      rentedListing,
      archivedListing,
    ]);
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    expect(
      await screen.findByRole("heading", { name: "My listings" }),
    ).toBeInTheDocument();
    expect(fetchMyListings).toHaveBeenCalledTimes(1);

    const tablist = screen.getByRole("tablist", {
      name: "Filter listings by status",
    });
    expect(within(tablist).getByRole("tab", { name: /All\s+4/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(tablist).getByRole("tab", { name: /Draft\s+1/i })).toBeInTheDocument();
    expect(
      within(tablist).getByRole("tab", { name: /Published\s+1/i }),
    ).toBeInTheDocument();
    expect(within(tablist).getByRole("tab", { name: /Rented\s+1/i })).toBeInTheDocument();
    expect(
      within(tablist).getByRole("tab", { name: /Archived\s+1/i }),
    ).toBeInTheDocument();

    await user.click(within(tablist).getByRole("tab", { name: /Published\s+1/i }));
    expect(screen.getByRole("heading", { name: "Published flat" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
  });

  it("filters listings by search query and shows a no-match empty state", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing, publishedListing]);
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Published flat" });

    const searchInput = screen.getByLabelText("Search listings");
    await user.type(searchInput, "Kalevantie");

    expect(screen.getByRole("heading", { name: "Published flat" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 2 listings");

    await user.clear(searchInput);
    await user.type(searchInput, "Nonexistent Street");

    expect(
      screen.getByRole("heading", { name: /No listings match/i }),
    ).toBeInTheDocument();
    await user.click(
      within(screen.getByRole("tabpanel")).getByRole("button", {
        name: "Clear search",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state when a landlord has no listings and lets them create one", async () => {
    vi.mocked(fetchMyListings)
      .mockResolvedValueOnce([])
      .mockResolvedValue([draftListing]);
    vi.mocked(createHousingOption).mockResolvedValue(draftListing);
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    expect(
      await screen.findByRole("heading", { name: "No listings yet" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Create your first listing" }),
    );
    expect(screen.queryByLabelText(/Image URLs/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "Hervanta apartment");
    await user.type(screen.getByLabelText("Address"), "Insinoorkatu 1");
    await user.type(screen.getByLabelText("City"), "Tampere");
    await user.type(screen.getByLabelText("Postal code"), "33720");
    await user.type(screen.getByLabelText("Country"), "Finland");
    await user.type(screen.getByLabelText("Rent"), "620");
    await user.type(screen.getByLabelText("Size (m²)"), "35");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Housing type" }),
      "shared_apartment",
    );
    await user.click(
      screen.getByRole("button", { name: "Add housing option" }),
    );
    expect(createHousingOption).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Select a location on the map.",
    );

    await user.click(
      screen.getByRole("button", { name: "Select location on map" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Add housing option" }),
    );

    expect(createHousingOption).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      expect.objectContaining({
        name: "Hervanta apartment",
        rent: 620,
        size_m2: 35,
        housing_type: "shared_apartment",
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
  });

  it("shows status-specific empty states when a tab has no listings", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Hervanta apartment" });

    await user.click(screen.getByRole("tab", { name: /Published\s+0/i }));
    expect(
      screen.getByRole("heading", { name: "No published listings" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "View drafts" }));
    expect(
      screen.getByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
  });

  it("disables Publish when a draft has no photos and explains why, while allowing Publish with photos even when optional checks are missing", async () => {
    const partialWithPhoto: HousingOption = {
      ...draftListing,
      id: "housing-partial",
      name: "Partial with photo",
      deposit: null,
      available_from: null,
      amenities: [],
    };
    vi.mocked(fetchMyListings).mockResolvedValue([
      draftNoPhotosListing,
      partialWithPhoto,
    ]);

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Keskusta draft studio" });

    const noPhotoRow = rowFor("Keskusta draft studio");
    expect(within(noPhotoRow).getByText("Ready 5/8")).toBeInTheDocument();
    expect(
      within(noPhotoRow).getByText("Missing: photos, available from, deposit"),
    ).toBeInTheDocument();
    expect(within(noPhotoRow).getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(
      within(noPhotoRow).getByText("Add at least 1 photo to publish."),
    ).toBeInTheDocument();

    const partialRow = rowFor("Partial with photo");
    expect(within(partialRow).getByText("Ready 5/8")).toBeInTheDocument();
    expect(within(partialRow).getByRole("button", { name: "Publish" })).toBeEnabled();
  });

  it("displays interest stats when /api/me/listings/stats succeeds and hides them when it fails", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([publishedListing]);
    vi.mocked(fetchMyListingStats).mockResolvedValue([
      {
        listing_id: "housing-2",
        saves: 4,
        enquiries: 2,
        unread_enquiries: 1,
      },
    ]);

    const { unmount } = renderHousingPage(authValue("landlord"));

    const row = await screen
      .findByRole("heading", { name: "Published flat" })
      .then((h) => h.closest("li")!);
    expect(within(row).getByText("4 saves")).toBeInTheDocument();
    expect(within(row).getByText("2 enquiries")).toBeInTheDocument();
    const unreadLink = within(row).getByRole("link", { name: "1 unread" });
    expect(unreadLink).toHaveAttribute("href", "/messages");

    unmount();

    vi.mocked(fetchMyListingStats).mockResolvedValue(null);
    renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Published flat" });
    expect(screen.queryByText(/saves/)).not.toBeInTheDocument();
    expect(screen.queryByText(/enquiries/)).not.toBeInTheDocument();
  });

  it("renders listings immediately without waiting for a slow stats request", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([publishedListing]);
    vi.mocked(fetchMyListingStats).mockReturnValue(new Promise(() => {}));

    renderHousingPage(authValue("landlord"));

    expect(
      await screen.findByRole("heading", { name: "Published flat" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Loading your listings/)).not.toBeInTheDocument();
  });

  it("tracks concurrent row transitions independently without clobbering busy state", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing, publishedListing]);
    vi.mocked(transitionListing).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Published flat" });

    const draftRow = rowFor("Hervanta apartment");
    const publishedRow = rowFor("Published flat");

    await user.click(within(draftRow).getByRole("button", { name: "Publish" }));
    await user.click(
      within(publishedRow).getByRole("button", { name: "Mark rented" }),
    );

    expect(draftRow).toHaveAttribute("aria-busy", "true");
    expect(publishedRow).toHaveAttribute("aria-busy", "true");
  });

  it("edits an existing housing option", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(updateHousingOption).mockResolvedValue({
      ...draftListing,
      name: "Hervanta penthouse",
    });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Hervanta apartment" });
    await user.click(screen.getByRole("button", { name: "Edit" }));

    const nameInput = screen.getByLabelText("Name");
    expect(nameInput).toHaveValue("Hervanta apartment");
    await user.clear(nameInput);
    await user.type(nameInput, "Hervanta penthouse");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateHousingOption).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      expect.objectContaining({
        id: "housing-1",
        name: "Hervanta penthouse",
        housing_type: "studio",
        amenities: ["Balcony"],
      }),
    );
  });

  it("deletes a housing option via the overflow menu", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(deleteHousingOption).mockResolvedValue();
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    await user.click(
      screen.getByRole("button", {
        name: "More actions for Hervanta apartment",
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    expect(deleteHousingOption).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      "housing-1",
    );
    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
  });

  it("offers only status-allowed transitions and updates status on Publish, Mark rented, and Archive", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      draftListing,
      publishedListing,
      rentedListing,
      archivedListing,
    ]);
    vi.mocked(transitionListing)
      .mockResolvedValueOnce({ ...draftListing, status: "published" })
      .mockResolvedValueOnce({ ...publishedListing, status: "rented" })
      .mockResolvedValueOnce({ ...rentedListing, status: "archived" });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Archived flat" });

    // Draft -> Publish
    const draftRow = rowFor("Hervanta apartment");
    expect(
      within(draftRow).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    await user.click(within(draftRow).getByRole("button", { name: "Publish" }));
    expect(transitionListing).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      "housing-1",
      "publish",
    );

    // Published -> Mark rented
    const publishedRow = rowFor("Published flat");
    expect(
      within(publishedRow).queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();
    await user.click(
      within(publishedRow).getByRole("button", { name: "Mark rented" }),
    );
    expect(transitionListing).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      "housing-2",
      "mark-rented",
    );

    // Rented -> Archive via overflow menu
    const rentedRow = rowFor("Rented flat");
    await user.click(
      within(rentedRow).getByRole("button", {
        name: "More actions for Rented flat",
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Archive" }));
    expect(transitionListing).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: "test-token" }),
      "housing-3",
      "archive",
    );

    // Archived has no Archive, Publish, or Mark rented actions
    const archivedRow = rowFor("Archived flat");
    expect(
      within(archivedRow).queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();
    expect(
      within(archivedRow).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    await user.click(
      within(archivedRow).getByRole("button", {
        name: "More actions for Archived flat",
      }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Archive" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("disables row actions during an in-flight transition and shows inline errors on failure", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(transitionListing).mockRejectedValueOnce(
      new Error("Add at least one image before publishing."),
    );
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Hervanta apartment" });

    await user.click(screen.getByRole("button", { name: "Publish" }));
    const row = rowFor("Hervanta apartment");
    expect(await within(row).findByRole("alert")).toHaveTextContent(
      "Add at least one image before publishing.",
    );

    vi.mocked(transitionListing).mockReturnValue(new Promise(() => {}));
    await user.click(within(row).getByRole("button", { name: "Publish" }));
    expect(within(row).getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(row).toHaveAttribute("aria-busy", "true");
  });

  it("shows the load error and a Try again button on failure", async () => {
    vi.mocked(fetchMyListings).mockRejectedValue(new Error("Server exploded"));

    renderHousingPage(authValue("landlord"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Server exploded");
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("hides management actions on someone else's listing for a landlord, but allows admins", async () => {
    const otherListing: HousingOption = {
      ...publishedListing,
      owner: {
        id: "other-user",
        name: "Other Landlord",
        avatar_url: null,
        listing_count: 1,
      },
    };
    vi.mocked(fetchMyListings).mockResolvedValue([otherListing]);

    const { unmount } = renderHousingPage(authValue("landlord"));
    await screen.findByRole("heading", { name: "Published flat" });
    const row = rowFor("Published flat");
    expect(
      within(row).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    expect(
      within(row).queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();

    unmount();

    renderHousingPage(authValue("admin"));
    await screen.findByRole("heading", { name: "Published flat" });
    expect(
      within(rowFor("Published flat")).getByRole("button", {
        name: "Mark rented",
      }),
    ).toBeInTheDocument();
  });
});

describe("Admin dashboard", () => {
  beforeEach(() => {
    vi.mocked(fetchAdminListings).mockReset();
    vi.mocked(fetchMyListingStats).mockReset();
  });

  it("loads all listings, shows owner name without stats, and filters by status", async () => {
    vi.mocked(fetchAdminListings).mockResolvedValue([
      draftListing,
      publishedListing,
    ]);
    const user = userEvent.setup();

    renderHousingPage(authValue("admin"), true, "/admin");
    await screen.findByRole("heading", { name: "Published flat" });

    expect(fetchAdminListings).toHaveBeenCalled();
    expect(fetchMyListingStats).not.toHaveBeenCalled();
    expect(
      within(rowFor("Published flat")).getByText("Owner: Test Landlord"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/saves/)).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Listing status"), "draft");
    expect(
      screen.queryByRole("heading", { name: "Published flat" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
  });

  it("blocks tenant access on /admin", () => {
    renderHousingPage(authValue("tenant"), true, "/admin");
    expect(
      screen.getByRole("heading", { name: "Admin access required" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create apartment" }),
    ).not.toBeInTheDocument();
  });
});
