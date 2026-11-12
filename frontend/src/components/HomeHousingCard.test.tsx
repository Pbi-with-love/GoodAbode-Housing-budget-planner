import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { HousingOption } from "../lib/housing";
import HomeHousingCard from "./HomeHousingCard";

const baseOption: HousingOption = {
  id: "housing-1",
  location: {
    id: "location-1",
    address: "Insinoorinkatu 1",
    city: "Tampere",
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
  description: "Cozy studio",
  images: [
    {
      id: "image-1",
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
  amenities: [{ id: "amenity-1", name: "Balcony" }],
  total: 680,
  budget_status: "within",
  remaining: 220,
};

describe("HomeHousingCard", () => {
  it("renders total formatted with money()", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.getByText("€680.00")).toBeInTheDocument();
    expect(screen.getByText("/ month")).toBeInTheDocument();
  });

  it("renders bed/bath/m² facts line", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.getByText("1 bd · 1 ba · 35 m²")).toBeInTheDocument();
  });

  it("renders name and address", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.getByText("Hervanta apartment")).toBeInTheDocument();
    expect(
      screen.getByText("Insinoorinkatu 1, Tampere"),
    ).toBeInTheDocument();
  });

  it("renders image with lazy loading and correct attributes", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    const img = screen.getByRole("img");
    expect(img).toHaveAttribute("src", "https://example.com/1-medium.webp");
    expect(img).toHaveAttribute("loading", "lazy");
  });

  it("renders housing type badge", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.getByText("Studio")).toBeInTheDocument();
  });

  it("renders Within budget badge when status is within", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.getByText("Within budget")).toBeInTheDocument();
  });

  it("renders Over budget badge when status is over", () => {
    const overOption: HousingOption = {
      ...baseOption,
      budget_status: "over",
      remaining: undefined,
      over_by: 50,
    };
    render(<HomeHousingCard option={overOption} onExplore={() => {}} />);
    expect(screen.getByText("Over budget")).toBeInTheDocument();
  });

  it("does not render budget badge when status is no_budget", () => {
    const noBudgetOption: HousingOption = {
      ...baseOption,
      budget_status: "no_budget",
      remaining: undefined,
    };
    render(
      <HomeHousingCard option={noBudgetOption} onExplore={() => {}} />,
    );
    expect(screen.queryByText("Within budget")).not.toBeInTheDocument();
    expect(screen.queryByText("Over budget")).not.toBeInTheDocument();
  });

  it("renders Sauna amenity badge when amenities include Sauna", () => {
    const saunaOption: HousingOption = {
      ...baseOption,
      amenities: [
        { id: "a1", name: "Balcony" },
        { id: "a2", name: "Sauna" },
      ],
    };
    render(<HomeHousingCard option={saunaOption} onExplore={() => {}} />);
    expect(screen.getByText("Sauna")).toBeInTheDocument();
  });

  it("does not render Sauna badge when amenities do not include Sauna", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    expect(screen.queryByText("Sauna")).not.toBeInTheDocument();
  });

  it("renders green budget status with remaining for within", () => {
    render(<HomeHousingCard option={baseOption} onExplore={() => {}} />);
    const budgetEl = screen.getByText(/€220\.00 left/);
    expect(budgetEl.className).toContain("card__budget--within");
  });

  it("renders red budget status with over_by for over", () => {
    const overOption: HousingOption = {
      ...baseOption,
      budget_status: "over",
      remaining: undefined,
      over_by: 50,
    };
    render(<HomeHousingCard option={overOption} onExplore={() => {}} />);
    const budgetEl = screen.getByText(/€50\.00 over/);
    expect(budgetEl.className).toContain("card__budget--over");
  });

  it("hides budget status row for no_budget", () => {
    const noBudgetOption: HousingOption = {
      ...baseOption,
      budget_status: "no_budget",
      remaining: undefined,
    };
    render(
      <HomeHousingCard option={noBudgetOption} onExplore={() => {}} />,
    );
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
    expect(screen.queryByText(/over/)).not.toBeInTheDocument();
  });

  it("renders Explore button that calls onExplore with the option id", async () => {
    const user = userEvent.setup();
    const onExplore = vi.fn();
    render(<HomeHousingCard option={baseOption} onExplore={onExplore} />);
    await user.click(screen.getByRole("button", { name: "Explore" }));
    expect(onExplore).toHaveBeenCalledWith("housing-1");
  });

  it("renders image placeholder when no images exist", () => {
    const noImageOption: HousingOption = {
      ...baseOption,
      images: [],
    };
    const { container } = render(
      <HomeHousingCard option={noImageOption} onExplore={() => {}} />,
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      container.querySelector(".card__image-placeholder"),
    ).toBeInTheDocument();
  });

  it("renders Private apartment label for private_apartment housing type", () => {
    const privateOption: HousingOption = {
      ...baseOption,
      housing_type: "private_apartment",
    };
    render(
      <HomeHousingCard option={privateOption} onExplore={() => {}} />,
    );
    expect(screen.getByText("Private apartment")).toBeInTheDocument();
  });
});
