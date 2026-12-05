import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { resolveDestination } from "../data/destinations";
import { estimateCommute, formatCommuteSummary } from "../lib/commute";
import type { HousingOption, RecommendedOption } from "../lib/housing";
import HousingList, { type HousingSortOption } from "./HousingList";
import RecommendedHomes from "./RecommendedHomes";

const hervantaOption: HousingOption = {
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
  description: "Bright studio",
  images: [],
  amenities: [],
  total: 680,
  budget_status: "within",
  remaining: 120,
};

const recommendedOption: RecommendedOption = {
  ...hervantaOption,
  recommendation: {
    score: 88,
    matched: ["transport"],
    reasons: ["180 m to Hervanta tram stop (public transport)."],
  },
};

function renderHousingList(
  props: Partial<Parameters<typeof HousingList>[0]> = {},
) {
  return render(
    <MemoryRouter>
      <HousingList
        options={[hervantaOption]}
        selectedHousingId={null}
        status="success"
        errorMessage=""
        onSelect={vi.fn()}
        onRetry={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("HousingList and HousingCard", () => {
  it("does not show a commute line or pending placeholder when no destination is selected", () => {
    const { container } = renderHousingList({ selectedDestinationId: "" });

    expect(container.querySelector(".housing-card__commute")).toBeNull();
    expect(screen.queryByText("Not available yet")).not.toBeInTheDocument();
  });

  it("shows the formatted commute line on HousingCard for a fixed campus destination", () => {
    const destination = resolveDestination("tamk-main")!;
    const expectedSummary = formatCommuteSummary(
      estimateCommute(hervantaOption.location, destination),
    );

    const { container } = renderHousingList({
      selectedDestinationId: "tamk-main",
    });

    const commuteLine = container.querySelector(".housing-card__commute");
    expect(commuteLine).not.toBeNull();
    expect(commuteLine).toHaveTextContent(expectedSummary);
  });

  it("shows the formatted commute line on HousingCard for a custom destination", () => {
    const customId = "custom:61.5:23.8:Work";
    const destination = resolveDestination(customId)!;
    const expectedSummary = formatCommuteSummary(
      estimateCommute(hervantaOption.location, destination),
    );

    const { container } = renderHousingList({
      selectedDestinationId: customId,
    });

    const commuteLine = container.querySelector(".housing-card__commute");
    expect(commuteLine).not.toBeNull();
    expect(commuteLine).toHaveTextContent(expectedSummary);
  });

  it("marks the results heading with aria-live polite", () => {
    renderHousingList();

    const heading = screen.getByRole("heading", {
      level: 2,
      name: "1 housing option",
    });
    expect(heading).toHaveAttribute("aria-live", "polite");
  });

  it("renders 'Newest' when isRecommended is false and 'Recommended' when true", () => {
    const onSortChange = vi.fn();
    const { rerender } = renderHousingList({
      onSortChange,
      isRecommended: false,
    });

    const select = screen.getByRole("combobox", { name: "Sort" });
    expect(within(select).getByRole("option", { name: "Newest" })).toBeInTheDocument();
    expect(
      within(select).queryByRole("option", { name: "Recommended" }),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <HousingList
          options={[hervantaOption]}
          selectedHousingId={null}
          status="success"
          errorMessage=""
          onSelect={vi.fn()}
          onRetry={vi.fn()}
          onSortChange={onSortChange}
          isRecommended={true}
        />
      </MemoryRouter>,
    );

    expect(
      within(select).getByRole("option", { name: "Recommended" }),
    ).toBeInTheDocument();
    expect(
      within(select).queryByRole("option", { name: "Newest" }),
    ).not.toBeInTheDocument();
  });

  it("shows the 'Nearest to ...' option only when selectedDestinationId resolves", () => {
    const onSortChange = vi.fn();
    const { rerender } = renderHousingList({
      onSortChange,
      sortBy: "nearest",
      selectedDestinationId: "",
    });

    const select = screen.getByRole("combobox", { name: "Sort" });
    expect(select).toHaveValue("default");
    expect(
      within(select).queryByRole("option", { name: /Nearest to/ }),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <HousingList
          options={[hervantaOption]}
          selectedHousingId={null}
          status="success"
          errorMessage=""
          onSelect={vi.fn()}
          onRetry={vi.fn()}
          onSortChange={onSortChange}
          sortBy="nearest"
          selectedDestinationId="tamk-main"
        />
      </MemoryRouter>,
    );

    expect(
      within(select).getByRole("option", { name: "Nearest to TAMK Main Campus" }),
    ).toBeInTheDocument();
    expect(select).toHaveValue("nearest");
  });

  it("calls onSortChange with the selected sort option", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn<(sort: HousingSortOption) => void>();

    renderHousingList({
      onSortChange,
      sortBy: "default",
      selectedDestinationId: "tamk-main",
    });

    const select = screen.getByRole("combobox", { name: "Sort" });
    await user.selectOptions(select, "price_asc");
    expect(onSortChange).toHaveBeenCalledWith("price_asc");

    await user.selectOptions(select, "nearest");
    expect(onSortChange).toHaveBeenCalledWith("nearest");
  });
});

describe("RecommendedHomes commute line", () => {
  it("hides the commute line when no destination is selected", () => {
    const { container } = render(
      <MemoryRouter>
        <RecommendedHomes
          items={[recommendedOption]}
          total={1}
          loading={false}
          errorMessage=""
          onSelect={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(container.querySelector(".recommendation__commute")).toBeNull();
  });

  it("renders the commute line when selectedDestinationId is set", () => {
    const destination = resolveDestination("tamk-main")!;
    const expectedSummary = formatCommuteSummary(
      estimateCommute(recommendedOption.location, destination),
    );

    const { container } = render(
      <MemoryRouter>
        <RecommendedHomes
          items={[recommendedOption]}
          total={1}
          loading={false}
          errorMessage=""
          onSelect={vi.fn()}
          selectedDestinationId="tamk-main"
        />
      </MemoryRouter>,
    );

    const commuteLine = container.querySelector(".recommendation__commute");
    expect(commuteLine).not.toBeNull();
    expect(commuteLine).toHaveTextContent(expectedSummary);
  });
});
