import { useState, type Ref } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import {
  formatListingDate,
  housingTypeLabel,
  listingDetailHref,
  money,
  type HousingImage,
  type HousingOption,
} from "../lib/housing";
import { startConversation } from "../services/messagingService";
import Badge from "./Badge";
import FavoriteButton from "./FavoriteButton";
import "./HomeListingCard.css";

export type HomeListingCardProps = {
  option: HousingOption;
  priority?: "high" | "eager" | "lazy";
  titleLinkRef?: Ref<HTMLAnchorElement>;
  returnTo?: string;
};

const CARD_IMAGE_SIZES =
  "(max-width: 599px) 100vw, (max-width: 959px) 50vw, (max-width: 1279px) 33vw, 300px";

function localTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseAvailableDateIso(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() === year &&
      probe.getUTCMonth() === month - 1 &&
      probe.getUTCDate() === day
    ) {
      return trimmed;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const day = String(parsed.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

type CoverImage = {
  image: HousingImage;
  primaryUrl: string;
  srcSet?: string;
};

function selectCoverImage(images: HousingImage[]): CoverImage | null {
  const sorted = [...images].sort((a, b) => a.display_order - b.display_order);

  for (const image of sorted) {
    const medium = image.urls.medium.trim();
    const large = image.urls.large.trim();
    const thumb = image.urls.thumb.trim();
    const primaryUrl = medium || large || thumb;
    if (!primaryUrl) {
      continue;
    }

    const srcSetParts: string[] = [];
    const seen = new Set<string>();
    if (thumb) {
      srcSetParts.push(`${thumb} 320w`);
      seen.add(thumb);
    }
    if (medium && !seen.has(medium)) {
      srcSetParts.push(`${medium} 1024w`);
      seen.add(medium);
    }

    return {
      image,
      primaryUrl,
      srcSet: srcSetParts.length > 0 ? srcSetParts.join(", ") : undefined,
    };
  }

  return null;
}

function HomePlaceholderIcon() {
  return (
    <svg
      className="home-card__placeholder-icon"
      viewBox="0 0 24 24"
      width="44"
      height="44"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
    </svg>
  );
}

function AvailableCheckIcon() {
  return (
    <svg
      className="home-card__badge-icon"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.2 8.5l3 3 6.6-6.8" />
    </svg>
  );
}

function PhotoCountIcon() {
  return (
    <svg
      className="home-card__photo-count-icon"
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="4" width="9.5" height="9.5" rx="1.5" />
      <path d="M5 4V2.8A1.3 1.3 0 0 1 6.3 1.5h6.9a1.3 1.3 0 0 1 1.3 1.3v6.9a1.3 1.3 0 0 1-1.3 1.3H11.5" />
    </svg>
  );
}

export default function HomeListingCard({
  option,
  priority = "lazy",
  titleLinkRef,
  returnTo,
}: HomeListingCardProps) {
  const { session } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const cover = selectCoverImage(option.images);
  const showImage = cover !== null && failedSrc !== cover.primaryUrl;

  const todayIso = localTodayIso();
  const availableIso = parseAvailableDateIso(option.available_from);
  const isAvailableNow = availableIso !== null && availableIso <= todayIso;
  const futureAvailableLabel =
    availableIso !== null && availableIso > todayIso
      ? formatListingDate(option.available_from)
      : null;

  const isOwnListing =
    session !== null &&
    option.owner != null &&
    option.owner.id === session.user.id;

  const hasNoDeposit = option.deposit === 0;
  const hasSauna =
    !hasNoDeposit &&
    option.amenities.some((a) => a.name.trim().toLowerCase() === "sauna");

  const facts: string[] = [
    option.bedrooms === 0 ? "Studio" : `${option.bedrooms} bd`,
    `${option.bathrooms} ba`,
    `${option.size_m2} m²`,
  ];
  if (futureAvailableLabel) {
    facts.push(`From ${futureAvailableLabel}`);
  }

  const loginReturnTo = returnTo ?? `${location.pathname}${location.search}`;

  async function handleContact() {
    if (!session || pending) {
      return;
    }

    setPending(true);
    setContactError(null);
    try {
      const conversation = await startConversation(session, {
        listing_id: option.id,
      });
      navigate(`/messages/${encodeURIComponent(conversation.id)}`, {
        state: { focusComposer: true },
      });
    } catch (error) {
      setContactError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : "Unable to start conversation. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="home-card">
      <div className="home-card__media">
        {showImage ? (
          <img
            className="home-card__image"
            src={cover.primaryUrl}
            srcSet={cover.srcSet}
            sizes={cover.srcSet ? CARD_IMAGE_SIZES : undefined}
            width={cover.image.width || 400}
            height={cover.image.height || 300}
            alt={option.name}
            decoding="async"
            loading={priority === "high" || priority === "eager" ? "eager" : "lazy"}
            fetchPriority={priority === "high" ? "high" : undefined}
            onError={() => setFailedSrc(cover.primaryUrl)}
          />
        ) : (
          <div className="home-card__placeholder">
            <HomePlaceholderIcon />
          </div>
        )}

        {isAvailableNow && (
          <span className="home-card__badge home-card__badge--available">
            <AvailableCheckIcon />
            Available now
          </span>
        )}

        <FavoriteButton housingId={option.id} name={option.name} />

        {isOwnListing && (
          <span className="home-card__badge home-card__badge--own">
            Your listing
          </span>
        )}

        {option.images.length >= 2 && (
          <span
            className="home-card__photo-count"
            role="img"
            aria-label={`${option.images.length} photos`}
          >
            <PhotoCountIcon />
            <span>{option.images.length}</span>
          </span>
        )}
      </div>

      <div className="home-card__body">
        <div className="home-card__chips">
          <span
            className={`home-card__chip home-card__chip--${option.housing_type}`}
          >
            {housingTypeLabel(option.housing_type)}
          </span>
          {hasNoDeposit && (
            <span className="home-card__chip home-card__chip--nodeposit">
              No deposit
            </span>
          )}
          {hasSauna && (
            <span className="home-card__chip home-card__chip--sauna">Sauna</span>
          )}
          {option.budget_status === "within" && (
            <Badge variant="within" label="Within budget" />
          )}
          {option.budget_status === "over" && (
            <Badge variant="over" label="Over budget" />
          )}
        </div>

        <p className="home-card__price">
          <strong className="home-card__price-amount">
            {money(option.total)}
          </strong>{" "}
          <span className="home-card__price-unit">/ month</span>
        </p>

        <p className="home-card__breakdown">
          Rent {money(option.rent)} + utilities {money(option.utilities)} + net{" "}
          {money(option.internet)}
        </p>

        <h3 className="home-card__title">
          <Link
            ref={titleLinkRef}
            className="home-card__title-link"
            to={listingDetailHref(option.id)}
          >
            {option.name}
          </Link>
        </h3>

        <p className="home-card__address">
          {option.location.address}, {option.location.city}
        </p>

        <p className="home-card__facts">{facts.join(" · ")}</p>

        {option.owner != null && (
          <p className="home-card__owner">Listed by {option.owner.name}</p>
        )}

        <div className="home-card__footer">
          <div className="home-card__footer-row">
            {option.owner == null ? (
              <span className="home-card__no-owner">
                No landlord linked
                <span className="visually-hidden">
                  . Messaging is unavailable for this home.
                </span>
              </span>
            ) : !session ? (
              <Link
                className="home-card__cta"
                to="/login"
                state={{ from: loginReturnTo }}
                aria-label={`Message the landlord of ${option.name}`}
              >
                Message landlord
              </Link>
            ) : isOwnListing ? (
              <Link className="home-card__manage" to="/housing">
                Manage
              </Link>
            ) : (
              <button
                type="button"
                className="home-card__cta"
                disabled={pending}
                aria-label={`Message the landlord of ${option.name}`}
                onClick={() => void handleContact()}
              >
                {pending ? "Opening…" : "Message landlord"}
              </button>
            )}

            <span className="home-card__details-cue" aria-hidden="true">
              View details →
            </span>
          </div>

          {contactError && (
            <p className="home-card__contact-error" role="alert">
              {contactError}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
