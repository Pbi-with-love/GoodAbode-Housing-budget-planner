import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import { listHousingOptions } from "../services/housingService";
import { fetchBudget } from "../services/budgetService";
import HomePage from "./HomePage";

vi.mock("../services/housingService", () => ({
  listHousingOptions: vi.fn(),
  createHousingOption: vi.fn(),
  updateHousingOption: vi.fn(),
  deleteHousingOption: vi.fn(),
}));

vi.mock("../services/budgetService", () => ({
  fetchBudget: vi.fn(),
}));

const mockSession: AuthSession = {
  user: {
    id: "user-1",
    name: "Test",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2026-12-31T00:00:00Z",
};

const mockAuthValue: AuthContextValue = {
  session: null,
  user: null,
  isAuthenticated: false,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  updateProfile: async () => {},
};

const authenticatedAuthValue: AuthContextValue = {
  session: mockSession,
  user: mockSession.user,
  isAuthenticated: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  updateProfile: async () => {},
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
    amenities: [],
    total: 680,
    budget_status: "no_budget",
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

// Mock IntersectionObserver globally for jsdom (not available natively in CI)
const observerDisconnect = vi.fn();

class MockIntersectionObserver {
  root = null;
  rootMargin = "";
  thresholds: number[] = [];

  constructor() {}

  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = observerDisconnect;
  takeRecords = vi.fn(() => [] as IntersectionObserverEntry[]);
}

vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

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

afterEach(() => {
  vi.restoreAllMocks();
});

function renderHomePage(auth: AuthContextValue = mockAuthValue) {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/explore" element={<CurrentLocation />} />
          <Route path="/register" element={<CurrentLocation />} />
          <Route path="/budget" element={<CurrentLocation />} />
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

describe("HomePage — Within your budget section", () => {
  it("shows CTA banner with sign-up link when user is not authenticated", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([
      makeOption({ id: "h-1" }),
    ]);

    renderHomePage(mockAuthValue);

    expect(
      await screen.findByText("See what fits your budget"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Set your monthly budget.*show you homes that match/),
    ).toBeInTheDocument();

    const signUpLink = screen.getByRole("link", { name: "Sign up to get started" });
    expect(signUpLink).toHaveAttribute("href", "/register");
  });

  it("shows CTA banner with set-budget link when authenticated but no budget", async () => {
    vi.mocked(listHousingOptions).mockResolvedValue([
      makeOption({ id: "h-1" }),
    ]);
    vi.mocked(fetchBudget).mockResolvedValue(null);

    renderHomePage(authenticatedAuthValue);

    expect(
      await screen.findByText("See what fits your budget"),
    ).toBeInTheDocument();

    const budgetLink = screen.getByRole("link", { name: "Set your budget" });
    expect(budgetLink).toHaveAttribute("href", "/account?section=budget#housing-budget");
  });

  it("shows within-budget cards when authenticated with budget", async () => {
    const options = [
      makeOption({ id: "h-1", name: "Cheap place", total: 500 }),
      makeOption({ id: "h-2", name: "Pricey place", total: 1200 }),
    ];
    vi.mocked(listHousingOptions).mockResolvedValue(options);
    vi.mocked(fetchBudget).mockResolvedValue({
      id: "budget-1",
      user_id: "user-1",
      amount: 800,
    });

    renderHomePage(authenticatedAuthValue);

    const budgetHeading = await screen.findByRole("heading", { name: /Within your budget/ });
    expect(budgetHeading).toBeInTheDocument();

    // "Cheap place" (total 500) is within budget 800 — appears in the budget section
    const budgetSection = budgetHeading.closest("section")!;
    const budgetCardNames = Array.from(budgetSection.querySelectorAll(".card__name"));
    expect(budgetCardNames.map((el) => el.textContent)).toContain("Cheap place");
    expect(budgetCardNames.map((el) => el.textContent)).not.toContain("Pricey place");
  });

  it("filters to only within-budget items and sorts by remaining descending", async () => {
    const options = [
      makeOption({ id: "h-1", name: "Tight fit", total: 790 }),
      makeOption({ id: "h-2", name: "Over budget", total: 900 }),
      makeOption({ id: "h-3", name: "Lots of room", total: 400 }),
      makeOption({ id: "h-4", name: "Some room", total: 600 }),
    ];
    vi.mocked(listHousingOptions).mockResolvedValue(options);
    vi.mocked(fetchBudget).mockResolvedValue({
      id: "budget-1",
      user_id: "user-1",
      amount: 800,
    });

    renderHomePage(authenticatedAuthValue);

    expect(
      await screen.findByRole("heading", { name: /Within your budget/ }),
    ).toBeInTheDocument();

    // Within budget: Lots of room (remaining 400), Some room (200), Tight fit (10)
    // Over budget: Over budget (900) — excluded
    // Sorted by remaining descending: Lots of room, Some room, Tight fit
    const budgetSection = screen.getByRole("heading", { name: /Within your budget/ }).closest("section")!;
    const cardNames = Array.from(budgetSection.querySelectorAll(".card__name"));
    expect(cardNames.map((el) => el.textContent)).toEqual([
      "Lots of room",
      "Some room",
      "Tight fit",
    ]);
  });

  it("shows empty state when budget exists but no options qualify", async () => {
    const options = [
      makeOption({ id: "h-1", name: "Too expensive", total: 1200 }),
    ];
    vi.mocked(listHousingOptions).mockResolvedValue(options);
    vi.mocked(fetchBudget).mockResolvedValue({
      id: "budget-1",
      user_id: "user-1",
      amount: 800,
    });

    renderHomePage(authenticatedAuthValue);

    expect(
      await screen.findByText("No homes within your budget yet.", { exact: false }),
    ).toBeInTheDocument();
  });
});


it("links the empty budget recommendation to the budget settings", async () => {
  vi.mocked(listHousingOptions).mockResolvedValue([makeOption({ id: "home-1" })]);
  vi.mocked(fetchBudget).mockResolvedValue({ id: "b1", user_id: "user-1", amount: 1 });
  renderHomePage(authenticatedAuthValue);
  expect(await screen.findByRole("link", { name: "Try adjusting your budget." })).toHaveAttribute("href", "/account?section=budget#housing-budget");
});
