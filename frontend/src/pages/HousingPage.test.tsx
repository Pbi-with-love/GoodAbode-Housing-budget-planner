import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession, UserRole } from "../lib/auth";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { HousingOption } from "../lib/housing";
import {
  createHousingOption,
  deleteHousingOption,
  fetchMyListings,
  fetchAdminListings,
  listHousingOptions,
  transitionListing,
  updateHousingOption,
} from "../services/housingService";
import HousingPage from "./HousingPage";

vi.mock("../components/LocationPicker", () => ({
  default: ({ onChange }: { onChange: (point: { latitude: number; longitude: number }) => void }) =>
    <button type="button" onClick={() => onChange({ latitude: 61.45, longitude: 23.86 })}>Select location on map</button>,
}));

vi.mock("../services/housingService", () => ({
  listHousingOptions: vi.fn(),
  fetchMyListings: vi.fn(),
  fetchAdminListings: vi.fn(),
  transitionListing: vi.fn(),
  createHousingOption: vi.fn(),
  updateHousingOption: vi.fn(),
  deleteHousingOption: vi.fn(),
}));

const mockSession: AuthSession = {
  user: { id: "user-1", name: "Test", email: "test@example.com", created_at: "2026-01-01T00:00:00Z" },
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
  images: [
    {
      id: "image-1",
      urls: {
        thumb: "https://example.com/1-thumb.webp",
        medium: "https://example.com/1-medium.webp",
        large: "https://example.com/1-large.webp",
      },
      width: 1920,
      height: 1080,
      display_order: 0,
    },
  ],
  amenities: [{ id: "amenity-1", name: "Balcony" }],
  total: 680,
  budget_status: "within",
};

const owner = { id: "user-1", name: "Test", avatar_url: null, listing_count: 1 };

const draftListing: HousingOption = { ...hervanta, status: "draft", owner };
const publishedListing: HousingOption = {
  ...hervanta,
  id: "housing-2",
  name: "Published flat",
  status: "published",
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
    return { ...mockAuthValue, session: null, user: null, isAuthenticated: false };
  }

  return {
    ...mockAuthValue,
    session,
    user: { ...session.user, ...(role ? { role } : {}) },
  };
}

function forbidden(): Error & { status: number } {
  return Object.assign(new Error("Not a landlord or admin."), { status: 403 });
}

function renderHousingPage(value: AuthContextValue = mockAuthValue, admin = false) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={["/housing"]}>
        <HousingPage admin={admin} />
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
    vi.mocked(listHousingOptions).mockReset();
    vi.mocked(fetchMyListings).mockReset();
    vi.mocked(transitionListing).mockReset();
    vi.mocked(createHousingOption).mockReset();
    vi.mocked(updateHousingOption).mockReset();
    vi.mocked(deleteHousingOption).mockReset();
  });

  it("loads and displays housing options", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([hervanta]);

    renderHousingPage();

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(screen.getByText("€680.00 / month")).toBeInTheDocument();
  });

  it("creates a housing option from the form", async () => {
    vi.mocked(fetchMyListings)
      .mockResolvedValueOnce([])
      .mockResolvedValue([hervanta]);
    vi.mocked(createHousingOption).mockResolvedValue(hervanta);
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText(
      "No housing options yet. Add the first one above.",
    );
    expect(screen.queryByLabelText(/Image URLs/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "Hervanta apartment");
    await user.type(screen.getByLabelText("Address"), "Insinoorkatu 1");
    await user.type(screen.getByLabelText("City"), "Tampere");
    await user.type(screen.getByLabelText("Postal code"), "33720");
    await user.type(screen.getByLabelText("Country"), "Finland");
    expect(screen.queryByLabelText("Latitude")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Longitude")).not.toBeInTheDocument();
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
    expect(screen.getByRole("alert")).toHaveTextContent("Select a location on the map.");
    await user.click(screen.getByRole("button", { name: "Select location on map" }));
    await user.click(screen.getByRole("button", { name: "Add housing option" }));

    expect(createHousingOption).toHaveBeenCalledWith(
      mockSession,
      expect.objectContaining({
        name: "Hervanta apartment",
        rent: 620,
        utilities: 0,
        internet: 0,
        bedrooms: 0,
        bathrooms: 0,
        size_m2: 35,
        housing_type: "shared_apartment",
        amenities: [],
        location: expect.objectContaining({
          address: "Insinoorkatu 1",
          city: "Tampere",
          postal_code: "33720",
          country: "Finland",
          latitude: 61.45,
          longitude: 23.86,
        }),
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
  });

  it("edits an existing housing option", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([{ ...hervanta, owner }]);
    vi.mocked(updateHousingOption).mockResolvedValue({
      ...hervanta,
      name: "Hervanta penthouse",
    });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    await user.click(screen.getByRole("button", { name: "Edit" }));

    const nameInput = screen.getByLabelText("Name");
    expect(nameInput).toHaveValue("Hervanta apartment");
    expect(screen.queryByLabelText(/Image URLs/)).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Housing type" })).toHaveValue(
      "studio",
    );

    await user.clear(nameInput);
    await user.type(nameInput, "Hervanta penthouse");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateHousingOption).toHaveBeenCalledWith(
      mockSession,
      expect.objectContaining({
        id: "housing-1",
        name: "Hervanta penthouse",
        housing_type: "studio",
        amenities: ["Balcony"],
      }),
    );
    expect(vi.mocked(updateHousingOption).mock.calls[0][1]).not.toHaveProperty(
      "images",
    );
  });

  it("deletes a housing option", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([{ ...hervanta, owner }]);
    vi.mocked(deleteHousingOption).mockResolvedValue();
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(deleteHousingOption).toHaveBeenCalledWith(mockSession, "housing-1");
    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
  });

  it("loads a landlord's own listings so drafts are visible", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(listHousingOptions).mockResolvedValue([]);

    renderHousingPage(authValue("landlord"));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(fetchMyListings).toHaveBeenCalledWith(mockSession);
    expect(listHousingOptions).not.toHaveBeenCalled();
  });

  it("loads an admin's listings through the same endpoint", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);

    renderHousingPage(authValue("admin"));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(fetchMyListings).toHaveBeenCalledWith(mockSession);
  });

  it("keeps a tenant on the public search", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([hervanta]);

    renderHousingPage(authValue("tenant"));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(listHousingOptions).toHaveBeenCalled();
    expect(fetchMyListings).not.toHaveBeenCalled();
  });

  it("keeps a guest on the public search", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([hervanta]);

    renderHousingPage(authValue(undefined, null));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(fetchMyListings).not.toHaveBeenCalled();
  });

  it("falls back to the public search when the own-listings call is forbidden", async () => {
    vi.mocked(fetchMyListings).mockRejectedValue(forbidden());
    vi.mocked(listHousingOptions).mockResolvedValue([hervanta]);

    renderHousingPage(authValue("landlord"));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(listHousingOptions).toHaveBeenCalled();
  });

  it("shows the load error and a retry for any other failure", async () => {
    vi.mocked(fetchMyListings).mockRejectedValue(new Error("Server exploded"));

    renderHousingPage(authValue("landlord"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Server exploded");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows a status badge for every lifecycle status", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      draftListing,
      publishedListing,
      rentedListing,
      archivedListing,
    ]);

    renderHousingPage(authValue("landlord"));

    expect(await screen.findByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Rented")).toBeInTheDocument();
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("shows no status badge for a listing without one", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([hervanta]);

    renderHousingPage(authValue("tenant"));

    await screen.findByRole("heading", { name: "Hervanta apartment" });
    expect(screen.queryByText("Draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Published")).not.toBeInTheDocument();
  });

  it("offers only the transitions each status allows", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      draftListing,
      publishedListing,
      rentedListing,
      archivedListing,
    ]);

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Archived");

    const draftRow = rowFor("Hervanta apartment");
    expect(within(draftRow).getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(within(draftRow).getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expect(
      within(draftRow).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();

    const publishedRow = rowFor("Published flat");
    expect(
      within(publishedRow).getByRole("button", { name: "Mark rented" }),
    ).toBeInTheDocument();
    expect(within(publishedRow).getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expect(
      within(publishedRow).queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();

    const rentedRow = rowFor("Rented flat");
    expect(within(rentedRow).getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(within(rentedRow).getByRole("button", { name: "Archive" })).toBeInTheDocument();

    const archivedRow = rowFor("Archived flat");
    expect(
      within(archivedRow).queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();
    expect(
      within(archivedRow).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    expect(
      within(archivedRow).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
  });

  it("hides the transitions on someone else's listing", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      {
        ...publishedListing,
        owner: { id: "other-user", name: "Other", avatar_url: null, listing_count: 1 },
      },
    ]);

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Published");

    const row = rowFor("Published flat");
    expect(
      within(row).queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
  });

  it("lets an admin transition someone else's listing", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([
      {
        ...publishedListing,
        owner: { id: "other-user", name: "Other", avatar_url: null, listing_count: 1 },
      },
    ]);

    renderHousingPage(authValue("admin"));

    await screen.findByText("Published");

    expect(
      within(rowFor("Published flat")).getByRole("button", { name: "Mark rented" }),
    ).toBeInTheDocument();
  });

  it("publishes a draft and shows the new status", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(transitionListing).mockResolvedValue({
      ...draftListing,
      status: "published",
    });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Draft");
    await user.click(screen.getByRole("button", { name: "Publish" }));

    expect(transitionListing).toHaveBeenCalledWith(mockSession, "housing-1", "publish");
    expect(await screen.findByText("Published")).toBeInTheDocument();
    expect(listHousingOptions).not.toHaveBeenCalled();
  });

  it("marks a published listing as rented", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([publishedListing]);
    vi.mocked(transitionListing).mockResolvedValue({
      ...publishedListing,
      status: "rented",
    });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Published");
    await user.click(screen.getByRole("button", { name: "Mark rented" }));

    expect(transitionListing).toHaveBeenCalledWith(mockSession, "housing-2", "mark-rented");
    expect(await screen.findByText("Rented")).toBeInTheDocument();
  });

  it("archives a listing", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([publishedListing]);
    vi.mocked(transitionListing).mockResolvedValue({
      ...publishedListing,
      status: "archived",
    });
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Published");
    await user.click(screen.getByRole("button", { name: "Archive" }));

    expect(transitionListing).toHaveBeenCalledWith(mockSession, "housing-2", "archive");
    expect(await screen.findByText("Archived")).toBeInTheDocument();
  });

  it("disables the row while a transition is in flight", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(transitionListing).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Draft");
    await user.click(screen.getByRole("button", { name: "Publish" }));

    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Archive" })).toBeDisabled();
    expect(rowFor("Hervanta apartment")).toHaveAttribute("aria-busy", "true");
  });

  it("shows a failed transition inline and keeps the status", async () => {
    vi.mocked(fetchMyListings).mockResolvedValue([draftListing]);
    vi.mocked(transitionListing).mockRejectedValue(
      new Error("Add at least one image before publishing."),
    );
    const user = userEvent.setup();

    renderHousingPage(authValue("landlord"));

    await screen.findByText("Draft");
    await user.click(screen.getByRole("button", { name: "Publish" }));

    const row = rowFor("Hervanta apartment");
    expect(await within(row).findByRole("alert")).toHaveTextContent(
      "Add at least one image before publishing.",
    );
    expect(within(row).getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
  });
});


describe("Admin dashboard", () => {
  it("loads all listings and filters by status", async () => {
    vi.mocked(fetchAdminListings).mockResolvedValue([draftListing, publishedListing]);
    const user = userEvent.setup();
    renderHousingPage(authValue("admin"), true);
    await screen.findByRole("heading", { name: "Published flat" });
    expect(fetchAdminListings).toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText("Listing status"), "draft");
    expect(screen.queryByRole("heading", { name: "Published flat" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hervanta apartment" })).toBeInTheDocument();
  });
  it("blocks tenant access", () => {
    renderHousingPage(authValue("tenant"), true);
    expect(screen.getByRole("heading", { name: "Admin access required" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add housing option" })).not.toBeInTheDocument();
  });
});


it("hides every management action and add form from tenants on demo homes", async () => {
  vi.mocked(listHousingOptions).mockResolvedValue([{ ...publishedListing, owner: null }]);
  renderHousingPage(authValue("tenant")); await screen.findByText("Published flat");
  for (const name of ["Mark rented", "Archive", "Edit", "Delete", "Add housing option"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
});
it("does not treat an unassigned sample as a landlord's own listing", async () => {
  vi.mocked(fetchMyListings).mockRejectedValue(Object.assign(new Error("Forbidden"), { status: 403 }));
  vi.mocked(listHousingOptions).mockResolvedValue([{ ...publishedListing, owner: null }]);
  renderHousingPage(authValue("landlord")); await screen.findByText("Published flat");
  const row = rowFor("Published flat");
  for (const name of ["Mark rented", "Archive", "Edit", "Delete"]) expect(within(row).queryByRole("button", { name })).not.toBeInTheDocument();
});
