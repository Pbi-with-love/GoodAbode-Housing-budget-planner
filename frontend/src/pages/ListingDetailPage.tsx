import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import CardImage from "../components/CardImage";
import FavoriteButton from "../components/FavoriteButton";
import HomeHousingCard from "../components/HomeHousingCard";
import HousingAffordability from "../components/HousingAffordability";
import MapPanel from "../components/MapPanel";
import Navigation from "../components/Navigation";
import {
  HOUSING_TYPES,
  listingDetailHref,
  money,
  type Amenity,
  type Commute,
  type HousingImage,
  type HousingOption,
} from "../lib/housing";
import { commuteToDestination, fetchCommutes } from "../services/commuteService";
import { fetchListing, fetchSimilarListings } from "../services/housingService";
import { startConversation } from "../services/messagingService";
import NotFoundPage from "./NotFoundPage";
import "../App.css";
import "./HousingAffordability.css";
import "./ListingDetailPage.css";

type ListingLoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "success"; listing: HousingOption };

type CommutesLoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; commutes: Commute[] };

const AMENITY_GROUP_ORDER = [
  { key: "basic", label: "Basics" },
  { key: "kitchen", label: "Kitchen" },
  { key: "building", label: "Building" },
  { key: "outdoor", label: "Outdoor" },
  { key: "safety", label: "Safety" },
  { key: "other", label: "Other" },
] as const;

type AmenityGroupKey = (typeof AMENITY_GROUP_ORDER)[number]["key"];

const KNOWN_CATEGORY_KEYS = new Set<string>([
  "basic",
  "kitchen",
  "building",
  "outdoor",
  "safety",
]);

function housingTypeLabel(type: string): string {
  const entry = HOUSING_TYPES.find((item) => item.value === type);
  return entry ? entry.label : type;
}

function formatDate(value: string): string {
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function groupAmenities(
  amenities: Amenity[],
): { key: AmenityGroupKey; label: string; items: Amenity[] }[] {
  const buckets = new Map<AmenityGroupKey, Amenity[]>();
  for (const group of AMENITY_GROUP_ORDER) {
    buckets.set(group.key, []);
  }

  for (const amenity of amenities) {
    const rawCategory = amenity.category;
    const groupKey: AmenityGroupKey =
      rawCategory && KNOWN_CATEGORY_KEYS.has(rawCategory)
        ? (rawCategory as AmenityGroupKey)
        : "other";
    buckets.get(groupKey)?.push(amenity);
  }

  return AMENITY_GROUP_ORDER.map((group) => ({
    key: group.key,
    label: group.label,
    items: buckets.get(group.key) ?? [],
  })).filter((group) => group.items.length > 0);
}

function isLongDescription(text: string): boolean {
  return text.length > 320 || text.split("\n").length > 6;
}

function statusBadgeLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function PhotoGallery({
  images,
  listingName,
}: {
  images: HousingImage[];
  listingName: string;
}) {
  const sorted = useMemo(
    () => [...images].sort((a, b) => a.display_order - b.display_order),
    [images],
  );
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const viewerOpen = viewerIndex !== null && sorted.length > 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    const returnTarget = triggerRef.current;
    if (!viewerOpen || !dialog) return;

    dialog.showModal();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setViewerIndex((curr) =>
          curr === null ? 0 : (curr + 1) % sorted.length,
        );
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setViewerIndex((curr) =>
          curr === null ? 0 : (curr - 1 + sorted.length) % sorted.length,
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      dialog.close();
      document.body.style.overflow = prevOverflow;
      returnTarget?.focus();
    };
  }, [viewerOpen, sorted.length]);

  if (sorted.length === 0) {
    return (
      <div className="listing-gallery listing-gallery--empty">
        <CardImage
          images={[]}
          alt={listingName}
          placeholderClassName="listing-gallery__placeholder"
          placeholderText="No image available"
        />
      </div>
    );
  }

  const mainPhoto = sorted[0]!;
  const sidePhotos = sorted.slice(1, 5);
  const extraCount = sorted.length - 5;
  const activePhoto = viewerIndex !== null ? sorted[viewerIndex] : undefined;

  return (
    <>
      <div
        className={`listing-gallery${
          sidePhotos.length === 0 ? " listing-gallery--single" : ""
        }`}
      >
        <button
          type="button"
          className="listing-gallery__main"
          aria-label={`View photo 1 of ${sorted.length} for ${listingName}`}
          onClick={(event) => {
            triggerRef.current = event.currentTarget;
            setViewerIndex(0);
          }}
        >
          <img
            src={
              mainPhoto.urls.large ||
              mainPhoto.urls.medium ||
              mainPhoto.urls.thumb
            }
            alt={`${listingName} — photo 1`}
          />
        </button>

        {sidePhotos.length > 0 && (
          <div className="listing-gallery__thumbs">
            {sidePhotos.map((photo, idx) => {
              const photoIndex = idx + 1;
              const isLastThumb = idx === sidePhotos.length - 1;
              return (
                <button
                  key={photo.id}
                  type="button"
                  className="listing-gallery__thumb"
                  aria-label={`View photo ${photoIndex + 1} of ${sorted.length} for ${listingName}`}
                  onClick={(event) => {
                    triggerRef.current = event.currentTarget;
                    setViewerIndex(photoIndex);
                  }}
                >
                  <img
                    src={
                      photo.urls.medium ||
                      photo.urls.thumb ||
                      photo.urls.large
                    }
                    alt={`${listingName} — photo ${photoIndex + 1}`}
                    loading="lazy"
                  />
                  {isLastThumb && extraCount > 0 && (
                    <span className="listing-gallery__more">
                      +{extraCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <dialog
        ref={dialogRef}
        className="listing-viewer"
        aria-label={`${listingName} photos`}
        onCancel={() => setViewerIndex(null)}
        onClose={() => setViewerIndex(null)}
      >
        {activePhoto && viewerIndex !== null && (
          <div className="listing-viewer__inner">
            <header className="listing-viewer__header">
              <span className="listing-viewer__counter">
                Photo {viewerIndex + 1} of {sorted.length}
              </span>
              <button
                type="button"
                className="listing-viewer__close"
                aria-label="Close photo viewer"
                onClick={() => setViewerIndex(null)}
              >
                ×
              </button>
            </header>
            <div className="listing-viewer__stage">
              {sorted.length > 1 && (
                <button
                  type="button"
                  className="listing-viewer__nav"
                  aria-label="Previous photo"
                  onClick={() =>
                    setViewerIndex(
                      (viewerIndex - 1 + sorted.length) % sorted.length,
                    )
                  }
                >
                  ‹
                </button>
              )}
              <img
                className="listing-viewer__image"
                src={
                  activePhoto.urls.large ||
                  activePhoto.urls.medium ||
                  activePhoto.urls.thumb
                }
                alt={`${listingName} — photo ${viewerIndex + 1}`}
              />
              {sorted.length > 1 && (
                <button
                  type="button"
                  className="listing-viewer__nav"
                  aria-label="Next photo"
                  onClick={() =>
                    setViewerIndex((viewerIndex + 1) % sorted.length)
                  }
                >
                  ›
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

export default function ListingDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { session } = useAuth();
  return (
    <ListingDetailContent
      key={`${id}:${session?.access_token ?? "guest"}`}
      id={id}
      session={session}
    />
  );
}

function ListingDetailContent({
  id,
  session,
}: {
  id: string;
  session: AuthSession | null;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightedDestinationId = searchParams.get("destination") ?? "";

  const [listingState, setListingState] = useState<ListingLoadState>(() =>
    id ? { status: "loading" } : { status: "not_found" },
  );
  const [commutesState, setCommutesState] = useState<CommutesLoadState>({
    status: "loading",
  });
  const [similarListings, setSimilarListings] = useState<HousingOption[]>([]);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [inquiryPending, setInquiryPending] = useState(false);
  const [inquiryError, setInquiryError] = useState("");

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    fetchListing(id, session)
      .then((listing) => {
        if (!cancelled) {
          setListingState({ status: "success", listing });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const status = (error as { status?: number })?.status;
        if (status === 404) {
          setListingState({ status: "not_found" });
        } else {
          setListingState({
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Unable to load this listing.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id, session]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    fetchCommutes(id, session, highlightedDestinationId)
      .then((commutes) => {
        if (!cancelled) {
          setCommutesState({ status: "success", commutes });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCommutesState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Commute estimates are unavailable",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, session, highlightedDestinationId]);

  async function retryListing() {
    if (!id) return;
    setListingState({ status: "loading" });
    try {
      const listing = await fetchListing(id, session);
      setListingState({ status: "success", listing });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 404) {
        setListingState({ status: "not_found" });
      } else {
        setListingState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Unable to load this listing.",
        });
      }
    }
  }

  async function retryCommutes() {
    if (!id) return;
    setCommutesState({ status: "loading" });
    try {
      const commutes = await fetchCommutes(id, session, highlightedDestinationId);
      setCommutesState({ status: "success", commutes });
    } catch (error) {
      setCommutesState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Commute estimates are unavailable",
      });
    }
  }

  async function handleAskLandlord(listingId: string) {
    if (!session || inquiryPending) return;
    setInquiryPending(true);
    setInquiryError("");
    try {
      const conversation = await startConversation(session, {
        listing_id: listingId,
      });
      navigate(`/messages/${encodeURIComponent(conversation.id)}`, {
        state: { focusComposer: true },
      });
    } catch (error) {
      setInquiryError(
        error instanceof Error
          ? error.message
          : "Unable to start conversation. Please try again.",
      );
    } finally {
      setInquiryPending(false);
    }
  }

  const currentListing =
    listingState.status === "success" ? listingState.listing : null;

  useEffect(() => {
    if (!currentListing) return;

    let cancelled = false;
    fetchSimilarListings(currentListing, session)
      .then((items) => {
        if (!cancelled) {
          setSimilarListings(items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSimilarListings([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentListing, session]);

  if (listingState.status === "not_found") {
    return <NotFoundPage />;
  }

  if (listingState.status === "loading") {
    return (
      <div className="listing-detail-page">
        <Navigation />
        <main className="listing-detail__main">
          <Link className="listing-detail__back" to="/explore">
            ← Back to Explore
          </Link>
          <p className="listing-detail__status" role="status">
            Loading listing…
          </p>
        </main>
      </div>
    );
  }

  if (listingState.status === "error") {
    return (
      <div className="listing-detail-page">
        <Navigation />
        <main className="listing-detail__main">
          <Link className="listing-detail__back" to="/explore">
            ← Back to Explore
          </Link>
          <div className="listing-detail__error" role="alert">
            <p>{listingState.message}</p>
            <button
              type="button"
              className="secondary"
              onClick={() => void retryListing()}
            >
              Retry
            </button>
          </div>
        </main>
      </div>
    );
  }

  const { listing } = listingState;
  const amenityGroups = groupAmenities(listing.amenities);
  const sortedCommutes =
    commutesState.status === "success"
      ? [...commutesState.commutes].sort(
          (a, b) => a.distance_km - b.distance_km,
        )
      : [];
  const mapDestinations = sortedCommutes.map(commuteToDestination);

  const propertyFacts: { label: string; value: string | null }[] = [
    { label: "Housing type", value: housingTypeLabel(listing.housing_type) },
    { label: "Bedrooms", value: String(listing.bedrooms) },
    { label: "Bathrooms", value: String(listing.bathrooms) },
    { label: "Size (m²)", value: `${listing.size_m2} m²` },
    {
      label: "Cost per m²",
      value:
        listing.cost_per_m2 != null ? `${money(listing.cost_per_m2)} / m²` : null,
    },
    { label: "Rent", value: money(listing.rent) },
    { label: "Utilities", value: money(listing.utilities) },
    { label: "Internet", value: money(listing.internet) },
    { label: "Monthly total", value: money(listing.total) },
    {
      label: "Deposit",
      value: listing.deposit != null ? money(listing.deposit) : null,
    },
    {
      label: "Available from",
      value:
        listing.available_from != null
          ? formatDate(listing.available_from)
          : null,
    },
    {
      label: "Listed on",
      value:
        listing.published_at != null ? formatDate(listing.published_at) : null,
    },
    {
      label: "Last updated",
      value: listing.updated_at != null ? formatDate(listing.updated_at) : null,
    },
  ];
  const visibleFacts = propertyFacts.filter(
    (row): row is { label: string; value: string } => row.value !== null,
  );

  const hasLongDescription =
    typeof listing.description === "string" &&
    isLongDescription(listing.description);

  const showAffordability =
    Boolean(session) && listing.budget_status !== "no_budget";

  return (
    <div className="listing-detail-page">
      <Navigation />

      <main className="listing-detail__main">
        <Link className="listing-detail__back" to="/explore">
          ← Back to Explore
        </Link>

        <PhotoGallery images={listing.images} listingName={listing.name} />

        <div className="listing-detail__layout">
          <aside className="listing-summary" aria-label="Monthly cost summary">
            <div className="listing-summary__header">
              <div>
                <p className="listing-summary__total">
                  <strong>{money(listing.total)}</strong> <span>/ month</span>
                </p>
                <p className="listing-summary__scope">
                  Rent, utilities and internet
                </p>
              </div>
              <div className="listing-summary__save">
                <FavoriteButton housingId={listing.id} name={listing.name} />
              </div>
            </div>

            {showAffordability ? (
              <HousingAffordability option={listing} />
            ) : (
              <p className="listing-summary__budget-prompt">
                <Link to={session ? "/budget" : "/login"}>Set a budget</Link>
              </p>
            )}

            {!listing.owner && (
              <p className="messages-thread__hint">
                No landlord is linked to this listing. Messaging is unavailable.
              </p>
            )}
            {listing.owner && !session && (
              <Link
                className="listing-message-link"
                to="/login"
                state={{ from: location.pathname + location.search }}
              >
                Ask the landlord
              </Link>
            )}
            {listing.owner && session && listing.owner.id !== session.user.id && (
              <div className="listing-inquiry">
                <button
                  type="button"
                  className="listing-message-link"
                  disabled={inquiryPending}
                  onClick={() => void handleAskLandlord(listing.id)}
                >
                  {inquiryPending ? "Opening conversation…" : "Ask the landlord"}
                </button>
                {inquiryError && (
                  <p className="listing-inquiry-error" role="alert">
                    {inquiryError}
                  </p>
                )}
              </div>
            )}
            {(listing.deposit != null || listing.available_from != null) && (
              <dl className="listing-summary__facts">
                {listing.deposit != null && (
                  <div>
                    <dt>Deposit</dt>
                    <dd>{money(listing.deposit)}</dd>
                  </div>
                )}
                {listing.available_from != null && (
                  <div>
                    <dt>Available from</dt>
                    <dd>{formatDate(listing.available_from)}</dd>
                  </div>
                )}
              </dl>
            )}
          </aside>

          <div className="listing-detail__content">
            <header className="listing-detail__header">
              {listing.status && listing.status !== "published" && (
                <span className="listing-detail__status-badge">
                  {statusBadgeLabel(listing.status)}
                </span>
              )}
              <h1>{listing.name}</h1>
              <p className="listing-detail__subtitle">
                {listing.location.address}, {listing.location.city} ·{" "}
                {housingTypeLabel(listing.housing_type)}
              </p>
              <p className="listing-detail__quick-facts">
                {listing.bedrooms} bd · {listing.bathrooms} ba ·{" "}
                {listing.size_m2} m²
              </p>
            </header>

            <section
              className="listing-detail__section"
              aria-labelledby="section-about"
            >
              <h2 id="section-about">About this home</h2>
              {listing.description ? (
                <>
                  <p
                    className={`listing-detail__description${
                      hasLongDescription && !descriptionExpanded
                        ? " listing-detail__description--clamped"
                        : ""
                    }`}
                  >
                    {listing.description}
                  </p>
                  {hasLongDescription && (
                    <button
                      type="button"
                      className="listing-detail__toggle"
                      onClick={() =>
                        setDescriptionExpanded((current) => !current)
                      }
                    >
                      {descriptionExpanded ? "Show less" : "Show more"}
                    </button>
                  )}
                </>
              ) : (
                <p className="listing-detail__empty">
                  No description provided.
                </p>
              )}

              {(listing.owner || listing.published_at) && (
                <div className="listing-detail__meta">
                  {listing.owner && (
                    <p>
                      Listed by {listing.owner.name} ·{" "}
                      {listing.owner.listing_count} listings
                    </p>
                  )}
                  {listing.published_at && (
                    <p>Listed {formatDate(listing.published_at)}</p>
                  )}
                </div>
              )}
            </section>

            <section
              className="listing-detail__section"
              aria-labelledby="section-around"
            >
              <h2 id="section-around">Around this home</h2>
              <div className="listing-detail__mini-map">
                <MapPanel
                  options={[listing]}
                  destinations={mapDestinations}
                  selectedHousingId={listing.id}
                  onSelectHousing={() => {}}
                />
              </div>
            </section>

            <section
              className="listing-detail__section"
              aria-labelledby="section-lifestyle"
            >
              <h2 id="section-lifestyle">Lifestyle</h2>
              {amenityGroups.length === 0 ? (
                <p className="listing-detail__empty">
                  The landlord has not listed any amenities.
                </p>
              ) : (
                <div className="listing-amenities">
                  {amenityGroups.map((group) => (
                    <div key={group.key} className="listing-amenities__group">
                      <h3>{group.label}</h3>
                      <ul className="listing-amenities__list">
                        {group.items.map((item) => (
                          <li key={item.id}>{item.name}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section
              className="listing-detail__section"
              aria-labelledby="section-schools"
            >
              <h2 id="section-schools">Schools</h2>
              {commutesState.status === "loading" && (
                <div
                  className="listing-schools__skeleton"
                  role="status"
                  aria-label="Loading commute estimates"
                >
                  {[1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className="listing-schools__skeleton-row"
                    />
                  ))}
                </div>
              )}

              {commutesState.status === "error" && (
                <div className="listing-schools__error" role="alert">
                  <p>Commute estimates are unavailable</p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void retryCommutes()}
                  >
                    Retry
                  </button>
                </div>
              )}

              {commutesState.status === "success" && (
                <>
                  <table className="listing-schools__table">
                    <thead>
                      <tr>
                        <th scope="col">Campus</th>
                        <th scope="col">Distance</th>
                        <th scope="col">Walk</th>
                        <th scope="col">Cycle</th>
                        <th scope="col">Bus / tram</th>
                        <th scope="col">Car</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedCommutes.map((commute) => {
                        const highlighted =
                          Boolean(highlightedDestinationId) &&
                          commute.destination.id === highlightedDestinationId;
                        return (
                          <tr
                            key={commute.destination.id}
                            className={
                              highlighted
                                ? "listing-schools__row--highlighted"
                                : undefined
                            }
                            data-highlighted={highlighted ? "true" : undefined}
                          >
                            <th scope="row">
                              <span className="listing-schools__campus">
                                {commute.destination.campus}
                              </span>
                              <span className="listing-schools__institution">
                                {commute.destination.institution}
                              </span>
                            </th>
                            <td data-label="Distance">
                              {commute.distance_km} km
                            </td>
                            <td data-label="Walk">
                              {commute.walking_minutes} min
                            </td>
                            <td data-label="Cycle">
                              {commute.cycling_minutes} min
                            </td>
                            <td data-label="Bus / tram">
                              {commute.transit_minutes} min
                            </td>
                            <td data-label="Car">
                              {commute.driving_minutes} min
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="listing-schools__note">
                    Estimated from straight-line distance and average speeds,
                    not timetables.
                  </p>
                </>
              )}
            </section>

            <section
              className="listing-detail__section"
              aria-labelledby="section-details"
            >
              <h2 id="section-details">Property details</h2>
              <dl className="listing-facts">
                {visibleFacts.map((fact) => (
                  <div key={fact.label} className="listing-facts__row">
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {similarListings.length > 0 && (
              <section
                className="listing-detail__section"
                aria-labelledby="section-similar"
              >
                <h2 id="section-similar">Similar homes</h2>
                <div className="listing-similar__grid">
                  {similarListings.map((item) => (
                    <HomeHousingCard
                      key={item.id}
                      option={item}
                      href={listingDetailHref(
                        item.id,
                        highlightedDestinationId || undefined,
                      )}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
