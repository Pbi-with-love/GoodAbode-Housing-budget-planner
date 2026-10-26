import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Location } from "../lib/location";
import {
  createLocation,
  deleteLocation,
  listLocations,
  updateLocation,
} from "../services/locationService";
import LocationsPage from "./LocationsPage";

vi.mock("../services/locationService", () => ({
  listLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

const hervanta: Location = {
  id: "location-1",
  address: "Insinoorkatu 1",
  city: "Tampere",
  postal_code: "33720",
  country: "Finland",
  latitude: 61.45,
  longitude: 23.86,
};

function renderLocationsPage() {
  return render(
    <MemoryRouter initialEntries={["/locations"]}>
      <LocationsPage />
    </MemoryRouter>,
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
    await user.type(screen.getByLabelText("Latitude"), "61.45");
    await user.type(screen.getByLabelText("Longitude"), "23.86");
    await user.click(screen.getByRole("button", { name: "Add location" }));

    expect(createLocation).toHaveBeenCalledWith({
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

    expect(updateLocation).toHaveBeenCalledWith("location-1", {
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

    expect(deleteLocation).toHaveBeenCalledWith("location-1");
    expect(
      screen.queryByRole("heading", { name: "Insinoorkatu 1" }),
    ).not.toBeInTheDocument();
  });
});
