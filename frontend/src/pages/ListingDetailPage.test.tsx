import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import type { Commute, HousingOption } from "../lib/housing";
import ListingDetailPage from "./ListingDetailPage";

vi.mock("../components/MapPanel", () => ({
  default: ({
    options,
    destinations,
    selectedHousingId,
    selectedDestinationId,
  }: {
    options: HousingOption[];
    destinations: { id: string; displayName: string }[];
    selectedHousingId: string | null;
    selectedDestinationId?: string | null;
  }) => (
    <div
      data-testid="mini-map"
      data-selected-housing={selectedHousingId ?? ""}
      data-selected-destination={selectedDestinationId ?? ""}
    >
      <span>Home markers: {options.map((o) => o.name).join(", ")}</span>
      <span>
        Campus markers: {destinations.map((d) => d.displayName).join(", ")}
      </span>
    </div>
  ),
}));

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Student",
    email: "student@example.com",
    created_at: "2026-01-01",
  },
  access_token: "demo-token",
  token_type: "Bearer",
  expires_at: "2099-01-01",
};

const baseListing: HousingOption = {
  id: "listing-1",
  location: {
    id: "loc-1",
    address: "Kalevantie 4",
    city: "Tampere",
    postal_code: "33100",
    country: "Finland",
    latitude: 61.495,
    longitude: 23.785,
  },
  name: "Kaleva Demo Apartment",
  rent: 740,
  utilities: 52,
  internet: 20,
  bedrooms: 2,
  bathrooms: 1,
  size_m2: 56,
  housing_type: "private_apartment",
  description: "Bright student flat close to campus.",
  images: [
    {
      id: "img-2",
      urls: {
        thumb: "https://example.com/2-thumb.webp",
        medium: "https://example.com/2-medium.webp",
        large: "https://example.com/2-large.webp",
      },
      width: 1200,
      height: 800,
      display_order: 1,
    },
    {
      id: "img-1",
      urls: {
        thumb: "https://example.com/1-thumb.webp",
        medium: "https://example.com/1-medium.webp",
        large: "https://example.com/1-large.webp",
      },
      width: 1200,
      height: 800,
      display_order: 0,
    },
  ],
  amenities: [
    {
      id: "am-1",
      key: "sauna",
      name: "Sauna",
      category: "building",
      icon: "sauna",
    },
    {
      id: "am-2",
      key: "wifi",
      name: "WiFi",
      category: "basic",
      icon: "wifi",
    },
    {
      id: "am-3",
      key: "dishwasher",
      name: "Dishwasher",
      category: "kitchen",
      icon: null,
    },
    {
      id: "am-4",
      name: "Cached Bike Rack",
    },
    {
      id: "am-5",
      name: "Roof Terrace",
      category: "experimental",
    },
  ],
  total: 812,
  budget_status: "within",
  remaining: 38,
  owner: {
    id: "owner-1",
    name: "Aino Virtanen",
    avatar_url: null,
    listing_count: 3,
  },
  status: "published",
  deposit: 800,
  available_from: "2027-01-01",
  published_at: "2026-10-15T10:00:00.000Z",
  updated_at: "2026-10-20T12:00:00.000Z",
  cost_per_m2: 14.5,
};

const fourCommutes: Commute[] = [
  {
    destination: {
      id: "tuni-city-centre",
      institution: "Tampere University",
      campus: "City Centre Campus",
      display_name: "Tampere University — City Centre Campus",
      address: "Kalevantie 4, 33100 Tampere",
      latitude: 61.494,
      longitude: 23.779,
    },
    distance_km: 0.45,
    walking_minutes: 6,
    cycling_minutes: 2,
    transit_minutes: 6,
    driving_minutes: 6,
  },
  {
    destination: {
      id: "tamk-main",
      institution: "TAMK",
      campus: "Main Campus",
      display_name: "TAMK — Main Campus",
      address: "Kuntokatu 3, 33520 Tampere",
      latitude: 61.5041,
      longitude: 23.8083,
    },
    distance_km: 1.96,
    walking_minutes: 25,
    cycling_minutes: 8,
    transit_minutes: 11,
    driving_minutes: 9,
  },
  {
    destination: {
      id: "tuni-hervanta",
      institution: "Tampere University",
      campus: "Hervanta Campus",
      display_name: "Tampere University — Hervanta Campus",
      address: "Korkeakoulunkatu 7, 33720 Tampere",
      latitude: 61.45,
      longitude: 23.86,
    },
    distance_km: 6.4,
    walking_minutes: 80,
    cycling_minutes: 26,
    transit_minutes: 24,
    driving_minutes: 18,
  },
  {
    destination: {
      id: "tamk-mediapolis",
      institution: "TAMK",
      campus: "Mediapolis",
      display_name: "TAMK — Mediapolis",
      address: "Tohlopinranta 31, 33270 Tampere",
      latitude: 61.503,
      longitude: 23.65,
    },
    distance_km: 7.2,
    walking_minutes: 90,
    cycling_minutes: 29,
    transit_minutes: 27,
    driving_minutes: 19,
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function pageResponse(items: HousingOption[]): Response {
  return jsonResponse({
    items,
    page: 1,
    page_size: 12,
    total: items.length,
  });
}

function LocationProbe({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div data-testid="route-probe">
      <span>{label}</span>
      <span data-testid="route-pathname">{location.pathname}</span>
      <span data-testid="route-state">{JSON.stringify(location.state)}</span>
    </div>
  );
}

function renderDetailPage(
  initialEntry = "/listings/listing-1",
  account: AuthSession | null = session,
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthContext.Provider
        value={{
          session: account,
          user: account?.user ?? null,
          isAuthenticated: Boolean(account),
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
          updateProfile: vi.fn(),
        }}
      >
        <Routes>
          <Route path="/listings/:id" element={<ListingDetailPage />} />
          <Route path="/explore" element={<div>Explore route</div>} />
          <Route path="/login" element={<LocationProbe label="Login route" />} />
          <Route
            path="/messages/:conversationId"
            element={<LocationProbe label="Messages thread route" />}
          />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe("ListingDetailPage", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.removeAttribute("open");
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders listing details, photos sorted by display_order, summary card and fact table", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/listings/listing-1") {
        return Promise.resolve(jsonResponse(baseListing));
      }
      if (url.startsWith("/api/distance")) {
        return Promise.resolve(
          jsonResponse({
            origin: { latitude: 61.495, longitude: 23.785 },
            distances: fourCommutes,
          }),
        );
      }
      return Promise.resolve(pageResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDetailPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Kaleva Demo Apartment",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Kalevantie 4, Tampere · Private apartment"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 bd · 1 ba · 56 m²")).toBeInTheDocument();
    expect(
      screen.getByText("Bright student flat close to campus."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Listed by Aino Virtanen · 3 listings"),
    ).toBeInTheDocument();
    expect(screen.getByText("Listed 2026-10-15")).toBeInTheDocument();

    // Summary card checks
    const summary = screen.getByRole("complementary", {
      name: "Monthly cost summary",
    });
    expect(within(summary).getByText("€812.00")).toBeInTheDocument();
    expect(
      within(summary).getByText("Rent, utilities and internet"),
    ).toBeInTheDocument();
    expect(
      within(summary).getByText("€38.00 below housing budget"),
    ).toBeInTheDocument();

    // Main photo uses display_order 0 (img-1 large URL)
    const firstPhotoImg = screen.getByAltText(
      "Kaleva Demo Apartment — photo 1",
    );
    expect(firstPhotoImg).toHaveAttribute(
      "src",
      "https://example.com/1-large.webp",
    );

    // Property details section
    const detailsSection = screen.getByRole("region", {
      name: "Property details",
    });
    expect(within(detailsSection).getByText("€14.50 / m²")).toBeInTheDocument();
    expect(within(detailsSection).getByText("€740.00")).toBeInTheDocument();
    expect(within(detailsSection).getByText("2027-01-01")).toBeInTheDocument();
  });

  it("renders the not-found page when the listing API returns 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            { error: "Listing was not found.", code: "listing_not_found" },
            404,
          ),
        ),
      ),
    );

    renderDetailPage("/listings/missing-id");

    expect(
      await screen.findByRole("heading", { name: "This page does not exist" }),
    ).toBeInTheDocument();
    expect(screen.getByText("404")).toBeInTheDocument();
  });

  it("groups amenities by category in order and sends missing or unknown categories to Other", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage();

    const lifestyle = await screen.findByRole("region", { name: "Lifestyle" });
    const groupHeadings = within(lifestyle)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);

    // Empty groups (Outdoor, Safety) are hidden; order is Basics -> Kitchen -> Building -> Other
    expect(groupHeadings).toEqual(["Basics", "Kitchen", "Building", "Other"]);

    expect(within(lifestyle).getByText("WiFi")).toBeInTheDocument();
    expect(within(lifestyle).getByText("Dishwasher")).toBeInTheDocument();
    expect(within(lifestyle).getByText("Sauna")).toBeInTheDocument();
    expect(within(lifestyle).getByText("Cached Bike Rack")).toBeInTheDocument();
    expect(within(lifestyle).getByText("Roof Terrace")).toBeInTheDocument();
  });

  it("shows 4 campus rows in Schools ordered nearest first with the estimate note, and highlights the selected destination", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage("/listings/listing-1?destination=tamk-main");

    const schools = await screen.findByRole("region", { name: "Schools" });
    const table = await within(schools).findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1); // skip header row

    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent("City Centre Campus");
    expect(rows[0]).toHaveTextContent("0.45 km");
    expect(rows[1]).toHaveTextContent("Main Campus");
    expect(rows[1]).toHaveTextContent("1.96 km");
    expect(rows[1]).toHaveTextContent("25 min");
    expect(rows[1]).toHaveTextContent("8 min");
    expect(rows[1]).toHaveTextContent("11 min");
    expect(rows[1]).toHaveTextContent("9 min");
    expect(rows[1]).toHaveAttribute("data-highlighted", "true");
    expect(rows[2]).toHaveTextContent("Hervanta Campus");
    expect(rows[3]).toHaveTextContent("Mediapolis");

    expect(
      within(schools).getByText(
        "Estimated from straight-line distance and average speeds, not timetables.",
      ),
    ).toBeInTheDocument();

    const miniMap = screen.getByTestId("mini-map");
    expect(miniMap).toHaveAttribute("data-selected-housing", "listing-1");
    expect(miniMap).toHaveAttribute("data-selected-destination", "");
    expect(miniMap).toHaveTextContent("TAMK — Main Campus");
  });

  it("survives a failed commutes request and allows retrying", async () => {
    const user = userEvent.setup();
    let commuteAttempts = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          commuteAttempts += 1;
          if (commuteAttempts === 1) {
            return Promise.resolve(
              jsonResponse({ error: "Distance service down" }, 500),
            );
          }
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Kaleva Demo Apartment",
      }),
    ).toBeInTheDocument();

    const schools = screen.getByRole("region", { name: "Schools" });
    expect(
      await within(schools).findByText("Commute estimates are unavailable"),
    ).toBeInTheDocument();

    await user.click(within(schools).getByRole("button", { name: "Retry" }));
    expect(await within(schools).findByRole("table")).toBeInTheDocument();
  });

  it("excludes the current listing from similar homes and orders by closest total", async () => {
    const similarNear: HousingOption = {
      ...baseListing,
      id: "listing-2",
      name: "Kaleva Neighbor",
      total: 820,
    };
    const similarWider: HousingOption = {
      ...baseListing,
      id: "listing-3",
      name: "Tammela Flat",
      total: 790,
    };
    const tooCheap: HousingOption = {
      ...baseListing,
      id: "listing-cheap",
      name: "Too Cheap Room",
      total: 500,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        if (url.includes("bbox=")) {
          return Promise.resolve(
            pageResponse([baseListing, similarNear, tooCheap]),
          );
        }
        return Promise.resolve(
          pageResponse([baseListing, similarNear, similarWider]),
        );
      }),
    );

    renderDetailPage();

    const similarSection = await screen.findByRole("region", {
      name: "Similar homes",
    });
    expect(
      within(similarSection).getByText("Kaleva Neighbor"),
    ).toBeInTheDocument();
    expect(
      within(similarSection).getByText("Tammela Flat"),
    ).toBeInTheDocument();
    expect(
      within(similarSection).queryByText("Kaleva Demo Apartment"),
    ).not.toBeInTheDocument();
    expect(
      within(similarSection).queryByText("Too Cheap Room"),
    ).not.toBeInTheDocument();

    const links = within(similarSection).getAllByRole("link", {
      name: "View details",
    });
    expect(links[0]).toHaveAttribute("href", "/listings/listing-2");
    expect(links[1]).toHaveAttribute("href", "/listings/listing-3");
  });

  it("hides the Similar homes section when no similar listings exist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([baseListing]));
      }),
    );

    renderDetailPage();

    await screen.findByRole("heading", {
      level: 1,
      name: "Kaleva Demo Apartment",
    });
    expect(
      screen.queryByRole("region", { name: "Similar homes" }),
    ).not.toBeInTheDocument();
  });

  it("calls POST /api/messages/conversations with { listing_id } when clicking Ask the landlord and navigates to the thread", async () => {
    const user = userEvent.setup();
    let resolveInquiry!: (res: Response) => void;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/listings/listing-1") {
        return Promise.resolve(jsonResponse(baseListing));
      }
      if (url.startsWith("/api/distance")) {
        return Promise.resolve(
          jsonResponse({
            origin: { latitude: 61.495, longitude: 23.785 },
            distances: fourCommutes,
          }),
        );
      }
      if (url === "/api/messages/conversations" && init?.method === "POST") {
        return new Promise<Response>((resolve) => {
          resolveInquiry = resolve;
        });
      }
      return Promise.resolve(pageResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDetailPage();

    const button = await screen.findByRole("button", { name: "Ask the landlord" });
    await user.click(button);

    expect(
      screen.getByRole("button", { name: "Opening conversation…" }),
    ).toBeDisabled();

    const inquiryCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input) === "/api/messages/conversations" && init?.method === "POST",
    );
    expect(inquiryCall).toBeDefined();
    expect(JSON.parse(String(inquiryCall?.[1]?.body))).toEqual({
      listing_id: "listing-1",
    });

    resolveInquiry(
      jsonResponse(
        {
          id: "conv-42",
          recipient: { id: "owner-1", name: "Aino Virtanen" },
          listing_id: "listing-1",
          listing_name: "Kaleva Demo Apartment",
          last_message: null,
          updated_at: "2026-12-01T10:00:00Z",
          unread_count: 0,
        },
        201,
      ),
    );

    expect(await screen.findByText("Messages thread route")).toBeInTheDocument();
    expect(screen.getByTestId("route-pathname")).toHaveTextContent(
      "/messages/conv-42",
    );
    expect(screen.getByTestId("route-state")).toHaveTextContent(
      JSON.stringify({ focusComposer: true }),
    );
  });

  it("hides the inquiry action completely when the signed-in user owns the listing", async () => {
    const ownerSession: AuthSession = {
      ...session,
      user: { ...session.user, id: "owner-1" },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage("/listings/listing-1", ownerSession);

    await screen.findByRole("heading", {
      level: 1,
      name: "Kaleva Demo Apartment",
    });
    expect(
      screen.queryByRole("button", { name: "Ask the landlord" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Ask the landlord" }),
    ).not.toBeInTheDocument();
  });

  it("links guests to /login with the current listing URL in state", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse(baseListing));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage("/listings/listing-1?destination=tamk-main", null);

    const link = await screen.findByRole("link", { name: "Ask the landlord" });
    expect(link).toHaveAttribute("href", "/login");

    await user.click(link);
    expect(await screen.findByText("Login route")).toBeInTheDocument();
    expect(screen.getByTestId("route-state")).toHaveTextContent(
      JSON.stringify({ from: "/listings/listing-1?destination=tamk-main" }),
    );
  });

  it("shows unavailable message when listing has no linked landlord", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/listings/listing-1") {
          return Promise.resolve(jsonResponse({ ...baseListing, owner: null }));
        }
        if (url.startsWith("/api/distance")) {
          return Promise.resolve(
            jsonResponse({
              origin: { latitude: 61.495, longitude: 23.785 },
              distances: fourCommutes,
            }),
          );
        }
        return Promise.resolve(pageResponse([]));
      }),
    );

    renderDetailPage();

    expect(
      await screen.findByText(
        "No landlord is linked to this listing. Messaging is unavailable.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ask the landlord" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    {
      code: "self_inquiry",
      status: 400,
      error: "Choose another user to message.",
    },
    {
      code: "recipient_mismatch",
      status: 400,
      error: "This recipient does not manage the listing.",
    },
    {
      code: "listing_owner_missing",
      status: 409,
      error: "This listing has no owner.",
    },
  ])(
    "shows backend $code error in an alert without navigating",
    async ({ code, status, error }) => {
      const user = userEvent.setup();
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url === "/api/listings/listing-1") {
            return Promise.resolve(jsonResponse(baseListing));
          }
          if (url.startsWith("/api/distance")) {
            return Promise.resolve(
              jsonResponse({
                origin: { latitude: 61.495, longitude: 23.785 },
                distances: fourCommutes,
              }),
            );
          }
          if (url === "/api/messages/conversations" && init?.method === "POST") {
            return Promise.resolve(jsonResponse({ error, code }, status));
          }
          return Promise.resolve(pageResponse([]));
        }),
      );

      renderDetailPage();

      await user.click(
        await screen.findByRole("button", { name: "Ask the landlord" }),
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveClass("listing-inquiry-error");
      expect(alert).toHaveTextContent(error);
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Ask the landlord" }),
        ).toBeEnabled(),
      );
    },
  );
});
