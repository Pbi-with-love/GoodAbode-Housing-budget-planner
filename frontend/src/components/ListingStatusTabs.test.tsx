import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ListingStatusTabs,
  type StatusCounts,
  type StatusFilterValue,
} from "./ListingStatusTabs";

const COUNTS: StatusCounts = {
  all: 7,
  draft: 2,
  published: 3,
  rented: 1,
  archived: 1,
};

function renderTabs(
  overrides: Partial<{
    activeTab: StatusFilterValue;
    counts: StatusCounts;
    searchQuery: string;
    panelId: string;
    onTabChange: (tab: StatusFilterValue) => void;
    onSearchChange: (query: string) => void;
    resultSummary: string;
  }> = {},
) {
  const onTabChange = overrides.onTabChange ?? vi.fn();
  const onSearchChange = overrides.onSearchChange ?? vi.fn();

  render(
    <ListingStatusTabs
      activeTab={overrides.activeTab ?? "all"}
      counts={overrides.counts ?? COUNTS}
      searchQuery={overrides.searchQuery ?? ""}
      panelId={overrides.panelId ?? "housing-listings-panel"}
      onTabChange={onTabChange}
      onSearchChange={onSearchChange}
      resultSummary={overrides.resultSummary}
    />,
  );

  return { onTabChange, onSearchChange };
}

describe("ListingStatusTabs", () => {
  it("renders all five status tabs in order with counts and ARIA attributes", () => {
    renderTabs({ activeTab: "draft", panelId: "listings-panel" });

    const tablist = screen.getByRole("tablist", {
      name: "Filter listings by status",
    });
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(5);

    const expected = [
      { id: "housing-tab-all", name: "All 7", selected: "false", tabIndex: -1 },
      { id: "housing-tab-draft", name: "Draft 2", selected: "true", tabIndex: 0 },
      {
        id: "housing-tab-published",
        name: "Published 3",
        selected: "false",
        tabIndex: -1,
      },
      {
        id: "housing-tab-rented",
        name: "Rented 1",
        selected: "false",
        tabIndex: -1,
      },
      {
        id: "housing-tab-archived",
        name: "Archived 1",
        selected: "false",
        tabIndex: -1,
      },
    ];

    tabs.forEach((tab, index) => {
      expect(tab).toHaveAttribute("id", expected[index].id);
      expect(tab).toHaveAccessibleName(expected[index].name);
      expect(tab).toHaveAttribute("aria-selected", expected[index].selected);
      expect(tab).toHaveAttribute("aria-controls", "listings-panel");
      expect(tab).toHaveAttribute("tabindex", String(expected[index].tabIndex));
    });
  });

  it("calls onTabChange when clicking tabs", async () => {
    const user = userEvent.setup();
    const { onTabChange } = renderTabs({ activeTab: "all" });

    await user.click(screen.getByRole("tab", { name: "Published 3" }));
    expect(onTabChange).toHaveBeenLastCalledWith("published");

    await user.click(screen.getByRole("tab", { name: "Archived 1" }));
    expect(onTabChange).toHaveBeenLastCalledWith("archived");
  });

  it("supports WAI-ARIA keyboard navigation with wrap-around, Home, and End", async () => {
    const user = userEvent.setup();
    const { onTabChange } = renderTabs({ activeTab: "all" });

    const allTab = screen.getByRole("tab", { name: "All 7" });
    const draftTab = screen.getByRole("tab", { name: "Draft 2" });
    const archivedTab = screen.getByRole("tab", { name: "Archived 1" });

    allTab.focus();
    expect(allTab).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(draftTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("draft");

    await user.keyboard("{ArrowLeft}");
    expect(allTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("all");

    // Wrap left from first to last
    await user.keyboard("{ArrowLeft}");
    expect(archivedTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("archived");

    // Wrap right from last to first
    await user.keyboard("{ArrowRight}");
    expect(allTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("all");

    // End jumps to last
    await user.keyboard("{End}");
    expect(archivedTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("archived");

    // Home jumps to first
    await user.keyboard("{Home}");
    expect(allTab).toHaveFocus();
    expect(onTabChange).toHaveBeenLastCalledWith("all");
  });

  it("handles search input typing and conditional Clear search button", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();

    const { rerender } = render(
      <ListingStatusTabs
        activeTab="all"
        counts={COUNTS}
        searchQuery=""
        panelId="housing-listings-panel"
        onTabChange={vi.fn()}
        onSearchChange={onSearchChange}
      />,
    );

    const searchInput = screen.getByLabelText("Search listings");
    expect(searchInput).toHaveAttribute("id", "housing-workspace-search");
    expect(searchInput).toHaveAttribute("type", "search");
    expect(searchInput).toHaveAttribute("placeholder", "Name, address, or city");
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();

    await user.type(searchInput, "Tampere");
    expect(onSearchChange).toHaveBeenCalled();
    expect(onSearchChange.mock.calls[0]?.[0]).toBe("T");

    rerender(
      <ListingStatusTabs
        activeTab="all"
        counts={COUNTS}
        searchQuery="Tampere"
        panelId="housing-listings-panel"
        onTabChange={vi.fn()}
        onSearchChange={onSearchChange}
      />,
    );

    const clearButton = screen.getByRole("button", { name: "Clear search" });
    await user.click(clearButton);
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(searchInput).toHaveFocus();
  });

  it("renders resultSummary in a polite status live region only when non-empty", () => {
    const { rerender } = render(
      <ListingStatusTabs
        activeTab="all"
        counts={COUNTS}
        searchQuery=""
        panelId="housing-listings-panel"
        onTabChange={vi.fn()}
        onSearchChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(
      <ListingStatusTabs
        activeTab="draft"
        counts={COUNTS}
        searchQuery="studio"
        panelId="housing-listings-panel"
        onTabChange={vi.fn()}
        onSearchChange={vi.fn()}
        resultSummary="Showing 2 drafts matching “studio”"
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-atomic", "true");
    expect(status).toHaveTextContent("Showing 2 drafts matching “studio”");
  });
});
