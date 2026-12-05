import type { ReactNode } from "react";
import type { StatusFilterValue } from "./ListingStatusTabs";
import "./LandlordEmptyState.css";

export type LandlordEmptyStateProps = {
  variant: "no-listings" | "empty-tab" | "no-search-results";
  activeTab?: StatusFilterValue;
  searchQuery?: string;
  hasDrafts?: boolean;
  onCreateListing: () => void;
  onClearSearch?: () => void;
  onSwitchTab?: (tab: StatusFilterValue) => void;
};

type EmptyStateIconKind =
  | "home"
  | "draft"
  | "published"
  | "rented"
  | "archived"
  | "search";

function EmptyStateIcon({ kind }: { kind: EmptyStateIconKind }) {
  switch (kind) {
    case "home":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
          <path d="M9.5 20v-6h5v6" />
        </svg>
      );
    case "draft":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case "published":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </svg>
      );
    case "rented":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="7.5" cy="15.5" r="4.5" />
          <path d="m11 12 9-9" />
          <path d="m16 7 3 3" />
          <path d="m18.5 4.5 2 2" />
        </svg>
      );
    case "archived":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="4" rx="1" />
          <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
          <path d="M10 12h4" />
        </svg>
      );
    case "search":
      return (
        <svg
          className="landlord-empty__svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
  }
}

export function LandlordEmptyState({
  variant,
  activeTab,
  searchQuery,
  hasDrafts = false,
  onCreateListing,
  onClearSearch,
  onSwitchTab,
}: LandlordEmptyStateProps) {
  let iconKind: EmptyStateIconKind = "home";
  let accentIcon = false;
  let heading = "No listings yet";
  let body =
    "Create your first draft listing, add at least one photo, and publish it so tenants can discover it in Explore.";
  let actions: ReactNode = (
    <button
      type="button"
      className="landlord-empty__btn landlord-empty__btn--primary"
      onClick={onCreateListing}
    >
      Create your first listing
    </button>
  );

  if (variant === "no-listings") {
    accentIcon = true;
  } else if (variant === "no-search-results") {
    iconKind = "search";
    heading = `No listings match "${searchQuery ?? ""}"`;
    body = "Try a different name, street address, or clear your filter.";
    actions = (
      <>
        <button
          type="button"
          className="landlord-empty__btn landlord-empty__btn--secondary"
          onClick={() => onClearSearch?.()}
        >
          Clear search
        </button>
        {activeTab && activeTab !== "all" && onSwitchTab ? (
          <button
            type="button"
            className="landlord-empty__btn landlord-empty__btn--secondary"
            onClick={() => onSwitchTab("all")}
          >
            Show all statuses
          </button>
        ) : null}
      </>
    );
  } else if (variant === "empty-tab") {
    switch (activeTab) {
      case "draft":
        iconKind = "draft";
        heading = "No drafts right now";
        body =
          "Start a new draft whenever you are ready to list another home.";
        actions = (
          <button
            type="button"
            className="landlord-empty__btn landlord-empty__btn--secondary"
            onClick={onCreateListing}
          >
            New listing
          </button>
        );
        break;
      case "published":
        iconKind = "published";
        heading = "No published listings";
        body =
          "Publish a draft with at least one photo to make it visible in Explore.";
        actions = (
          <>
            {hasDrafts && onSwitchTab ? (
              <button
                type="button"
                className="landlord-empty__btn landlord-empty__btn--primary"
                onClick={() => onSwitchTab("draft")}
              >
                View drafts
              </button>
            ) : null}
            <button
              type="button"
              className="landlord-empty__btn landlord-empty__btn--secondary"
              onClick={onCreateListing}
            >
              New listing
            </button>
          </>
        );
        break;
      case "rented":
        iconKind = "rented";
        heading = "No rented listings";
        body = "Mark a published listing as rented once a tenant moves in.";
        actions = null;
        break;
      case "archived":
        iconKind = "archived";
        heading = "No archived listings";
        body =
          "Archived listings stay here for your records and will not appear in Explore.";
        actions = null;
        break;
      case "all":
      default:
        iconKind = "home";
        accentIcon = true;
        break;
    }
  }

  return (
    <section className="landlord-empty" aria-label={heading}>
      <div
        className={`landlord-empty__icon${accentIcon ? " landlord-empty__icon--accent" : ""}`}
      >
        <EmptyStateIcon kind={iconKind} />
      </div>
      <h2 className="landlord-empty__title">{heading}</h2>
      <p className="landlord-empty__body">{body}</p>
      {actions ? <div className="landlord-empty__actions">{actions}</div> : null}
    </section>
  );
}

export default LandlordEmptyState;
