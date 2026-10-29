import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { act, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { HousingOption } from "../lib/housing";
import { listHousingOptions } from "../services/housingService";
import HomePage from "./HomePage";

vi.mock("../services/housingService", () => ({
  listHousingOptions: vi.fn(),
  createHousingOption: vi.fn(),
  updateHousingOption: vi.fn(),
  deleteHousingOption: vi.fn(),
}));

const mockAuthValue: AuthContextValue = {
  session: null,
  user: null,
  isAuthenticated: false,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
};

function makeOption(overrides: Partial<HousingOption> & { id: string }): HousingOption {
  return {
    location: {
      id: "loc-1",
      address: "Insinoorinkatu 1",
      city: "Tampere",
      postal_code: "33720",
      country: "Finland",
      latitude: 61.45,
      longitude: 23.86,
    },
    name: "Test apartment",
    rent: 620,
    utilities: 40,
    internet: 20,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 35,
    housing_type: "studio",
    description: "A test apartment",
    images: [
      {
        id: "img-1",
        housing_id: overrides.id,
        image_url: "https://example.com/1.jpg",
        display_order: 0,
      },
    ],
    amenities: [],
    total: 680,
    status: "no_budget",
    ...overrides,
  };
}

// Helper to capture navigation
function CurrentLocation() {
  const location = useLocation();
  return (
    <p data-testid="current-location">
      {location.pathname}
      {location.search}
    </p>
  );
}

// Mock IntersectionObserver
type IntersectionCallback = (entries: IntersectionObserverEntry[]) => void;
let observerCallback: IntersectionCallback | null = null;
let observerDisconnect: ReturnType<typeof vi.fn>;

beforeEach(() => {
  observerDisconnect = vi.fn();
  observerCallback = null;

  // Mock matchMedia for CardPaginator's usePageSize hook
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  class MockIntersectionObserver {
    root = null;
    rootMargin = "";
    thresholds: number[] = [];

    constructor(callback: IntersectionCallback) {
      observerCallback = callback;
    }

    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = observerDisconnect;
    takeRecords = vi.fn(() => [] as IntersectionObserverEntry[]);
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderHomePage() {
  return render(
    <AuthContext.Provider value={mockAuthValue}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/explore" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("HomePage", () => {
  it("shows loading state while fetching housing options", () => {
    // Never-resolving promise to keep loading state
    vi.mocked(listHousingOptions).mockReturnValue(new Promise(() => {}));

    renderHomePage();

    expect(screen.getByText("Loading\u2026")).toBeInTheDocument();
  });

  it("renders 'New in Tampere' heading after data loads", async () => {
    const options = [makeOption({ id: "h-1", name: "Hervanta Studio" })];
    vi.mocked(listHousingOptions).mockResolvedValue(options);

    renderHomePage();

    expect(
      await screen.findByRole("heading", { name: /New in Tampere/ }),
    ).toBeInTheDocument();
  });

  it("renders empty state when no housing options are returned", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([]);

    renderHomePage();

    expect(
      await screen.findByText("No listings yet. Check back soon."),
    ).toBeInTheDocument();
  });

  it("renders the 'How it works' section with three steps", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([]);

    renderHomePage();

    // Wait for loading to finish
    await screen.findByText("No listings yet. Check back soon.");

    expect(
      screen.getByRole("heading", { name: /Set your budget/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Explore homes/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Compare costs/ }),
    ).toBeInTheDocument();
  });

  it("renders 'Best value' section with cards sorted by cost per m²", async () => {
    // Cheapest per m²: h-cheap (600/60 = 10), then h-mid (800/40 = 20), then h-expensive (900/30 = 30)
    const options = [
      makeOption({ id: "h-expensive", name: "Expensive Place", total: 900, size_m2: 30 }),
      makeOption({ id: "h-cheap", name: "Cheap Place", total: 600, size_m2: 60 }),
      makeOption({ id: "h-mid", name: "Mid Place", total: 800, size_m2: 40 }),
    ];
    vi.mocked(listHousingOptions).mockResolvedValue(options);

    renderHomePage();

    const bestValueHeading = await screen.findByRole("heading", { name: /Best value/ });
    expect(bestValueHeading).toBeInTheDocument();

    // Cards should show cost per m² in the facts line
    expect(await screen.findByText(/€10\.00\/m²/)).toBeInTheDocument();
    expect(screen.getByText(/€20\.00\/m²/)).toBeInTheDocument();
    expect(screen.getByText(/€30\.00\/m²/)).toBeInTheDocument();

    // Verify ordering: find all facts lines in the Best value section
    const allFacts = screen.getAllByText(/\/m²/);
    // The best-value section facts should appear in ascending cost-per-m² order
    const factsText = allFacts.map((el) => el.textContent);
    const bestValueFacts = factsText.filter((t) => t?.includes("€") && t?.includes("/m²"));
    expect(bestValueFacts[0]).toContain("€10.00/m²");
    expect(bestValueFacts[1]).toContain("€20.00/m²");
    expect(bestValueFacts[2]).toContain("€30.00/m²");
  });

  it("hides 'Best value' section when no housing options exist", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([]);

    renderHomePage();

    await screen.findByText("No listings yet. Check back soon.");

    expect(screen.queryByRole("heading", { name: /Best value/ })).not.toBeInTheDocument();
  });

  it("navigates to /explore?housing_id={id} when Explore button is clicked", async () => {
    const user = userEvent.setup();
    const options = [makeOption({ id: "h-42", name: "Kaleva Flat" })];
    vi.mocked(listHousingOptions).mockResolvedValue(options);

    renderHomePage();

    const exploreButtons = await screen.findAllByRole("button", { name: "Explore" });
    await user.click(exploreButtons[0]);

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore?housing_id=h-42",
    );
  });
});
