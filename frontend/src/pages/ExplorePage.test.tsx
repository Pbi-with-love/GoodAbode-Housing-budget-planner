import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HousingOption } from "../lib/housing";
import { listHousingOptions } from "../services/housingService";
import ExplorePage from "./ExplorePage";

vi.mock("../components/MapPanel", () => ({
  default: ({
    selectedDestinationId,
  }: {
    selectedDestinationId: string | null;
  }) => (
    <div data-testid="map-panel">
      {selectedDestinationId ?? "No destination"}
    </div>
  ),
}));

vi.mock("../services/housingService", () => ({
  listHousingOptions: vi.fn(),
}));

const hervantaHousing: HousingOption = {
  id: "housing-1",
  location: {
    id: "location-1",
    address: "Example street 1",
    city: "Hervanta",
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
  status: "within",
};

const kalevaHousing: HousingOption = {
  ...hervantaHousing,
  id: "housing-2",
  location: {
    ...hervantaHousing.location,
    id: "location-2",
    address: "Another street 2",
    city: "Kaleva",
    latitude: 61.5,
    longitude: 23.8,
  },
  name: "Kaleva apartment",
  rent: 720,
  total: 780,
};

function renderExplorePage(initialEntry = "/explore") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ExplorePage />
    </MemoryRouter>,
  );
}

describe("ExplorePage", () => {
  beforeEach(() => {
    vi.mocked(listHousingOptions).mockResolvedValue([
      hervantaHousing,
      kalevaHousing,
    ]);
  });

  it("loads and displays housing options", async () => {
    renderExplorePage();

    expect(
      await screen.findByRole("heading", {
        name: "Hervanta apartment",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Kaleva apartment",
      }),
    ).toBeInTheDocument();
  });

  it("applies location and destination URL parameters", async () => {
    renderExplorePage("/explore?location=Hervanta&destination=tuni-hervanta");

    expect(
      screen.getByRole("searchbox", { name: "Housing location" }),
    ).toHaveValue("Hervanta");

    expect(screen.getByRole("combobox", { name: "Destination" })).toHaveValue(
      "tuni-hervanta",
    );

    expect(
      await screen.findByRole("heading", {
        name: "Hervanta apartment",
      }),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("heading", {
        name: "Kaleva apartment",
      }),
    ).not.toBeInTheDocument();

    expect(screen.getByTestId("map-panel")).toHaveTextContent("tuni-hervanta");
  });

  it("filters housing by maximum utilities", async () => {
    const user = userEvent.setup();

    renderExplorePage();

    await screen.findByRole("heading", { name: "Hervanta apartment" });
    await user.type(
      screen.getByRole("spinbutton", { name: "Maximum utilities" }),
      "30",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Kaleva apartment" }),
    ).not.toBeInTheDocument();
  });

  it("filters housing by the housing type stored by the backend", async () => {
    const user = userEvent.setup();
    const privateApartment = {
      ...kalevaHousing,
      housing_type: "private_apartment" as const,
    };
    const studio = { ...hervantaHousing, housing_type: "studio" as const };
    vi.mocked(listHousingOptions).mockResolvedValue([studio, privateApartment]);

    renderExplorePage();

    await screen.findByRole("heading", { name: "Hervanta apartment" });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Housing type" }),
      "private_apartment",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Kaleva apartment" }),
    ).toBeInTheDocument();
  });

  it("shows the matching number of available housing options", async () => {
    renderExplorePage();

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    expect(screen.getByText("2 housing options")).toBeInTheDocument();
  });

  it("clears applied filters with the Clear filters action", async () => {
    const user = userEvent.setup();

    renderExplorePage("/explore?location=Hervanta&destination=tuni-hervanta");

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    expect(
      screen.queryByRole("heading", { name: "Kaleva apartment" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(
      screen.getByRole("searchbox", { name: "Housing location" }),
    ).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Destination" })).toHaveValue(
      "",
    );

    expect(
      await screen.findByRole("heading", { name: "Kaleva apartment" }),
    ).toBeInTheDocument();
  });
});
