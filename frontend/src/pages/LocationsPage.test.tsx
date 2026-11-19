import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { Location } from "../lib/location";
import {
  createLocation,
  deleteLocation,
  listLocations,
  updateLocation,
} from "../services/locationService";
import LocationsPage from "./LocationsPage";

vi.mock("../components/LocationPicker", () => ({
  default: ({ onChange }: { onChange: (point: { latitude: number; longitude: number }) => void }) =>
    <button type="button" onClick={() => onChange({ latitude: 61.45, longitude: 23.86 })}>Select location on map</button>,
}));

vi.mock("../services/locationService", () => ({
  listLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

const mockSession: AuthSession = {
  user: { id: "user-1", name: "Test", email: "test@example.com", role: "admin", created_at: "2026-01-01T00:00:00Z" },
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

const hervanta: Location = {
  id: "location-1",
  address: "Insinoorkatu 1",
  city: "Tampere",
  postal_code: "33720",
  country: "Finland",
  latitude: 61.45,
  longitude: 23.86,
};

function renderLocationsPage(value: AuthContextValue = mockAuthValue) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={["/locations"]}>
        <LocationsPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("LocationsPage", () => {
  beforeEach(() => {
    vi.mocked(listLocations).mockReset();
    vi.mocked(createLocation).mockReset();
    vi.mocked(updateLocation).mockReset();
    vi.mocked(deleteLocation).mockReset();
  });

  it("loads and displays saved locations", async () => {
    vi.mocked(listLocations).mockResolvedValue([hervanta]);

    renderLocationsPage();

    expect(
      await screen.findByRole("heading", { name: "Insinoorkatu 1" }),
    ).toBeInTheDocument();
    expect(screen.getByText("33720, Tampere, Finland")).toBeInTheDocument();
  });

  it("creates a location from the form", async () => {
    vi.mocked(listLocations)
      .mockResolvedValueOnce([])
      .mockResolvedValue([hervanta]);
    vi.mocked(createLocation).mockResolvedValue(hervanta);
    const user = userEvent.setup();

    renderLocationsPage();

    await screen.findByText("No locations yet. Add the first one above.");

    await user.type(screen.getByLabelText("Address"), "Insinoorkatu 1");
    await user.type(screen.getByLabelText("City"), "Tampere");
    await user.type(screen.getByLabelText("Postal code"), "33720");
    await user.type(screen.getByLabelText("Country"), "Finland");
    expect(screen.queryByLabelText("Latitude")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Longitude")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add location" }));
    expect(createLocation).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Select a location on the map.");
    await user.click(screen.getByRole("button", { name: "Select location on map" }));
    await user.click(screen.getByRole("button", { name: "Add location" }));

    expect(createLocation).toHaveBeenCalledWith(mockSession, {
      address: "Insinoorkatu 1",
      city: "Tampere",
      postal_code: "33720",
      country: "Finland",
      latitude: 61.45,
      longitude: 23.86,
    });

    expect(
      await screen.findByRole("heading", { name: "Insinoorkatu 1" }),
    ).toBeInTheDocument();
  });

  it("edits an existing location", async () => {
    vi.mocked(listLocations).mockResolvedValue([hervanta]);
    vi.mocked(updateLocation).mockResolvedValue({
      ...hervanta,
      address: "Insinoorkatu 9",
    });
    const user = userEvent.setup();

    renderLocationsPage();

    await screen.findByRole("heading", { name: "Insinoorkatu 1" });

    await user.click(screen.getByRole("button", { name: "Edit" }));

    const addressInput = screen.getByLabelText("Address");
    expect(addressInput).toHaveValue("Insinoorkatu 1");

    await user.clear(addressInput);
    await user.type(addressInput, "Insinoorkatu 9");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateLocation).toHaveBeenCalledWith(mockSession, "location-1", {
      address: "Insinoorkatu 9",
      city: "Tampere",
      postal_code: "33720",
      country: "Finland",
      latitude: 61.45,
      longitude: 23.86,
    });
  });

  it("deletes a location", async () => {
    vi.mocked(listLocations).mockResolvedValue([hervanta]);
    vi.mocked(deleteLocation).mockResolvedValue();
    const user = userEvent.setup();

    renderLocationsPage();

    await screen.findByRole("heading", { name: "Insinoorkatu 1" });

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(deleteLocation).toHaveBeenCalledWith(mockSession, "location-1");
    expect(
      screen.queryByRole("heading", { name: "Insinoorkatu 1" }),
    ).not.toBeInTheDocument();
  });
});


it("blocks tenant access to address maintenance", () => {
  vi.mocked(listLocations).mockClear();
  const user = { ...mockSession.user, role: "tenant" as const };
  renderLocationsPage({ ...mockAuthValue, user, session: { ...mockSession, user } });
  expect(screen.getByRole("heading", { name: "Admin access required" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add location" })).not.toBeInTheDocument();
  expect(listLocations).not.toHaveBeenCalled();
});
