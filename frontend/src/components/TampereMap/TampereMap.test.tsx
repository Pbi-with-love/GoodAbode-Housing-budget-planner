import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TampereMap from "./TampereMap";
import { fetchDrivingRoute } from "../../services/routingService";
import type { HousingOption } from "../../lib/housing";
vi.mock("../MapPanel", () => ({ default: () => <div>Standard map</div> }));
vi.mock("../../services/routingService", () => ({ fetchDrivingRoute: vi.fn() }));
const home = { id: "home-1", name: "Test home", location: { address: "Test street", city: "Tampere", latitude: 61.5, longitude: 23.8 }, rent: 600, utilities: 20, internet: 10, total: 630 } as HousingOption;
describe("Standard Explore map", () => {
  beforeEach(() => { vi.mocked(fetchDrivingRoute).mockReset(); });
  it("shows the standard map with no homes", () => {
    render(<TampereMap options={[]} selectedHousingId={null} onSelectHousing={() => {}} />);
    expect(screen.getByText("Standard map")).toBeInTheDocument();
    expect(screen.queryByLabelText("Selected home details")).not.toBeInTheDocument();
  });
  it("routes from the selected home to the selected campus and clears stale geometry", async () => {
    vi.mocked(fetchDrivingRoute).mockResolvedValue({ geometry: [{ lat: 61.5, lng: 23.8 }, { lat: 61.5041, lng: 23.8088 }], distanceMetres: 1200, durationSeconds: 180 });
    const props = { options: [home], selectedHousingId: home.id, onSelectHousing: vi.fn() };
    const view = render(<TampereMap {...props} selectedDestinationId="tamk-main" />);
    await userEvent.click(screen.getByRole("button", { name: "Show driving route" }));
    await screen.findByText("Driving route: 1.2 km, about 3 min.");
    expect(fetchDrivingRoute).toHaveBeenCalledWith({ lat: 61.5, lng: 23.8 }, { lat: 61.5041, lng: 23.8088 }, expect.any(AbortSignal));
    view.rerender(<TampereMap {...props} selectedDestinationId="tuni-hervanta" />);
    expect(screen.queryByText("Driving route: 1.2 km, about 3 min.")).not.toBeInTheDocument();
    await waitFor(() => expect(fetchDrivingRoute).toHaveBeenCalledTimes(1));
  });
  it("lists the matched services of the selected home", () => {
    const withNearby = {
      ...home,
      nearby: [
        {
          category: "kindergarten" as const,
          place: {
            id: "kg-1",
            name: "Kaleva daycare centre",
            category: "kindergarten" as const,
            address: "Kalevan puistotie, 33100 Tampere",
            latitude: 61.49821,
            longitude: 23.79382,
          },
          distance_m: 156,
          walking_minutes: 2,
        },
      ],
    } as HousingOption;

    render(
      <TampereMap options={[withNearby]} selectedHousingId={home.id} onSelectHousing={() => {}} />,
    );

    expect(
      screen.getByRole("heading", { name: "Nearby services" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Kaleva daycare centre")).toBeInTheDocument();
    expect(screen.getByText(/156 m/)).toBeInTheDocument();
  });

  it("shows routing failures without inventing a journey", async () => {
    vi.mocked(fetchDrivingRoute).mockRejectedValue(new Error("No driving route was found."));
    render(<TampereMap options={[home]} selectedHousingId={home.id} selectedDestinationId="tamk-main" onSelectHousing={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Show driving route" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No driving route was found.");
  });
});
