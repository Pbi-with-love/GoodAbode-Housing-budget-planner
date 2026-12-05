import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { AuthSession } from "../lib/auth";
import {
  formatListingDate,
  housingTypeLabel,
  money,
  type HousingOption,
  type ListingAction,
  type ListingStatus,
  type ListingStats,
} from "../lib/housing";
import { evaluateListingReadiness } from "../lib/listingReadiness";
import CardImage from "./CardImage";
import ListingPhotos from "./ListingPhotos";
import OverflowMenu, { type OverflowMenuItem } from "./OverflowMenu";
import "./LandlordListingCard.css";

export type LandlordListingCardProps = {
  option: HousingOption;
  session: AuthSession | null;
  canManage: boolean;
  allowedActions: ListingAction[];
  stats?: ListingStats | null;
  showOwner?: boolean;
  busy?: boolean;
  deleting?: boolean;
  errorMessage?: string | null;
  onTransition: (id: string, action: ListingAction) => void;
  onEdit: (option: HousingOption) => void;
  onDelete: (id: string) => void;
  onPhotosChanged: () => Promise<void>;
};

function CameraIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function CheckIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function PencilIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function KeyIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="M21 2l-9.6 9.6" />
      <path d="M15.5 7.5l3 3L22 7l-3-3" />
    </svg>
  );
}

function ArchiveIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <polyline points="21 8 21 21 3 21 3 8" />
      <rect x="1" y="3" width="22" height="5" />
      <line x1="10" y1="12" x2="14" y2="12" />
    </svg>
  );
}

function PinIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function CalendarIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ChecklistIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function BookmarkIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function MessageIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

const STATUS_META: Record<
  ListingStatus,
  { label: string; className: string; renderIcon: () => ReactNode }
> = {
  published: {
    label: "Published",
    className: "landlord-card__status--published",
    renderIcon: () => <CheckIcon size={14} />,
  },
  draft: {
    label: "Draft",
    className: "landlord-card__status--draft",
    renderIcon: () => <PencilIcon size={14} />,
  },
  rented: {
    label: "Rented",
    className: "landlord-card__status--rented",
    renderIcon: () => <KeyIcon size={14} />,
  },
  archived: {
    label: "Archived",
    className: "landlord-card__status--archived",
    renderIcon: () => <ArchiveIcon size={14} />,
  },
};

export default function LandlordListingCard({
  option,
  session,
  canManage,
  allowedActions,
  stats,
  showOwner = false,
  busy = false,
  deleting = false,
  errorMessage,
  onTransition,
  onEdit,
  onDelete,
  onPhotosChanged,
}: LandlordListingCardProps) {
  const [photosOpen, setPhotosOpen] = useState(false);
  const photosButtonRef = useRef<HTMLButtonElement | null>(null);
  const photosId = useId();
  const publishHintId = useId();

  function handlePhotosToggle(nextOpen: boolean) {
    setPhotosOpen(nextOpen);
    if (!nextOpen) {
      photosButtonRef.current?.focus();
    }
  }

  const sortedImages = [...option.images].sort(
    (a, b) => a.display_order - b.display_order,
  );
  const readiness = evaluateListingReadiness(option);
  const statusMeta = option.status ? STATUS_META[option.status] : null;

  const trimmedAddress = option.location.address.trim();
  const trimmedCity = option.location.city.trim();
  const addressText = trimmedAddress
    ? trimmedCity
      ? `${trimmedAddress}, ${trimmedCity}`
      : trimmedAddress
    : "Address missing";

  const availableDate = formatListingDate(option.available_from);
  const liveDate =
    option.status === "published" ? formatListingDate(option.published_at) : null;
  const editedDate = !liveDate
    ? formatListingDate(option.updated_at || option.created_at)
    : null;

  const dateParts: string[] = [];
  if (availableDate) {
    dateParts.push(`Available from ${availableDate}`);
  }
  if (liveDate) {
    dateParts.push(`Live since ${liveDate}`);
  } else if (editedDate) {
    dateParts.push(`Last edited ${editedDate}`);
  }

  const isDraftPrimaryPublish =
    option.status === "draft" && allowedActions.includes("publish");
  const showSecondaryPublish =
    option.status === "rented" && allowedActions.includes("publish");
  const hasPublishButton = isDraftPrimaryPublish || showSecondaryPublish;
  const publishBlocked = !readiness.canPublish;
  const isActionDisabled = Boolean(busy || deleting);

  const overflowItems: OverflowMenuItem[] = [];
  if (allowedActions.includes("archive")) {
    overflowItems.push({
      id: "archive",
      label: "Archive",
      onSelect: () => onTransition(option.id, "archive"),
      disabled: isActionDisabled,
    });
  }
  overflowItems.push({
    id: "delete",
    label: deleting ? "Deleting…" : "Delete",
    destructive: true,
    onSelect: () => onDelete(option.id),
    disabled: isActionDisabled,
  });

  const progressPercent =
    readiness.total > 0
      ? Math.round((readiness.completed / readiness.total) * 100)
      : 0;

  return (
    <article
      className="landlord-card"
      aria-busy={busy || deleting || undefined}
    >
      <div className="landlord-card__main">
        <div className="landlord-card__media">
          {sortedImages.length > 0 ? (
            <div className="landlord-card__photo-frame">
              <CardImage
                images={sortedImages}
                alt={`${option.name} cover photo`}
                placeholderClassName="landlord-card__media-fallback"
                placeholderText="Photo unavailable"
                loading="lazy"
              />
              <span
                className="landlord-card__photo-count"
                aria-label={`${sortedImages.length} ${sortedImages.length === 1 ? "photo" : "photos"}`}
              >
                <CameraIcon size={14} />
                <span>{sortedImages.length}</span>
              </span>
            </div>
          ) : canManage && session ? (
            <button
              type="button"
              className="landlord-card__photo-placeholder landlord-card__photo-placeholder--action"
              aria-expanded={photosOpen}
              aria-controls={photosId}
              onClick={() => setPhotosOpen(true)}
            >
              <CameraIcon size={20} />
              <span className="landlord-card__placeholder-title">
                Add photos
              </span>
              <span className="landlord-card__placeholder-hint">
                Required to publish
              </span>
            </button>
          ) : (
            <div className="landlord-card__photo-placeholder">
              <CameraIcon size={20} />
              <span className="landlord-card__placeholder-title">
                Add photos
              </span>
              <span className="landlord-card__placeholder-hint">
                Required to publish
              </span>
            </div>
          )}
        </div>

        <div className="landlord-card__content">
          <div className="landlord-card__header">
            <h3 className="landlord-card__title">{option.name}</h3>
            {statusMeta && (
              <span className={`landlord-card__status ${statusMeta.className}`}>
                {statusMeta.renderIcon()}
                <span>{statusMeta.label}</span>
              </span>
            )}
          </div>

          {showOwner && (
            <p className="landlord-card__owner">
              Owner: {option.owner?.name ?? "Unassigned"}
            </p>
          )}

          <div className="landlord-card__pricing">
            <strong className="landlord-card__total">
              {money(option.total)} / month
            </strong>
            <span className="landlord-card__breakdown">
              Rent {money(option.rent)} · Utilities {money(option.utilities)} ·
              Internet {money(option.internet)}
            </span>
          </div>

          <p className="landlord-card__address">
            <PinIcon size={16} />
            <span>{addressText}</span>
          </p>

          <p className="landlord-card__facts">
            {[
              option.bedrooms === 0 ? "Studio" : `${option.bedrooms} bd`,
              `${option.bathrooms} ba`,
              `${option.size_m2} m²`,
              // A studio's type would just repeat "Studio".
              ...(option.bedrooms === 0 && option.housing_type === "studio" ? [] : [housingTypeLabel(option.housing_type)]),
            ].join(" · ")}
          </p>

          {dateParts.length > 0 && (
            <p className="landlord-card__dates">
              <CalendarIcon size={16} />
              <span>{dateParts.join(" · ")}</span>
            </p>
          )}

          <div className="landlord-card__readiness">
            <div className="landlord-card__readiness-row">
              <span
                className={`landlord-card__readiness-label${
                  readiness.isReady
                    ? " landlord-card__readiness-label--ready"
                    : ""
                }`}
              >
                {readiness.isReady ? (
                  <CheckIcon size={16} />
                ) : (
                  <ChecklistIcon size={16} />
                )}
                <span>
                  Ready {readiness.completed}/{readiness.total}
                </span>
              </span>
              <div
                className="landlord-card__progress"
                role="progressbar"
                aria-valuenow={readiness.completed}
                aria-valuemin={0}
                aria-valuemax={readiness.total}
                aria-label={`Listing readiness: ${readiness.completed} of ${readiness.total}`}
              >
                <div
                  className={`landlord-card__progress-fill${
                    readiness.isReady
                      ? " landlord-card__progress-fill--ready"
                      : ""
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {readiness.missing.length > 0 && (
              <p className="landlord-card__readiness-missing">
                Missing: {readiness.missing.map((item) => item.label).join(", ")}
              </p>
            )}
          </div>

          {stats != null && (
            <div className="landlord-card__stats">
              <span className="landlord-card__stat">
                <BookmarkIcon size={16} />
                <span>
                  {stats.saves} {stats.saves === 1 ? "save" : "saves"}
                </span>
              </span>
              <span className="landlord-card__stat">
                <MessageIcon size={16} />
                <span>
                  {stats.enquiries}{" "}
                  {stats.enquiries === 1 ? "enquiry" : "enquiries"}
                </span>
              </span>
              {stats.unread_enquiries > 0 && (
                <Link to="/messages" className="landlord-card__unread">
                  <span
                    className="landlord-card__unread-dot"
                    aria-hidden="true"
                  />
                  <span>{stats.unread_enquiries} unread</span>
                </Link>
              )}
            </div>
          )}

          {errorMessage && (
            <p className="landlord-card__error" role="alert">
              {errorMessage}
            </p>
          )}

          {canManage && (
            <div className="landlord-card__actions-wrap">
              <div className="landlord-card__actions">
                {isDraftPrimaryPublish ? (
                  <>
                    <button
                      type="button"
                      className={`landlord-card__btn landlord-card__btn--primary${
                        publishBlocked ? " landlord-card__btn--blocked" : ""
                      }`}
                      disabled={isActionDisabled || publishBlocked}
                      aria-describedby={
                        publishBlocked ? publishHintId : undefined
                      }
                      onClick={() => onTransition(option.id, "publish")}
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      className="landlord-card__btn landlord-card__btn--secondary"
                      disabled={isActionDisabled}
                      onClick={() => onEdit(option)}
                    >
                      Edit
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="landlord-card__btn landlord-card__btn--primary"
                      disabled={isActionDisabled}
                      onClick={() => onEdit(option)}
                    >
                      Edit
                    </button>
                    {option.status === "published" &&
                      allowedActions.includes("mark-rented") && (
                        <button
                          type="button"
                          className="landlord-card__btn landlord-card__btn--secondary"
                          disabled={isActionDisabled}
                          onClick={() => onTransition(option.id, "mark-rented")}
                        >
                          Mark rented
                        </button>
                      )}
                    {showSecondaryPublish && (
                      <button
                        type="button"
                        className={`landlord-card__btn landlord-card__btn--secondary${
                          publishBlocked ? " landlord-card__btn--blocked" : ""
                        }`}
                        disabled={isActionDisabled || publishBlocked}
                        aria-describedby={
                          publishBlocked ? publishHintId : undefined
                        }
                        onClick={() => onTransition(option.id, "publish")}
                      >
                        Publish
                      </button>
                    )}
                  </>
                )}

                {session && (
                  <button
                    ref={photosButtonRef}
                    type="button"
                    className="landlord-card__btn landlord-card__btn--secondary"
                    aria-expanded={photosOpen}
                    aria-controls={photosId}
                    onClick={() => setPhotosOpen((prev) => !prev)}
                  >
                    Photos ({sortedImages.length})
                  </button>
                )}

                <div className="landlord-card__overflow">
                  <OverflowMenu
                    label={`More actions for ${option.name}`}
                    items={overflowItems}
                  />
                </div>
              </div>

              {hasPublishButton &&
                publishBlocked &&
                readiness.publishBlocker && (
                  <p id={publishHintId} className="landlord-card__publish-hint">
                    {readiness.publishBlocker}
                  </p>
                )}
            </div>
          )}
        </div>
      </div>

      {canManage && session && (
        <div
          id={photosId}
          className="landlord-card__photos-drawer"
          hidden={!photosOpen}
        >
          {photosOpen && (
            <ListingPhotos
              open={photosOpen}
              onToggle={handlePhotosToggle}
              option={option}
              session={session}
              onChanged={onPhotosChanged}
            />
          )}
        </div>
      )}
    </article>
  );
}
