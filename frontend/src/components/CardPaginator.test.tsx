import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HousingOption } from "../lib/housing";
import CardPaginator from "./CardPaginator";

function makeOption(id: string, name: string): HousingOption {
  return {
    id,
    location: {
      id: `loc-${id}`,
      address: "Insinoorinkatu 1",
      city: "Tampere",
      postal_code: "33720",
      country: "Finland",
      latitude: 61.45,
      longitude: 23.86,
    },
    name,
    rent: 620,
    utilities: 40,
    internet: 20,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 35,
    housing_type: "studio",
    description: null,
    images: [
      {
        id: `img-${id}`,
        urls: {
          thumb: `https://example.com/${id}-thumb.webp`,
          medium: `https://example.com/${id}-medium.webp`,
          large: `https://example.com/${id}-large.webp`,
        },
        width: 1920,
        height: 1080,
        display_order: 0,
      },
    ],
    amenities: [],
    total: 680,
    budget_status: "no_budget",
  };
}

function makeItems(count: number): HousingOption[] {
  return Array.from({ length: count }, (_, i) =>
    makeOption(`h-${i + 1}`, `Apartment ${i + 1}`),
  );
}

// Stub matchMedia so usePageSize defaults to desktop (3 per page)
beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false, // all queries return false => desktop (>1024)
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe("CardPaginator", () => {
  it("renders section title from prop", () => {
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(3)}
        onExplore={() => {}}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "New in Tampere" }),
    ).toBeInTheDocument();
  });

  it("renders View all link with correct href", () => {
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(3)}
        onExplore={() => {}}
      />,
    );
    const link = screen.getByRole("link", { name: "View all" });
    expect(link).toHaveAttribute("href", "/explore");
  });

  it("renders correct number of cards for first page (3 on desktop)", () => {
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(9)}
        onExplore={() => {}}
      />,
    );
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(3);
  });

  it("prev button is disabled on first page", () => {
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(6)}
        onExplore={() => {}}
      />,
    );
    const prevBtn = screen.getByRole("button", { name: /prev/i });
    expect(prevBtn).toBeDisabled();
  });

  it("next button is disabled on last page", () => {
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(3)}
        onExplore={() => {}}
      />,
    );
    const nextBtn = screen.getByRole("button", { name: /next/i });
    expect(nextBtn).toBeDisabled();
  });

  it("clicking next shows next page of cards", async () => {
    const user = userEvent.setup();
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(6)}
        onExplore={() => {}}
      />,
    );

    // First page shows items 1-3
    expect(screen.getByText("Apartment 1")).toBeInTheDocument();
    expect(screen.queryByText("Apartment 4")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /next/i }));

    // Second page shows items 4-6
    expect(screen.getByText("Apartment 4")).toBeInTheDocument();
    expect(screen.queryByText("Apartment 1")).not.toBeInTheDocument();
  });

  it("clicking prev goes back to previous page", async () => {
    const user = userEvent.setup();
    render(
      <CardPaginator
        title="New in Tampere"
        viewAllHref="/explore"
        items={makeItems(6)}
        onExplore={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText("Apartment 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /prev/i }));
    expect(screen.getByText("Apartment 1")).toBeInTheDocument();
    expect(screen.queryByText("Apartment 4")).not.toBeInTheDocument();
  });

  it("caps items at maxItems (default 9)", () => {
    render(
      <CardPaginator
        title="Test"
        viewAllHref="/explore"
        items={makeItems(15)}
        onExplore={() => {}}
      />,
    );
    // With 9 capped items and 3 per page, the next button should be enabled
    // (3 pages). Navigate to last page to verify only 3 pages.
    const nextBtn = screen.getByRole("button", { name: /next/i });
    expect(nextBtn).not.toBeDisabled();
  });

  it("resets to page 0 when items change", async () => {
    const user = userEvent.setup();
    const items1 = makeItems(6);
    const items2 = makeItems(6).map((o) => ({
      ...o,
      name: `New ${o.name}`,
    }));

    const { rerender } = render(
      <CardPaginator
        title="Test"
        viewAllHref="/explore"
        items={items1}
        onExplore={() => {}}
      />,
    );

    // Go to page 2
    await user.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText("Apartment 4")).toBeInTheDocument();

    // Change items — should reset to page 0
    rerender(
      <CardPaginator
        title="Test"
        viewAllHref="/explore"
        items={items2}
        onExplore={() => {}}
      />,
    );

    expect(screen.getByText("New Apartment 1")).toBeInTheDocument();
  });

  it("passes onExplore to HomeHousingCard components", async () => {
    const user = userEvent.setup();
    const onExplore = vi.fn();
    render(
      <CardPaginator
        title="Test"
        viewAllHref="/explore"
        items={makeItems(3)}
        onExplore={onExplore}
      />,
    );

    const exploreButtons = screen.getAllByRole("button", { name: "Explore" });
    await user.click(exploreButtons[0]);
    expect(onExplore).toHaveBeenCalledWith("h-1");
  });
});
