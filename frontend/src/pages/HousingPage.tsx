import { useDeferredValue, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import HousingForm from "../components/HousingForm";
import LandlordEmptyState from "../components/LandlordEmptyState";
import LandlordListingCard from "../components/LandlordListingCard";
import ListingStatusTabs, {
  type StatusCounts,
  type StatusFilterValue,
} from "../components/ListingStatusTabs";
import Navigation from "../components/Navigation";
import { userRole, type AuthSession } from "../lib/auth";
import type {
  FormStatus,
  HousingOption,
  ListingAction,
  ListingStats,
  ListingStatus,
} from "../lib/housing";
import {
  createHousingOption,
  deleteHousingOption,
  fetchAdminListings,
  fetchMyListingStats,
  fetchMyListings,
  transitionListing,
  updateHousingOption,
  type HousingDraft,
} from "../services/housingService";
import "./HousingPage.css";

type ListStatus = "loading" | "success" | "error";

const STATUS_LABELS: Record<ListingStatus, string> = {
  draft: "Draft",
  published: "Published",
  rented: "Rented",
  archived: "Archived",
};

// API-PLAN-02 §5: anything outside this table answers 409.
const ALLOWED_ACTIONS: Record<ListingStatus, ListingAction[]> = {
  draft: ["publish", "archive"],
  published: ["mark-rented", "archive"],
  rented: ["publish", "archive"],
  archived: [],
};

const LISTINGS_PANEL_ID = "housing-listings-panel";

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function statsListToMap(items: ListingStats[] | null): Map<string, ListingStats> | null {
  if (!items) {
    return null;
  }
  return new Map(items.map((item) => [item.listing_id, item]));
}

async function loadListingsOnly(
  session: AuthSession,
  admin: boolean,
): Promise<HousingOption[]> {
  return admin ? fetchAdminListings(session) : fetchMyListings(session);
}

function optionToDraft(option: HousingOption): HousingDraft {
  return {
    location: {
      address: option.location.address,
      city: option.location.city,
      postal_code: option.location.postal_code,
      country: option.location.country,
      latitude: option.location.latitude,
      longitude: option.location.longitude,
    },
    name: option.name,
    rent: option.rent,
    utilities: option.utilities,
    internet: option.internet,
    bedrooms: option.bedrooms,
    bathrooms: option.bathrooms,
    size_m2: option.size_m2,
    housing_type: option.housing_type,
    description: option.description ?? undefined,
    amenities: option.amenities.map((amenity) => amenity.name),
  };
}

function HousingPage({ admin = false }: { admin?: boolean }) {
  const location = useLocation();
  const { session, user } = useAuth();
  const role = userRole(user);
  const managesListings =
    session !== null && (role === "landlord" || role === "admin");
  const authorized = admin
    ? session !== null && role === "admin"
    : managesListings;

  const [options, setOptions] = useState<HousingOption[]>([]);
  const [statsById, setStatsById] = useState<Map<string, ListingStats> | null>(null);
  const [listStatus, setListStatus] = useState<ListStatus>("loading");
  const [listError, setListError] = useState("");

  const [showEditor, setShowEditor] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [activeTab, setActiveTab] = useState<StatusFilterValue>("all");
  const [adminStatusFilter, setAdminStatusFilter] = useState("");
  const [editing, setEditing] = useState<HousingOption | null>(null);
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  const [formError, setFormError] = useState("");

  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [transitioningIds, setTransitioningIds] = useState<Set<string>>(() => new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const editorRef = useRef<HTMLElement | null>(null);
  const listingsRequestRef = useRef(0);
  const statsRequestRef = useRef(0);

  function refreshStatsInBackground(activeSession: AuthSession) {
    if (admin) {
      setStatsById(null);
      return;
    }

    const reqId = ++statsRequestRef.current;
    fetchMyListingStats(activeSession)
      .catch(() => null)
      .then((rawStats) => {
        if (statsRequestRef.current !== reqId) {
          return;
        }
        setStatsById(statsListToMap(rawStats));
      });
  }

  useEffect(() => {
    if (!authorized || !session) {
      return;
    }

    let cancelled = false;
    const listingsReqId = ++listingsRequestRef.current;
    const statsReqId = ++statsRequestRef.current;

    loadListingsOnly(session, admin)
      .then((listings) => {
        if (cancelled || listingsRequestRef.current !== listingsReqId) {
          return;
        }
        setOptions(listings);
        setListError("");
        setListStatus("success");
      })
      .catch((error: unknown) => {
        if (cancelled || listingsRequestRef.current !== listingsReqId) {
          return;
        }
        setOptions([]);
        setStatsById(null);
        setListError(
          error instanceof Error
            ? error.message
            : "Unable to load housing options.",
        );
        setListStatus("error");
      });

    if (!admin) {
      fetchMyListingStats(session)
        .catch(() => null)
        .then((rawStats) => {
          if (cancelled || statsRequestRef.current !== statsReqId) {
            return;
          }
          setStatsById(statsListToMap(rawStats));
        });
    }

    return () => {
      cancelled = true;
    };
  }, [session, authorized, admin]);

  if (admin && role !== "admin") {
    return (
      <div className="housing-page">
        <Navigation />
        <main className="housing-page__main">
          <div className="housing-access-card">
            <h1>Admin access required</h1>
            <p>Sign in with an administrator account to manage all apartments.</p>
          </div>
        </main>
      </div>
    );
  }

  if (!admin && !session) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  if (!admin && !managesListings) {
    return <Navigate to="/explore" replace />;
  }

  async function reloadWorkspace() {
    if (!session) {
      return;
    }
    const reqId = ++listingsRequestRef.current;
    refreshStatsInBackground(session);
    const listings = await loadListingsOnly(session, admin);
    if (listingsRequestRef.current === reqId) {
      setOptions(listings);
    }
  }

  async function retryLoadHousing() {
    if (!session) {
      return;
    }
    setListStatus("loading");
    setListError("");

    try {
      await reloadWorkspace();
      setListStatus("success");
    } catch (error) {
      setOptions([]);
      setStatsById(null);
      setListError(
        error instanceof Error
          ? error.message
          : "Unable to load housing options.",
      );
      setListStatus("error");
    }
  }

  function resetForm() {
    setEditing(null);
    setShowEditor(false);
    setFormStatus("idle");
    setFormError("");
  }

  function openNewListingEditor() {
    setEditing(null);
    setShowEditor(true);
    setFormStatus("idle");
    setFormError("");
    requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
  }

  function openEditListing(option: HousingOption) {
    setEditing(option);
    setShowEditor(true);
    setFormStatus("idle");
    setFormError("");
    requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
  }

  async function handleSubmit(draft: HousingDraft) {
    setFormStatus("submitting");
    setFormError("");

    try {
      if (!session) {
        throw new Error("You must be logged in to save a housing option.");
      }

      if (editing) {
        await updateHousingOption(session, { id: editing.id, ...draft });
      } else {
        await createHousingOption(session, draft);
      }

      await reloadWorkspace();
      resetForm();
    } catch (error) {
      setFormStatus("error");
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to save housing option.",
      );
    }
  }

  function canManage(option: HousingOption): boolean {
    return managesListings && (role === "admin" || option.owner?.id === user?.id);
  }

  function actionsFor(option: HousingOption): ListingAction[] {
    if (!option.status) {
      return [];
    }

    const ownsListing = option.owner?.id === user?.id;

    if (!managesListings || (role !== "admin" && !ownsListing)) {
      return [];
    }

    return ALLOWED_ACTIONS[option.status];
  }

  async function handleTransition(id: string, action: ListingAction) {
    setTransitioningIds((current) => {
      const next = new Set(current);
      next.add(id);
      return next;
    });
    setRowErrors((current) => {
      if (!(id in current)) {
        return current;
      }
      const next = { ...current };
      delete next[id];
      return next;
    });

    try {
      if (!session) {
        throw new Error("You must be logged in to update a listing.");
      }

      const updated = await transitionListing(session, id, action);
      // Invalidate any earlier in-flight list reload so it cannot clobber this mutation.
      listingsRequestRef.current += 1;
      setOptions((current) =>
        current.map((option) => (option.id === updated.id ? updated : option)),
      );
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [id]:
          error instanceof Error
            ? error.message
            : "Unable to update the listing.",
      }));
    } finally {
      setTransitioningIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleDelete(id: string) {
    setDeletingIds((current) => {
      const next = new Set(current);
      next.add(id);
      return next;
    });
    setListError("");
    setRowErrors((current) => {
      if (!(id in current)) {
        return current;
      }
      const next = { ...current };
      delete next[id];
      return next;
    });

    try {
      if (!session) {
        throw new Error("You must be logged in to delete a housing option.");
      }

      await deleteHousingOption(session, id);
      listingsRequestRef.current += 1;
      setOptions((current) => current.filter((option) => option.id !== id));

      if (editing?.id === id) {
        resetForm();
      }
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [id]:
          error instanceof Error
            ? error.message
            : "Unable to delete housing option.",
      }));
    } finally {
      setDeletingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  const counts: StatusCounts = {
    all: options.length,
    draft: options.filter((option) => option.status === "draft").length,
    published: options.filter((option) => option.status === "published").length,
    rented: options.filter((option) => option.status === "rented").length,
    archived: options.filter((option) => option.status === "archived").length,
  };

  const normalizedQuery = deferredSearch.trim().toLowerCase();

  const tabFilteredOptions = admin
    ? options.filter((option) => !adminStatusFilter || option.status === adminStatusFilter)
    : options.filter((option) => activeTab === "all" || option.status === activeTab);

  const visibleOptions = tabFilteredOptions.filter((option) => {
    if (!normalizedQuery) {
      return true;
    }
    const fields = admin
      ? [option.name, option.location.address, option.location.city, option.owner?.name]
      : [option.name, option.location.address, option.location.city];
    return fields.filter(Boolean).join(" ").toLowerCase().includes(normalizedQuery);
  });

  const searchSummary =
    listStatus === "success" && normalizedQuery.length > 0
      ? `Showing ${visibleOptions.length} of ${tabFilteredOptions.length} ${
          tabFilteredOptions.length === 1 ? "listing" : "listings"
        }`
      : undefined;

  return (
    <div className="housing-page">
      <Navigation />

      <main className="housing-page__main">
        <header className="housing-heading">
          <div className="housing-heading__copy">
            <p className="housing-eyebrow">
              {admin ? "Administration" : "Landlord workspace"}
            </p>
            <h1>{admin ? "Apartment dashboard" : "My listings"}</h1>
            <p className="housing-heading__description">
              {admin
                ? "Create apartments and manage listings from every landlord. Only published listings appear in Explore."
                : "Track what is live, complete missing draft details, and follow tenant interest."}
            </p>
          </div>

          <div className="housing-heading__actions">
            {admin ? (
              <>
                <Link className="housing-admin-link" to="/admin/locations">
                  Manage address records
                </Link>
                <button
                  type="button"
                  className={showEditor ? "housing-btn-secondary" : "housing-btn-primary"}
                  onClick={() => {
                    if (showEditor) {
                      resetForm();
                    } else {
                      openNewListingEditor();
                    }
                  }}
                >
                  {!showEditor && <PlusIcon />}
                  <span>{showEditor ? "Close apartment form" : "Create apartment"}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className={showEditor && !editing ? "housing-btn-secondary" : "housing-btn-primary"}
                onClick={() => {
                  if (showEditor && !editing) {
                    resetForm();
                  } else {
                    openNewListingEditor();
                  }
                }}
              >
                {!(showEditor && !editing) && <PlusIcon />}
                <span>{showEditor && !editing ? "Close editor" : "New listing"}</span>
              </button>
            )}
          </div>
        </header>

        {showEditor && (
          <section
            ref={editorRef}
            className="housing-editor"
            aria-labelledby="housing-editor-title"
          >
            <div className="housing-editor__header">
              <h2 id="housing-editor-title">
                {editing ? "Edit listing" : "New listing"}
              </h2>
              <button
                type="button"
                className="housing-btn-secondary"
                onClick={resetForm}
              >
                Close
              </button>
            </div>

            <HousingForm
              key={editing?.id ?? "new"}
              initial={editing ? optionToDraft(editing) : undefined}
              submitLabel={editing ? "Save changes" : "Add housing option"}
              status={formStatus}
              errorMessage={formError}
              onCancel={resetForm}
              onSubmit={(draft) => {
                void handleSubmit(draft);
              }}
            />
          </section>
        )}

        {admin ? (
          <section className="housing-dashboard" aria-label="Listing overview">
            <div className="housing-dashboard__counts">
              {(Object.entries(STATUS_LABELS) as [ListingStatus, string][]).map(
                ([status, label]) => (
                  <div key={status} className="housing-dashboard__count-card">
                    <strong>{counts[status]}</strong>
                    <span>{label}</span>
                  </div>
                ),
              )}
            </div>

            <div className="housing-dashboard__filters">
              <label className="housing-dashboard__field">
                <span>Search apartments</span>
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  type="search"
                  placeholder="Name, address, city, or owner"
                />
              </label>
              <label className="housing-dashboard__field">
                <span>Listing status</span>
                <select
                  value={adminStatusFilter}
                  onChange={(event) => setAdminStatusFilter(event.target.value)}
                >
                  <option value="">All statuses</option>
                  {(Object.entries(STATUS_LABELS) as [ListingStatus, string][]).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
          </section>
        ) : (
          <ListingStatusTabs
            activeTab={activeTab}
            counts={counts}
            searchQuery={searchQuery}
            panelId={LISTINGS_PANEL_ID}
            onTabChange={setActiveTab}
            onSearchChange={setSearchQuery}
            resultSummary={searchSummary}
          />
        )}

        <section
          className="housing-list-section"
          aria-labelledby={admin ? "housing-list-title" : undefined}
          aria-label={admin ? undefined : "Your listings"}
        >
          {admin && (
            <div className="housing-list-section__heading">
              <p className="housing-eyebrow">All housing options</p>
              <h2 id="housing-list-title">
                {listStatus === "success"
                  ? options.length === 1
                    ? "1 housing option"
                    : `${options.length} housing options`
                  : "Housing options"}
              </h2>
            </div>
          )}

          <div
            id={admin ? undefined : LISTINGS_PANEL_ID}
            role={admin ? undefined : "tabpanel"}
            aria-labelledby={admin ? undefined : `housing-tab-${activeTab}`}
          >
            {listStatus === "loading" && (
              <p className="housing-list-section__message" role="status">
                {admin ? "Loading housing options…" : "Loading your listings…"}
              </p>
            )}

            {listStatus === "error" && (
              <div className="housing-list-section__message housing-list-section__message--error" role="alert">
                <p>{listError || "Unable to load housing options."}</p>
                <button
                  type="button"
                  className="housing-btn-secondary"
                  onClick={() => {
                    void retryLoadHousing();
                  }}
                >
                  Try again
                </button>
              </div>
            )}

            {listStatus === "success" && options.length === 0 && (
              admin ? (
                <p className="housing-list-section__message">
                  No housing options yet. Create the first apartment above.
                </p>
              ) : (
                <LandlordEmptyState
                  variant="no-listings"
                  onCreateListing={openNewListingEditor}
                />
              )
            )}

            {listStatus === "success" &&
              options.length > 0 &&
              visibleOptions.length === 0 &&
              (admin ? (
                <p className="housing-list-section__message">
                  No apartments match these filters.
                </p>
              ) : normalizedQuery.length > 0 ? (
                <LandlordEmptyState
                  variant="no-search-results"
                  activeTab={activeTab}
                  searchQuery={searchQuery.trim()}
                  onCreateListing={openNewListingEditor}
                  onClearSearch={() => setSearchQuery("")}
                  onSwitchTab={setActiveTab}
                />
              ) : (
                <LandlordEmptyState
                  variant="empty-tab"
                  activeTab={activeTab}
                  hasDrafts={counts.draft > 0}
                  onCreateListing={openNewListingEditor}
                  onSwitchTab={setActiveTab}
                />
              ))}

            {listStatus === "success" && visibleOptions.length > 0 && (
              <>
                {!admin && (
                  <h2 className="visually-hidden">
                    {activeTab === "all"
                      ? `All listings (${visibleOptions.length})`
                      : `${STATUS_LABELS[activeTab]} listings (${visibleOptions.length})`}
                  </h2>
                )}
                <ul className="housing-option-list">
                  {visibleOptions.map((option) => {
                    const isTransitioning = transitioningIds.has(option.id);
                    const isDeleting = deletingIds.has(option.id);
                    return (
                      <li
                        key={option.id}
                        className="housing-option-list__item"
                        aria-busy={
                          isTransitioning || isDeleting ? "true" : undefined
                        }
                      >
                        <LandlordListingCard
                          option={option}
                          session={session}
                          canManage={canManage(option)}
                          allowedActions={actionsFor(option)}
                          stats={admin ? null : (statsById?.get(option.id) ?? null)}
                          showOwner={admin}
                          busy={isTransitioning}
                          deleting={isDeleting}
                          errorMessage={rowErrors[option.id] ?? null}
                          onTransition={(id, action) => {
                            void handleTransition(id, action);
                          }}
                          onEdit={openEditListing}
                          onDelete={(id) => {
                            void handleDelete(id);
                          }}
                          onPhotosChanged={reloadWorkspace}
                        />
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default HousingPage;
