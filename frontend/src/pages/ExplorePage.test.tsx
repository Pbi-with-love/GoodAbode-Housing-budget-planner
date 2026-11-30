import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HousingOption } from "../lib/housing";
import {
  fetchRecommendations,
  listHousingOptions,
} from "../services/housingService";
import ExplorePage from "./ExplorePage";
import { AuthContext } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import { fetchBudget } from "../services/budgetService";

vi.mock("../services/budgetService", () => ({ fetchBudget: vi.fn() }));

const session: AuthSession = {
  user: { id: "user-1", name: "Student", email: "student@example.com", created_at: "2026-01-01" },
  access_token: "demo-token", token_type: "Bearer", expires_at: "2099-01-01",
};

vi.mock("../components/TampereMap", () => ({
  default: () => <div data-testid="map-panel">Map</div>,
}));

vi.mock("../services/housingService", () => ({
  listHousingOptions: vi.fn(),
  fetchRecommendations: vi.fn(),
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
  budget_status: "within",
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

function renderExplorePage(initialEntry = "/explore", account: AuthSession | null = null) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthContext.Provider value={{ session: account, user: account?.user ?? null, isAuthenticated: Boolean(account), login: vi.fn(), register: vi.fn(), logout: vi.fn(), updateProfile: vi.fn() }}>
        <ExplorePage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe("ExplorePage", () => {
  beforeEach(() => {
    vi.mocked(fetchRecommendations).mockReset();
    vi.mocked(fetchBudget).mockReset();
    vi.mocked(fetchBudget).mockResolvedValue({ id: "budget-1", user_id: "user-1", amount: 700 });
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
      screen.getByRole("combobox", { name: "Housing location" }),
    ).toHaveValue("Hervanta");

    expect(screen.getByRole("searchbox", { name: "Destination" })).toHaveValue("Tampere University — Hervanta Campus");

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

    // TampereMap does not receive destination props — destination filtering
    // is verified via the housing list assertions above.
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
      screen.getByRole("combobox", { name: "Housing location" }),
    ).toHaveValue("");
    expect(screen.getByRole("searchbox", { name: "Destination" })).toHaveValue(
      "",
    );

    expect(
      await screen.findByRole("heading", { name: "Kaleva apartment" }),
    ).toBeInTheDocument();
  });

  it("loads the saved budget and displays backend differences without recalculating totals", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([
      { ...hervantaHousing, remaining: 20 },
      { ...kalevaHousing, budget_status: "over", over_by: 80 },
    ]);
    renderExplorePage("/explore", session);
    expect(await screen.findByText("€20.00 below housing budget")).toBeInTheDocument();
    expect(screen.getByText("€80.00 over housing budget")).toBeInTheDocument();
    expect(fetchBudget).toHaveBeenCalledWith(session);
    expect(listHousingOptions).toHaveBeenCalledWith(session);
  });

  it("keeps housing available when the budget fails to load", async () => {
    vi.mocked(fetchBudget).mockRejectedValue(new Error("Session expired."));
    renderExplorePage("/explore", session);
    expect(await screen.findByRole("alert")).toHaveTextContent("Housing results are still available");
    expect(await screen.findByRole("heading", { name: "Hervanta apartment" })).toBeInTheDocument();
    expect(screen.queryByText(/below housing budget/)).not.toBeInTheDocument();
  });

  it("offers budget setup when no saved budget exists", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(null);
    renderExplorePage("/explore", session);
    expect(await screen.findByText("No housing budget set yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set budget" })).toHaveAttribute("href", "/account?section=budget#housing-budget");
  });

  it("compares selected homes even after filtering and supports removal", async () => {
    const user = userEvent.setup();
    renderExplorePage();
    await user.click(await screen.findByRole("checkbox", { name: "Compare Hervanta apartment" }));
    await user.click(screen.getByRole("checkbox", { name: "Compare Kaleva apartment" }));
    await user.type(screen.getByRole("combobox", { name: "Housing location" }), "Hervanta");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(screen.getByRole("button", { name: "Compare selected homes" }));
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Kaleva apartment" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Monthly housing total/ })).toHaveTextContent("€680.00");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove Kaleva apartment from comparison" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare selected homes" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.queryByRole("region", { name: "Selected housing comparison" })).not.toBeInTheDocument();
  });

  it("limits comparison to three homes without preventing deselection", async () => {
    const user = userEvent.setup();
    vi.mocked(listHousingOptions).mockResolvedValue([hervantaHousing, kalevaHousing,
      { ...hervantaHousing, id: "third", name: "Third home" },
      { ...hervantaHousing, id: "fourth", name: "Fourth home" },
    ]);
    renderExplorePage();
    await user.click(await screen.findByRole("checkbox", { name: "Compare Hervanta apartment" }));
    await user.click(screen.getByRole("checkbox", { name: "Compare Kaleva apartment" }));
    await user.click(screen.getByRole("checkbox", { name: "Compare Third home" }));
    expect(screen.getByRole("checkbox", { name: "Compare Fourth home" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Compare Third home" }));
    expect(screen.getByRole("checkbox", { name: "Compare Fourth home" })).toBeEnabled();
  });

  it("uses maximum housing cost only as a filter and keeps the saved budget", async () => {
    const user = userEvent.setup();
    renderExplorePage("/explore", session);
    await screen.findByText("€700.00");
    await screen.findByRole("heading", { name: "Hervanta apartment" });
    await user.type(screen.getByRole("spinbutton", { name: "Maximum housing cost" }), "690");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.queryByRole("heading", { name: "Kaleva apartment" })).not.toBeInTheDocument();
    expect(screen.getByText("€700.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("€700.00")).toBeInTheDocument();
  });

  it("clears the previous account's budget and comparison after logout", async () => {
    const user = userEvent.setup();
    const context = { session, user: session.user, isAuthenticated: true, login: vi.fn(), register: vi.fn(), logout: vi.fn(), updateProfile: vi.fn() };
    const view = render(<MemoryRouter><AuthContext.Provider value={context}><ExplorePage /></AuthContext.Provider></MemoryRouter>);
    await screen.findByText("€700.00");
    await user.click(await screen.findByRole("checkbox", { name: "Compare Hervanta apartment" }));
    view.rerender(<MemoryRouter><AuthContext.Provider value={{ ...context, session: null, user: null, isAuthenticated: false }}><ExplorePage /></AuthContext.Provider></MemoryRouter>);
    expect(screen.queryByText("€700.00")).not.toBeInTheDocument();
    expect(screen.queryByText("1 of 3 homes selected")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in to set a budget" })).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Hervanta apartment" });
    expect(listHousingOptions).toHaveBeenLastCalledWith(null);
  });
  it("keeps browsing available but hides affordability labels for an old zero budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue({ id: "b1", user_id: "user-1", amount: 0 });
    renderExplorePage("/explore", session);
    await screen.findByText(/€0 budget is inactive/);
    expect(await screen.findByRole("heading", { name: "Hervanta apartment" })).toBeInTheDocument();
    expect(screen.queryByText(/below housing budget/)).not.toBeInTheDocument();
    expect(screen.queryByText(/over housing budget/)).not.toBeInTheDocument();
  });

  it("filters and ranks homes by the chosen preferences", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchRecommendations).mockResolvedValue({
      preferences: { near: ["transport"], max_nearby_m: 800 },
      total: 1,
      items: [
        {
          ...kalevaHousing,
          nearby: [
            {
              category: "transport",
              place: {
                id: "transport-kaleva",
                name: "Kaleva tram stop",
                category: "transport",
                address: "Kalevantie, 33100 Tampere",
                latitude: 61.49921,
                longitude: 23.79558,
              },
              distance_m: 180,
              walking_minutes: 3,
            },
          ],
          recommendation: {
            score: 84,
            matched: ["transport"],
            reasons: ["180 m to Kaleva tram stop (public transport)."],
          },
        },
      ],
    });

    renderExplorePage();

    await screen.findByRole("heading", { name: "Hervanta apartment" });
    await user.click(
      screen.getByRole("checkbox", { name: /Public transport/ }),
    );
    await user.click(screen.getByRole("button", { name: "Recommend homes" }));

    expect(fetchRecommendations).toHaveBeenCalledWith(
      { near: ["transport"], maxNearbyM: 800 },
      null,
    );

    const panel = await screen.findByRole("region", {
      name: "Homes that match your preferences",
    });
    expect(within(panel).getByText("84/100")).toBeInTheDocument();
    expect(
      within(panel).getByText("180 m to Kaleva tram stop (public transport)."),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("heading", { name: "Kaleva apartment" }),
    ).toBeInTheDocument();

    // The results list now holds only the ranked matches.
    expect(screen.getByText("1 housing option")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Hervanta apartment" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear preferences" }));

    expect(
      await screen.findByRole("heading", { name: "Hervanta apartment" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Homes that match your preferences" }),
    ).not.toBeInTheDocument();
  });

  it("selects a card on click and provides a View details link carrying the active destination", async () => {
    const user = userEvent.setup();
    renderExplorePage("/explore?destination=tamk-main");

    await screen.findByRole("heading", { name: "Hervanta apartment" });

    const selectKaleva = screen.getByRole("button", {
      name: "Select Kaleva apartment",
    });
    expect(selectKaleva).toHaveAttribute("aria-pressed", "false");

    await user.click(selectKaleva);
    expect(selectKaleva).toHaveAttribute("aria-pressed", "true");

    const detailLinks = screen.getAllByRole("link", { name: "View details" });
    expect(detailLinks[0]).toHaveAttribute(
      "href",
      "/listings/housing-1?destination=tamk-main",
    );
    expect(detailLinks[1]).toHaveAttribute(
      "href",
      "/listings/housing-2?destination=tamk-main",
    );
  });
});
