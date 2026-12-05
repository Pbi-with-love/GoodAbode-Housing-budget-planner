import { createRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import type { HousingImage, HousingOption } from "../lib/housing";
import {
  startConversation,
  type Conversation,
} from "../services/messagingService";
import HomeListingCard, {
  type HomeListingCardProps,
} from "./HomeListingCard";

vi.mock("../services/messagingService", () => ({
  startConversation: vi.fn(),
}));

const mockedStartConversation = vi.mocked(startConversation);

function localDateOffsetIso(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeImage(
  index: number,
  overrides: Partial<HousingImage> = {},
): HousingImage {
  return {
    id: `img-${index}`,
    urls: {
      thumb: `https://cdn.example.com/photo-${index}-320.webp`,
      medium: `https://cdn.example.com/photo-${index}-1024.webp`,
      large: `https://cdn.example.com/photo-${index}-1920.webp`,
    },
    width: 1200,
    height: 900,
    display_order: index,
    ...overrides,
  };
}

function makeOption(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: "listing-1",
    location: {
      id: "loc-1",
      address: "Hämeenkatu 12",
      city: "Tampere",
      postal_code: "33100",
      country: "Finland",
      latitude: 61.4978,
      longitude: 23.761,
    },
    name: "Hämeenkatu 12 B",
    rent: 890,
    utilities: 150,
    internet: 75,
    bedrooms: 0,
    bathrooms: 1,
    size_m2: 32,
    housing_type: "studio",
    description: "Bright studio in central Tampere.",
    images: [makeImage(1)],
    amenities: [],
    total: 1115,
    budget_status: "no_budget",
    owner: {
      id: "landlord-1",
      name: "Maria K.",
      avatar_url: null,
      listing_count: 3,
    },
    deposit: 900,
    available_from: null,
    ...overrides,
  };
}

function makeSession(userId = "tenant-1"): AuthSession {
  return {
    user: {
      id: userId,
      name: "Test User",
      email: "user@example.com",
      created_at: "2026-01-01T00:00:00Z",
      role: "tenant",
    },
    access_token: "token-123",
    token_type: "Bearer",
    expires_at: "2027-01-01T00:00:00Z",
  };
}

function LocationProbe({ testId }: { testId: string }) {
  const location = useLocation();
  return (
    <div data-testid={testId}>
      {JSON.stringify({
        pathname: location.pathname,
        search: location.search,
        state: location.state,
      })}
    </div>
  );
}

function renderCard(
  props: HomeListingCardProps,
  {
    session = null,
    initialEntry = "/homes?sort=price_asc",
  }: { session?: AuthSession | null; initialEntry?: string } = {},
) {
  const authValue: AuthContextValue = {
    session,
    user: session?.user ?? null,
    isAuthenticated: session !== null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/homes" element={<HomeListingCard {...props} />} />
          <Route path="/login" element={<LocationProbe testId="login-route" />} />
          <Route
            path="/messages/:id"
            element={<LocationProbe testId="messages-route" />}
          />
          <Route
            path="/housing"
            element={<LocationProbe testId="housing-route" />}
          />
          <Route
            path="/listings/:id"
            element={<LocationProbe testId="listing-route" />}
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("HomeListingCard", () => {
  beforeEach(() => {
    mockedStartConversation.mockReset();
  });

  it("renders total price, cost breakdown, address, and only one link to listing details", () => {
    const titleRef = createRef<HTMLAnchorElement>();
    const option = makeOption();

    renderCard({ option, titleLinkRef: titleRef });

    expect(screen.getByText("€1,115")).toBeInTheDocument();
    expect(screen.getByText("/ month")).toBeInTheDocument();
    expect(
      screen.getByText("Rent €890 + utilities €150 + net €75"),
    ).toBeInTheDocument();
    expect(screen.getByText("Hämeenkatu 12, Tampere")).toBeInTheDocument();

    const heading = screen.getByRole("heading", {
      level: 3,
      name: "Hämeenkatu 12 B",
    });
    const titleLink = screen.getByRole("link", { name: "Hämeenkatu 12 B" });
    expect(heading).toContainElement(titleLink);
    expect(titleLink).toHaveAttribute("href", "/listings/listing-1");
    expect(titleRef.current).toBe(titleLink);

    const detailLinks = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === "/listings/listing-1");
    expect(detailLinks).toHaveLength(1);
  });

  it('renders "Studio" in facts for 0 bedrooms and "2 bd" when bedrooms > 0', () => {
    const { unmount } = renderCard({
      option: makeOption({ bedrooms: 0, bathrooms: 1, size_m2: 32 }),
    });
    expect(screen.getByText("Studio · 1 ba · 32 m²")).toBeInTheDocument();
    unmount();

    renderCard({
      option: makeOption({
        bedrooms: 2,
        bathrooms: 1,
        size_m2: 58,
        housing_type: "private_apartment",
      }),
    });
    expect(screen.getByText("2 bd · 1 ba · 58 m²")).toBeInTheDocument();
  });

  it("renders the housing type chip with its human-readable label", () => {
    const { unmount } = renderCard({
      option: makeOption({ housing_type: "studio" }),
    });
    const studioChip = screen.getByText("Studio", {
      selector: ".home-card__chip--studio",
    });
    expect(studioChip).toBeInTheDocument();
    unmount();

    renderCard({
      option: makeOption({ housing_type: "private_apartment" }),
    });
    const privateChip = screen.getByText("Private apartment", {
      selector: ".home-card__chip--private_apartment",
    });
    expect(privateChip).toBeInTheDocument();
  });

  it('shows "No deposit" only when deposit === 0 and prioritizes it over "Sauna"', () => {
    const { unmount } = renderCard({
      option: makeOption({
        deposit: 0,
        amenities: [{ id: "am-1", name: "Sauna" }],
      }),
    });
    expect(screen.getByText("No deposit")).toBeInTheDocument();
    expect(screen.queryByText("Sauna")).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountSauna } = renderCard({
      option: makeOption({
        deposit: 750,
        amenities: [{ id: "am-1", name: " sauna " }],
      }),
    });
    expect(screen.queryByText("No deposit")).not.toBeInTheDocument();
    expect(screen.getByText("Sauna")).toBeInTheDocument();
    unmountSauna();

    renderCard({
      option: makeOption({ deposit: null, amenities: [] }),
    });
    expect(screen.queryByText("No deposit")).not.toBeInTheDocument();
    expect(screen.queryByText("Sauna")).not.toBeInTheDocument();
  });

  it('renders "Available now" when available_from <= today, "From …" when future, and neither when null', () => {
    const pastDate = localDateOffsetIso(-10);
    const { unmount: unmountPast } = renderCard({
      option: makeOption({ available_from: pastDate }),
    });
    expect(screen.getByText("Available now")).toBeInTheDocument();
    expect(screen.queryByText(/From /)).not.toBeInTheDocument();
    unmountPast();

    const todayDate = localDateOffsetIso(0);
    const { unmount: unmountToday } = renderCard({
      option: makeOption({ available_from: todayDate }),
    });
    expect(screen.getByText("Available now")).toBeInTheDocument();
    expect(screen.queryByText(/From /)).not.toBeInTheDocument();
    unmountToday();

    const { unmount: unmountFuture } = renderCard({
      option: makeOption({ available_from: "2099-01-01" }),
    });
    expect(screen.queryByText("Available now")).not.toBeInTheDocument();
    expect(
      screen.getByText("Studio · 1 ba · 32 m² · From 1 Jan 2099"),
    ).toBeInTheDocument();
    unmountFuture();

    renderCard({ option: makeOption({ available_from: null }) });
    expect(screen.queryByText("Available now")).not.toBeInTheDocument();
    expect(screen.queryByText(/From /)).not.toBeInTheDocument();
  });

  it("shows photo count pill only when there are 2 or more images", () => {
    const { unmount: unmountSix } = renderCard({
      option: makeOption({
        images: [
          makeImage(2),
          makeImage(1),
          makeImage(3),
          makeImage(4),
          makeImage(5),
          makeImage(6),
        ],
      }),
    });
    const pill = screen.getByLabelText("6 photos");
    expect(pill).toHaveTextContent("6");
    // Picks lowest display_order (1) as cover image
    const img = screen.getByRole("img", { name: "Hämeenkatu 12 B" });
    expect(img).toHaveAttribute(
      "src",
      "https://cdn.example.com/photo-1-1024.webp",
    );
    expect(img).toHaveAttribute(
      "srcset",
      "https://cdn.example.com/photo-1-320.webp 320w, https://cdn.example.com/photo-1-1024.webp 1024w",
    );
    expect(img).toHaveAttribute("decoding", "async");
    unmountSix();

    const { unmount: unmountOne } = renderCard({
      option: makeOption({ images: [makeImage(1)] }),
    });
    expect(screen.queryByLabelText(/photos$/i)).not.toBeInTheDocument();
    unmountOne();

    renderCard({ option: makeOption({ images: [] }) });
    expect(screen.queryByLabelText(/photos$/i)).not.toBeInTheDocument();
  });

  it("renders a placeholder when images are missing or when the cover image fails to load", () => {
    const { container, unmount } = renderCard({
      option: makeOption({ images: [] }),
    });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      container.querySelector(".home-card__placeholder"),
    ).toBeInTheDocument();
    unmount();

    const { container: brokenContainer } = renderCard({
      option: makeOption({ images: [makeImage(1)] }),
    });
    const img = screen.getByRole("img", { name: "Hämeenkatu 12 B" });
    fireEvent.error(img);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      brokenContainer.querySelector(".home-card__placeholder"),
    ).toBeInTheDocument();
  });

  it("applies loading and fetchPriority attributes based on priority prop", () => {
    const { unmount: unmountHigh } = renderCard({
      option: makeOption(),
      priority: "high",
    });
    const highImg = screen.getByRole("img", { name: "Hämeenkatu 12 B" });
    expect(highImg).toHaveAttribute("loading", "eager");
    expect(highImg).toHaveAttribute("fetchpriority", "high");
    unmountHigh();

    const { unmount: unmountEager } = renderCard({
      option: makeOption(),
      priority: "eager",
    });
    const eagerImg = screen.getByRole("img", { name: "Hämeenkatu 12 B" });
    expect(eagerImg).toHaveAttribute("loading", "eager");
    expect(eagerImg).not.toHaveAttribute("fetchpriority");
    unmountEager();

    renderCard({ option: makeOption() });
    const lazyImg = screen.getByRole("img", { name: "Hämeenkatu 12 B" });
    expect(lazyImg).toHaveAttribute("loading", "lazy");
    expect(lazyImg).not.toHaveAttribute("fetchpriority");
  });

  it('shows budget badge for "within" and "over" and omits it for "no_budget"', () => {
    const { unmount: unmountWithin } = renderCard({
      option: makeOption({ budget_status: "within" }),
    });
    expect(screen.getByText("Within budget")).toBeInTheDocument();
    expect(screen.queryByText("Over budget")).not.toBeInTheDocument();
    unmountWithin();

    const { unmount: unmountOver } = renderCard({
      option: makeOption({ budget_status: "over" }),
    });
    expect(screen.getByText("Over budget")).toBeInTheDocument();
    expect(screen.queryByText("Within budget")).not.toBeInTheDocument();
    unmountOver();

    renderCard({ option: makeOption({ budget_status: "no_budget" }) });
    expect(screen.queryByText("Within budget")).not.toBeInTheDocument();
    expect(screen.queryByText("Over budget")).not.toBeInTheDocument();
  });

  it("shows landlord name when owner is present and omits it when owner is null", () => {
    const { unmount } = renderCard({
      option: makeOption({
        owner: {
          id: "landlord-1",
          name: "Maria K.",
          avatar_url: null,
          listing_count: 2,
        },
      }),
    });
    expect(screen.getByText("Listed by Maria K.")).toBeInTheDocument();
    unmount();

    renderCard({ option: makeOption({ owner: null }) });
    expect(screen.queryByText(/Listed by/)).not.toBeInTheDocument();
  });

  describe("contact matrix", () => {
    it('shows "No landlord linked" with no contact control when owner is null', () => {
      renderCard(
        { option: makeOption({ owner: null }) },
        { session: makeSession("tenant-1") },
      );

      expect(screen.getByText(/No landlord linked/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /message the landlord/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /message the landlord/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Manage" }),
      ).not.toBeInTheDocument();
    });

    it("links signed-out visitors to /login preserving location.pathname + search in state.from", async () => {
      const user = userEvent.setup();
      renderCard(
        { option: makeOption() },
        { session: null, initialEntry: "/homes?sort=price_asc" },
      );

      const contactLink = screen.getByRole("link", {
        name: "Message the landlord of Hämeenkatu 12 B",
      });
      expect(contactLink).toHaveAttribute("href", "/login");
      expect(contactLink).toHaveTextContent("Message landlord");

      await user.click(contactLink);

      const probe = await screen.findByTestId("login-route");
      expect(JSON.parse(probe.textContent ?? "{}")).toEqual({
        pathname: "/login",
        search: "",
        state: { from: "/homes?sort=price_asc" },
      });
    });

    it('shows "Your listing" badge and "Manage" link with no contact control for own listings', () => {
      renderCard(
        {
          option: makeOption({
            owner: {
              id: "owner-42",
              name: "Maria K.",
              avatar_url: null,
              listing_count: 1,
            },
          }),
        },
        { session: makeSession("owner-42") },
      );

      expect(screen.getByText("Your listing")).toBeInTheDocument();
      const manageLink = screen.getByRole("link", { name: "Manage" });
      expect(manageLink).toHaveAttribute("href", "/housing");
      expect(
        screen.queryByRole("button", { name: /message the landlord/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /message the landlord/i }),
      ).not.toBeInTheDocument();
    });

    it("starts a conversation, shows pending state, and navigates with focusComposer for another landlord's listing", async () => {
      const user = userEvent.setup();
      const session = makeSession("tenant-1");

      let resolveConversation!: (value: Conversation) => void;
      const pendingPromise = new Promise<Conversation>((resolve) => {
        resolveConversation = resolve;
      });
      mockedStartConversation.mockReturnValueOnce(pendingPromise);

      renderCard({ option: makeOption({ id: "listing-99" }) }, { session });

      const button = screen.getByRole("button", {
        name: "Message the landlord of Hämeenkatu 12 B",
      });
      expect(button).toHaveTextContent("Message landlord");

      await user.click(button);

      expect(mockedStartConversation).toHaveBeenCalledTimes(1);
      expect(mockedStartConversation).toHaveBeenCalledWith(session, {
        listing_id: "listing-99",
      });
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent("Opening…");

      resolveConversation({
        id: "conv-77",
        recipient: { id: "landlord-1", name: "Maria K." },
        listing_id: "listing-99",
        listing_name: "Hämeenkatu 12 B",
        last_message: null,
        updated_at: "2026-12-05T12:00:00Z",
        unread_count: 0,
      });

      const probe = await screen.findByTestId("messages-route");
      expect(JSON.parse(probe.textContent ?? "{}")).toEqual({
        pathname: "/messages/conv-77",
        search: "",
        state: { focusComposer: true },
      });
    });

    it("shows an alert error and keeps the card intact if starting a conversation fails", async () => {
      const user = userEvent.setup();
      const session = makeSession("tenant-1");
      mockedStartConversation.mockRejectedValueOnce(
        new Error("Could not reach messaging service."),
      );

      renderCard({ option: makeOption() }, { session });

      const button = screen.getByRole("button", {
        name: "Message the landlord of Hämeenkatu 12 B",
      });
      await user.click(button);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not reach messaging service.");
      await waitFor(() => {
        expect(button).toBeEnabled();
      });
      expect(button).toHaveTextContent("Message landlord");
      expect(
        screen.getByRole("heading", { level: 3, name: "Hämeenkatu 12 B" }),
      ).toBeInTheDocument();
    });
  });
});
