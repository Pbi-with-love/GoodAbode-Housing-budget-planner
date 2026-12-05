import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import type {
  HousingImage,
  HousingOption,
  ListingAction,
  ListingStatus,
  ListingStats,
} from "../lib/housing";
import LandlordListingCard, {
  type LandlordListingCardProps,
} from "./LandlordListingCard";

vi.mock("../services/housingService", () => ({
  uploadListingPhoto: vi.fn(),
  deleteListingPhoto: vi.fn(),
  reorderListingPhotos: vi.fn(),
}));

const mockSession: AuthSession = {
  user: {
    id: "landlord-1",
    name: "Aino Landlord",
    email: "aino@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "landlord",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

const imageA: HousingImage = {
  id: "img-a",
  urls: {
    thumb: "https://example.com/a-thumb.webp",
    medium: "https://example.com/a-medium.webp",
    large: "https://example.com/a-large.webp",
  },
  width: 1600,
  height: 1200,
  display_order: 1,
};

const imageCover: HousingImage = {
  id: "img-cover",
  urls: {
    thumb: "https://example.com/cover-thumb.webp",
    medium: "https://example.com/cover-medium.webp",
    large: "https://example.com/cover-large.webp",
  },
  width: 1600,
  height: 1200,
  display_order: 0,
};

const baseListing: HousingOption = {
  id: "listing-1",
  location: {
    id: "loc-1",
    address: "Insinöörinkatu 23",
    city: "Tampere",
    postal_code: "33720",
    country: "Finland",
    latitude: 61.45,
    longitude: 23.86,
  },
  name: "Hervanta Shared Home",
  rent: 585,
  utilities: 60,
  internet: 40,
  bedrooms: 3,
  bathrooms: 2,
  size_m2: 72,
  housing_type: "shared_apartment",
  description: "Bright shared flat near campus.",
  images: [imageA, imageCover],
  amenities: [{ id: "am-1", name: "Sauna" }],
  total: 685,
  budget_status: "within",
  owner: {
    id: "landlord-1",
    name: "Aino Landlord",
    avatar_url: null,
    listing_count: 3,
  },
  status: "published",
  deposit: 585,
  available_from: "2027-01-01",
  published_at: "2026-12-03T10:00:00Z",
  created_at: "2026-11-28T09:00:00Z",
  updated_at: "2026-12-02T14:30:00Z",
};

const ALLOWED_BY_STATUS: Record<ListingStatus, ListingAction[]> = {
  draft: ["publish", "archive"],
  published: ["mark-rented", "archive"],
  rented: ["publish", "archive"],
  archived: [],
};

function renderCard(overrides: Partial<LandlordListingCardProps> = {}) {
  const option = overrides.option ?? baseListing;
  const status = option.status ?? "published";
  const props: LandlordListingCardProps = {
    option,
    session: mockSession,
    canManage: true,
    allowedActions: ALLOWED_BY_STATUS[status],
    onTransition: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onPhotosChanged: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  const result = render(
    <MemoryRouter>
      <LandlordListingCard {...props} />
    </MemoryRouter>,
  );

  return { ...result, props };
}

describe("LandlordListingCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders title, sorted cover photo with count, pricing breakdown, address, facts, and published dates", () => {
    renderCard();

    expect(
      screen.getByRole("heading", { level: 3, name: "Hervanta Shared Home" }),
    ).toBeInTheDocument();

    const coverImg = screen.getByAltText("Hervanta Shared Home cover photo");
    expect(coverImg).toHaveAttribute("src", imageCover.urls.medium);
    expect(coverImg).toHaveAttribute("loading", "lazy");
    expect(screen.getByLabelText("2 photos")).toHaveTextContent("2");

    expect(screen.getByText("€685 / month")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Rent €585 · Utilities €60 · Internet €40",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Insinöörinkatu 23, Tampere")).toBeInTheDocument();
    expect(
      screen.getByText("3 bd · 2 ba · 72 m² · Shared apartment / room"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Available from 1 Jan 2027 · Live since 3 Dec 2026"),
    ).toBeInTheDocument();
  });

  it("labels zero-bedroom homes as Studio without repeating the studio type", () => {
    renderCard({ option: { ...baseListing, bedrooms: 0, bathrooms: 1, size_m2: 28, housing_type: "studio", total: 1115 } });
    expect(screen.getByText("Studio · 1 ba · 28 m²")).toBeInTheDocument();
    expect(screen.getByText("€1,115 / month")).toBeInTheDocument();
  });

  it("renders Last edited instead of Live since for drafts and handles missing address", () => {
    renderCard({
      option: {
        ...baseListing,
        status: "draft",
        published_at: null,
        location: { ...baseListing.location, address: "" },
      },
    });

    expect(screen.getByText("Address missing")).toBeInTheDocument();
    expect(
      screen.getByText("Available from 1 Jan 2027 · Last edited 2 Dec 2026"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Live since/)).not.toBeInTheDocument();
  });

  it.each<[ListingStatus, string]>([
    ["draft", "Draft"],
    ["published", "Published"],
    ["rented", "Rented"],
    ["archived", "Archived"],
  ])("renders status pill with text and aria-hidden SVG icon for %s", (status, label) => {
    const { container } = renderCard({
      option: { ...baseListing, status },
    });

    const pill = container.querySelector(`.landlord-card__status--${status}`);
    expect(pill).not.toBeNull();
    expect(pill).toHaveTextContent(label);
    const svg = pill?.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
  });

  it("shows Add photos placeholder and disables Publish with visible reason when images are empty", () => {
    renderCard({
      option: {
        ...baseListing,
        status: "draft",
        images: [],
      },
    });

    expect(
      screen.getByRole("button", { name: /Add photos/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Required to publish")).toBeInTheDocument();

    const publishButton = screen.getByRole("button", { name: "Publish" });
    expect(publishButton).toBeDisabled();

    const describedById = publishButton.getAttribute("aria-describedby");
    expect(describedById).toBeTruthy();
    const hint = document.getElementById(describedById!);
    expect(hint).toHaveTextContent("Add at least 1 photo to publish.");
  });

  it("allows Publish when photos exist even if other readiness checks are missing", async () => {
    const user = userEvent.setup();
    const { props } = renderCard({
      option: {
        ...baseListing,
        status: "draft",
        deposit: null,
        available_from: null,
        amenities: [],
      },
    });

    expect(screen.getByText("Ready 5/8")).toBeInTheDocument();
    expect(
      screen.getByText("Missing: available from, deposit, amenities"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Add at least 1 photo to publish."),
    ).not.toBeInTheDocument();

    const publishButton = screen.getByRole("button", { name: "Publish" });
    expect(publishButton).toBeEnabled();

    await user.click(publishButton);
    expect(props.onTransition).toHaveBeenCalledWith("listing-1", "publish");
  });

  it("shows Ready 8/8 with progressbar and no missing items when complete", () => {
    renderCard();

    expect(screen.getByText("Ready 8/8")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", {
      name: "Listing readiness: 8 of 8",
    });
    expect(bar).toHaveAttribute("aria-valuenow", "8");
    expect(bar).toHaveAttribute("aria-valuemax", "8");
    expect(screen.queryByText(/^Missing:/)).not.toBeInTheDocument();
  });

  it("renders interest stats with unread link to /messages when stats are provided", () => {
    const stats: ListingStats = {
      listing_id: "listing-1",
      saves: 4,
      enquiries: 2,
      unread_enquiries: 1,
    };

    renderCard({ stats });

    expect(screen.getByText("4 saves")).toBeInTheDocument();
    expect(screen.getByText("2 enquiries")).toBeInTheDocument();
    const unreadLink = screen.getByRole("link", { name: "1 unread" });
    expect(unreadLink).toHaveAttribute("href", "/messages");
  });

  it("uses singular labels and omits unread link when unread_enquiries is 0", () => {
    renderCard({
      stats: {
        listing_id: "listing-1",
        saves: 1,
        enquiries: 1,
        unread_enquiries: 0,
      },
    });

    expect(screen.getByText("1 save")).toBeInTheDocument();
    expect(screen.getByText("1 enquiry")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /unread/i })).not.toBeInTheDocument();
  });

  it("hides interest stats row completely when stats is null or undefined", () => {
    const { container, rerender } = renderCard({ stats: undefined });
    expect(container.querySelector(".landlord-card__stats")).toBeNull();

    rerender(
      <MemoryRouter>
        <LandlordListingCard
          option={baseListing}
          session={mockSession}
          canManage={true}
          allowedActions={ALLOWED_BY_STATUS.published}
          stats={null}
          onTransition={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onPhotosChanged={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>,
    );
    expect(container.querySelector(".landlord-card__stats")).toBeNull();
  });

  it.each<[ListingStatus, string]>([
    ["draft", "Publish"],
    ["published", "Edit"],
    ["rented", "Edit"],
    ["archived", "Edit"],
  ])(
    "renders exactly one primary terracotta button (%s -> %s)",
    (status, expectedPrimaryLabel) => {
      const { container } = renderCard({
        option: { ...baseListing, status },
      });

      const primaryButtons = container.querySelectorAll(
        ".landlord-card__btn--primary",
      );
      expect(primaryButtons).toHaveLength(1);
      expect(primaryButtons[0]).toHaveTextContent(expectedPrimaryLabel);
    },
  );

  it("renders status-allowed actions and overflow menu items across statuses", async () => {
    const user = userEvent.setup();

    // Published: Edit + Mark rented + Photos + overflow(Archive, Delete)
    const published = renderCard({
      option: { ...baseListing, status: "published" },
    });
    await user.click(screen.getByRole("button", { name: "Mark rented" }));
    expect(published.props.onTransition).toHaveBeenCalledWith(
      "listing-1",
      "mark-rented",
    );
    await user.click(
      screen.getByRole("button", {
        name: "More actions for Hervanta Shared Home",
      }),
    );
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Archive" })).toBeInTheDocument();
    const deleteItem = within(menu).getByRole("menuitem", { name: "Delete" });
    expect(deleteItem).toHaveClass("overflow-menu__item--danger");
    await user.click(within(menu).getByRole("menuitem", { name: "Archive" }));
    expect(published.props.onTransition).toHaveBeenCalledWith(
      "listing-1",
      "archive",
    );
    published.unmount();

    // Rented: Edit + Publish + overflow(Archive, Delete)
    const rented = renderCard({
      option: { ...baseListing, status: "rented" },
    });
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "More actions for Hervanta Shared Home",
      }),
    );
    expect(screen.getByRole("menuitem", { name: "Archive" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(rented.props.onDelete).toHaveBeenCalledWith("listing-1");
    rented.unmount();

    // Archived: Edit + overflow(Delete only, no Archive)
    renderCard({
      option: { ...baseListing, status: "archived" },
    });
    expect(
      screen.queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Mark rented" }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "More actions for Hervanta Shared Home",
      }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Archive" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("opens ListingPhotos drawer when clicking Add photos placeholder or Photos (n) button", async () => {
    const user = userEvent.setup();
    renderCard({
      option: { ...baseListing, status: "draft", images: [] },
    });

    expect(
      screen.queryByLabelText("Add photo to Hervanta Shared Home"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Add photos/i }));

    const fileInput = screen.getByLabelText("Add photo to Hervanta Shared Home");
    expect(fileInput).toBeInTheDocument();
    const details = fileInput.closest("details");
    expect(details).toHaveAttribute("open");

    const photosToggle = screen.getByRole("button", { name: "Photos (0)" });
    const controlsId = photosToggle.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).toBeInTheDocument();
    expect(photosToggle).toHaveAttribute("aria-expanded", "true");

    await user.click(photosToggle);
    expect(photosToggle).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById(controlsId!)).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Add photo to Hervanta Shared Home"),
    ).not.toBeInTheDocument();

    await user.click(photosToggle);
    expect(photosToggle).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByLabelText("Add photo to Hervanta Shared Home"),
    ).toBeInTheDocument();

    // Closing via the <details> summary restores keyboard focus to Photos (0).
    await user.click(screen.getByText("Photos (0)", { selector: "summary" }));
    expect(photosToggle).toHaveAttribute("aria-expanded", "false");
    expect(photosToggle).toHaveFocus();
  });

  it("shows Owner line only when showOwner is true", () => {
    const first = renderCard({ showOwner: false });
    expect(screen.queryByText(/Owner:/)).not.toBeInTheDocument();
    first.unmount();

    const second = renderCard({ showOwner: true });
    expect(screen.getByText("Owner: Aino Landlord")).toBeInTheDocument();
    second.unmount();

    renderCard({
      showOwner: true,
      option: { ...baseListing, owner: null },
    });
    expect(screen.getByText("Owner: Unassigned")).toBeInTheDocument();
  });

  it("renders inline error alert and marks card aria-busy when busy", () => {
    const { container } = renderCard({
      busy: true,
      errorMessage: "Add at least one image before publishing.",
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Add at least one image before publishing.",
    );
    expect(container.querySelector("article")).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  it("hides management actions when canManage is false", () => {
    renderCard({
      canManage: false,
      option: { ...baseListing, images: [] },
    });

    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Add photos/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Add photos")).toBeInTheDocument();
  });
});
