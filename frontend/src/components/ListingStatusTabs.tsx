import { useRef, type KeyboardEvent } from "react";
import type { ListingStatus } from "../lib/housing";
import "./ListingStatusTabs.css";

export type StatusFilterValue = "all" | ListingStatus;

export type StatusCounts = {
  all: number;
  draft: number;
  published: number;
  rented: number;
  archived: number;
};

export type ListingStatusTabsProps = {
  activeTab: StatusFilterValue;
  counts: StatusCounts;
  searchQuery: string;
  panelId: string;
  onTabChange: (tab: StatusFilterValue) => void;
  onSearchChange: (query: string) => void;
  resultSummary?: string;
};

const STATUS_TABS: readonly { value: StatusFilterValue; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "rented", label: "Rented" },
  { value: "archived", label: "Archived" },
];

export function ListingStatusTabs({
  activeTab,
  counts,
  searchQuery,
  panelId,
  onTabChange,
  onSearchChange,
  resultSummary,
}: ListingStatusTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  function handleTabListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const focusedIndex = tabRefs.current.findIndex(
      (element) => element === document.activeElement,
    );
    const activeIndex = STATUS_TABS.findIndex((tab) => tab.value === activeTab);
    const currentIndex =
      focusedIndex >= 0 ? focusedIndex : activeIndex >= 0 ? activeIndex : 0;

    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % STATUS_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + STATUS_TABS.length) % STATUS_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = STATUS_TABS.length - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    onTabChange(STATUS_TABS[nextIndex].value);
  }

  function handleClearSearch() {
    onSearchChange("");
    searchInputRef.current?.focus();
  }

  const hasSearchQuery = searchQuery.length > 0;

  return (
    <div className="listing-tabs">
      <div className="listing-tabs__controls">
        <div
          className="listing-tabs__list"
          role="tablist"
          aria-label="Filter listings by status"
          onKeyDown={handleTabListKeyDown}
        >
          {STATUS_TABS.map((tab, index) => {
            const isActive = tab.value === activeTab;
            return (
              <button
                key={tab.value}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                id={`housing-tab-${tab.value}`}
                role="tab"
                aria-selected={isActive}
                aria-controls={panelId}
                tabIndex={isActive ? 0 : -1}
                className={`listing-tabs__tab${isActive ? " listing-tabs__tab--active" : ""}`}
                onClick={() => onTabChange(tab.value)}
              >
                <span className="listing-tabs__label">{tab.label}</span>{" "}
                <span className="listing-tabs__count">{counts[tab.value]}</span>
              </button>
            );
          })}
        </div>

        <div className="listing-tabs__search">
          <label
            htmlFor="housing-workspace-search"
            className="listing-tabs__search-label"
          >
            Search listings
          </label>
          <div className="listing-tabs__search-row">
            <div className="listing-tabs__search-field">
              <svg
                className="listing-tabs__search-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={searchInputRef}
                id="housing-workspace-search"
                className="listing-tabs__search-input"
                type="search"
                placeholder="Name, address, or city"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </div>

            {hasSearchQuery ? (
              <button
                type="button"
                className="listing-tabs__search-clear"
                aria-label="Clear search"
                onClick={handleClearSearch}
              >
                <svg
                  className="listing-tabs__clear-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {resultSummary ? (
        <p className="listing-tabs__summary" role="status" aria-atomic="true">
          {resultSummary}
        </p>
      ) : null}
    </div>
  );
}

export default ListingStatusTabs;
