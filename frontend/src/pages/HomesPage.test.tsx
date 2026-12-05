import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, UserRole } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import HomesPage from "./HomesPage";

vi.mock("../components/Navigation", () => ({
  default: () => <header data-testid="mock-nav">Nav</header>,
}));

vi.mock("../components/FavoriteButton", () => ({
  default: ({ name }: { name: string }) => (
    <button type="button" aria-label={`Save ${name} to favorites`}>
      Save
    </button>
  ),
}));

const mockSession: AuthSession = {
  user: {
    id: "user-tenant-1",
    name: "Aino Tenant",
    email: "aino@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2026-12-31T00:00:00Z",
};

function makeAuth(role: UserRole | null = null): AuthContextValue {
  if (!role) {
    return {
      session: null,
      user: null,
      isAuthenticated: false,
      login: async () => {},
      register: async () => {},
      logout: async () => {},
      updateProfile: async () => {},
    };
  }
  const user = { ...mockSession.user, role };
  return {
    session: { ...mockSession, user },
    user,
    isAuthenticated: true,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
    updateProfile: async () => {},
  };
}

function makeListing(
  id: string,
  overrides: Partial<HousingOption> = {},
): HousingOption {
  return {
    id,
    location: {
      id: `loc-${id}`,
      address: `Hämeenkatu ${id}`,
      city: "Tampere",
      postal_code: "33100",
      country: "Finland",
      latitude: 61.4978,
      longitude: 23.761,
    },
    name: `Bright Home ${id}`,
    rent: 890,
    utilities: 150,
    internet: 75,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 36,
    housing_type: "studio",
    description: "Sunny flat in central Tampere.",
    images: [
      {
        id: `img-${id}`,
        urls: {
          thumb: `https://example.com/${id}-thumb.webp`,
          medium: `https://example.com/${id}-medium.webp`,
          large: `https://example.com/${id}-large.webp`,
        },
        width: 1200,
        height: 900,
        display_order: 0,
      },
    ],
    amenities: [{ id: "am-1", name: "Balcony" }],
    total: 1115,
    budget_status: "no_budget",
    owner: {
      id: "landlord-1",
      name: "Maria K.",
      avatar_url: null,
      listing_count: 3,
    },
    deposit: 890,
    available_from: "2026-01-01",
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location-probe">{location.pathname + location.search}</span>;
}

function renderHomesPage(
  initialEntry = "/homes",
  role: UserRole | null = null,
) {
  return render(
    <AuthContext.Provider value={makeAuth(role)}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <Routes>
          <Route path="/homes" element={<HomesPage />} />
          <Route path="/explore" element={<div>Explore page</div>} />
          <Route path="/listings/:id" element={<div>Listing detail</div>} />
          <Route path="/housing" element={<div>Housing page</div>} />
          <Route path="/budget" element={<div>Budget page</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("HomesPage", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("shows loading skeletons then renders cards and the total count pill", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    globalThis.fetch = fetchMock;

    const { container } = renderHomesPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading homes…");
    expect(container.querySelectorAll(".homes-skeleton")).toHaveLength(8);

    await act(async () => {
      resolveFetch(
        jsonResponse({
          items: [makeListing("1"), makeListing("2")],
          next_cursor: "cursor-page-2",
          total: 128,
        }),
      );
    });

    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();
    expect(screen.getByText("Bright Home 2")).toBeInTheDocument();
    expect(screen.getByText("128 homes")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 of 128")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show more homes" })).toBeInTheDocument();
  });

  it("loads next batch with next_cursor, appends deduped cards, moves focus to first new card, and shows end state", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("1"), makeListing("2")],
          next_cursor: "cur-2",
          total: 3,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("2"), makeListing("3")], // id "2" duplicated to verify dedupe
          next_cursor: null,
          total: 3,
        }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();

    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show more homes" }));

    const thirdCardLink = await screen.findByRole("link", { name: "Bright Home 3" });
    expect(thirdCardLink).toBeInTheDocument();
    expect(screen.getAllByText("Bright Home 2")).toHaveLength(1);
    expect(thirdCardLink).toHaveFocus();

    // Verify second fetch included cursor=cur-2
    const secondUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(secondUrl).toContain("cursor=cur-2");

    // Button removed and end text shown
    expect(screen.queryByRole("button", { name: "Show more homes" })).not.toBeInTheDocument();
    expect(screen.getByText("You've seen all 3 homes.")).toBeInTheDocument();
  });

  it("toggling quick filter chips updates the URL and refetches without a cursor", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("1")],
          next_cursor: "cur-1",
          total: 10,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("2")],
          next_cursor: null,
          total: 1,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("3")],
          next_cursor: null,
          total: 1,
        }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    const studioChip = screen.getByRole("button", { name: "Studio" });
    await user.click(studioChip);

    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/homes?type=studio");
    });
    expect(studioChip).toHaveAttribute("aria-pressed", "true");
    const secondUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(secondUrl).toContain("housing_type=studio");
    expect(secondUrl).not.toContain("cursor=");

    const availableChip = screen.getByRole("button", { name: "Available now" });
    await user.click(availableChip);

    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent(
        "/homes?type=studio&available=now",
      );
    });
    const thirdUrl = String(fetchMock.mock.calls[2]?.[0]);
    expect(thirdUrl).toContain("available_by=");
    expect(thirdUrl).not.toContain("cursor=");
  });

  it("changing sort select updates the URL and refetches without a cursor", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("1")],
          next_cursor: "cur-1",
          total: 5,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("2")],
          next_cursor: null,
          total: 5,
        }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Sort"), "price_asc");

    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/homes?sort=price_asc");
    });
    const secondUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(secondUrl).toContain("sort=price_asc");
    expect(secondUrl).not.toContain("cursor=");
  });

  it("hides Within my budget chip when signed out and shows it when signed in", async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        jsonResponse({ items: [makeListing("1")], next_cursor: null, total: 1 }),
      ),
    );

    const { unmount } = renderHomesPage("/homes", null);
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Within my budget" }),
    ).not.toBeInTheDocument();
    unmount();

    window.sessionStorage.clear();
    renderHomesPage("/homes", "tenant");
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Within my budget" }),
    ).toBeInTheDocument();
  });

  it("renders empty states for no filters (with List a home for landlord) and with filters (with Set a budget)", async () => {
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        jsonResponse({ items: [], next_cursor: null, total: 0 }),
      ),
    );

    const { unmount } = renderHomesPage("/homes", "landlord");
    expect(await screen.findByText("No homes are listed right now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "List a home" })).toHaveAttribute("href", "/housing");
    unmount();

    window.sessionStorage.clear();
    renderHomesPage("/homes?budget=within", "tenant");
    expect(await screen.findByText("No homes match these filters.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set a budget" })).toHaveAttribute("href", "/budget");
  });

  it("shows alert and Retry on initial load error, then succeeds on Retry", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "Database unavailable." }, 503))
      .mockResolvedValueOnce(
        jsonResponse({ items: [makeListing("1")], next_cursor: null, total: 1 }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();
  });

  it("keeps loaded cards on load-more error and retries cleanly", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ items: [makeListing("1")], next_cursor: "cur-2", total: 2 }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "Temporary hiccup." }, 500))
      .mockResolvedValueOnce(
        jsonResponse({ items: [makeListing("2")], next_cursor: null, total: 2 }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show more homes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Temporary hiccup.");
    // Loaded card stays visible
    expect(screen.getByText("Bright Home 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Bright Home 2")).toBeInTheDocument();
  });

  it("restarts silently from the first batch once when load more returns 400 Invalid cursor.", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ items: [makeListing("1")], next_cursor: "stale-cur", total: 2 }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "Invalid cursor." }, 400))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [makeListing("10"), makeListing("11")],
          next_cursor: null,
          total: 2,
        }),
      );
    globalThis.fetch = fetchMock;

    renderHomesPage();
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show more homes" }));
    expect(await screen.findByText("Bright Home 10")).toBeInTheDocument();
    expect(screen.getByText("Bright Home 11")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(String(fetchMock.mock.calls[2]?.[0])).not.toContain("cursor=");
  });

  it("restores items and scroll position from sessionStorage without fetching on remount", async () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const rafSpy = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });

    window.sessionStorage.setItem(
      "homes:v1:?sort=price_asc",
      JSON.stringify({
        items: [makeListing("99")],
        nextCursor: null,
        total: 1,
        scrollY: 420,
        savedAt: Date.now(),
      }),
    );

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    renderHomesPage("/homes?sort=price_asc");

    expect(screen.getByText("Bright Home 99")).toBeInTheDocument();
    expect(screen.getByText("1 home")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 420, behavior: "instant" });

    rafSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it("preserves sessionStorage restore without refetching under StrictMode", async () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const rafSpy = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });

    window.sessionStorage.setItem(
      "homes:v1:",
      JSON.stringify({
        items: [makeListing("77")],
        nextCursor: "cur-next",
        total: 5,
        scrollY: 180,
        savedAt: Date.now(),
      }),
    );

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    render(
      <StrictMode>
        <AuthContext.Provider value={makeAuth(null)}>
          <MemoryRouter initialEntries={["/homes"]}>
            <Routes>
              <Route path="/homes" element={<HomesPage />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </StrictMode>,
    );

    expect(screen.getByText("Bright Home 77")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    rafSpy.mockRestore();
    scrollToSpy.mockRestore();
  });

  it("shows an error instead of looping if stale cursor retry also fails", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ items: [makeListing("1")], next_cursor: "stale-cur", total: 2 }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "Invalid cursor." }, 400))
      .mockResolvedValueOnce(jsonResponse({ error: "Backend offline." }, 503));
    globalThis.fetch = fetchMock;

    renderHomesPage();
    expect(await screen.findByText("Bright Home 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show more homes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Backend offline.");
    expect(screen.getByText("Bright Home 1")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
