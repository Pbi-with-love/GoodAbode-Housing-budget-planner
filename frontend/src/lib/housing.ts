// Client-side types and helpers for the housing/budget backend. The backend is
// the source of truth for totals and budget status; these helpers only parse and
// format what it returns.

export type BudgetStatus = "no_budget" | "within" | "over";

export type FormStatus = "idle" | "submitting" | "error" | "success";

export const HOUSING_TYPES = [
  { value: "studio", label: "Studio" },
  { value: "private_apartment", label: "Private apartment" },
  { value: "shared_apartment", label: "Shared apartment / room" },
  { value: "family_apartment", label: "Family apartment" },
] as const;

export type HousingType = (typeof HOUSING_TYPES)[number]["value"];

function isHousingType(value: unknown): value is HousingType {
  return HOUSING_TYPES.some((housingType) => housingType.value === value);
}

export type HousingLocation = {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
};

export type HousingImageUrls = {
  thumb: string;
  medium: string;
  large: string;
};

export type HousingImage = {
  id: string;
  urls: HousingImageUrls;
  width: number;
  height: number;
  display_order: number;
};

export type AmenityCategory = "basic" | "kitchen" | "building" | "outdoor" | "safety";

export type Amenity = {
  id: string;
  name: string;
  key?: string;
  category?: AmenityCategory | (string & {});
  icon?: string | null;
};

/** An entry of the public amenity catalogue (`GET /api/amenities`). */
export type CatalogueAmenity = {
  id: string;
  key: string;
  name: string;
  category: AmenityCategory;
  icon: string | null;
};

export const AMENITY_CATEGORIES = ["basic", "kitchen", "building", "outdoor", "safety"] as const;

export type ListingStatus = "draft" | "published" | "rented" | "archived";

export type ListingAction = "publish" | "mark-rented" | "archive";

export type ListingStats = {
  listing_id: string;
  saves: number;
  enquiries: number;
  unread_enquiries: number;
};

const LISTING_STATUSES = ["draft", "published", "rented", "archived"] as const;

export type PublicUser = {
  id: string;
  name: string;
  avatar_url: string | null;
  listing_count: number;
};

export type Commute = {
  destination: {
    id: string;
    institution: string;
    campus: string;
    display_name: string;
    address: string;
    latitude: number;
    longitude: number;
  };
  distance_km: number;
  walking_minutes: number;
  cycling_minutes: number;
  transit_minutes: number;
  driving_minutes: number;
};

// Preferences the backend can answer: how close a home is to everyday services.
export const PLACE_CATEGORIES = [
  { value: "transport", label: "Public transport", description: "Tram and bus stops", color: "#1f6f8b" },
  { value: "grocery", label: "Grocery stores", description: "Supermarkets and shops", color: "#3d7a35" },
  { value: "hospital", label: "Hospitals", description: "Hospitals and health centres", color: "#a02f31" },
  { value: "kindergarten", label: "Kindergartens", description: "Daycare centres", color: "#7a4a8f" },
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number]["value"];

/** Label and marker colour of a service category, shared by the map and its legend. */
export function placeCategoryStyle(category: PlaceCategory): {
  label: string;
  color: string;
} {
  const match = PLACE_CATEGORIES.find((item) => item.value === category);

  return match
    ? { label: match.label, color: match.color }
    : { label: category, color: "#62544b" };
}

export const NEARBY_RADII = [
  { value: "300", label: "300 m" },
  { value: "500", label: "500 m" },
  { value: "800", label: "800 m" },
  { value: "1200", label: "1.2 km" },
  { value: "2000", label: "2 km" },
] as const;

export const DEFAULT_NEARBY_RADIUS = "800";

export type Place = {
  id: string;
  name: string;
  category: PlaceCategory;
  address: string;
  latitude: number;
  longitude: number;
};

/** The nearest place of one category; the backend computes distance and walk time. */
export type NearbyPlace = {
  category: PlaceCategory;
  place: Place;
  distance_m: number;
  walking_minutes: number;
};

export type Recommendation = {
  score: number;
  matched: PlaceCategory[];
  reasons: string[];
};

// The v2 listing (still called a housing option in the views). Lifecycle and
// owner fields are optional so views and fixtures that only need the cost data
// keep working, and they are validated when the backend sends them.
export type HousingOption = {
  id: string;
  location: HousingLocation;
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  housing_type: HousingType;
  description: string | null;
  images: HousingImage[];
  amenities: Amenity[];
  total: number;
  budget_status: BudgetStatus;
  remaining?: number;
  over_by?: number;
  owner?: PublicUser | null;
  status?: ListingStatus;
  deposit?: number | null;
  available_from?: string | null;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
  cost_per_m2?: number;
  commute?: Commute;
  nearby?: NearbyPlace[];
};

/** A listing with the backend's ranking (`GET /api/listings/recommended`). */
export type RecommendedOption = HousingOption & {
  recommendation: Recommendation;
};

export type RecommendationPage = {
  preferences: { near: PlaceCategory[]; max_nearby_m: number; budget?: number };
  items: RecommendedOption[];
  total: number;
};

export type BudgetSuccess = { amount: number; message: string };

export function isBudgetSuccess(value: unknown): value is BudgetSuccess {
  return (
    typeof value === "object" &&
    value !== null &&
    "amount" in value &&
    typeof value.amount === "number" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function isHousingLocation(value: unknown): value is HousingLocation {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.address === "string" &&
    typeof value.city === "string" &&
    typeof value.postal_code === "string" &&
    typeof value.country === "string" &&
    typeof value.latitude === "number" &&
    typeof value.longitude === "number"
  );
}

function isHousingImage(value: unknown): value is HousingImage {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    isRecord(value.urls) &&
    typeof value.urls.thumb === "string" &&
    typeof value.urls.medium === "string" &&
    typeof value.urls.large === "string" &&
    typeof value.width === "number" &&
    typeof value.height === "number" &&
    typeof value.display_order === "number"
  );
}
function isAmenity(value: unknown): value is Amenity {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    isOptionalString(value.key) &&
    isOptionalString(value.category) &&
    isOptionalString(value.icon)
  );
}

function isCatalogueAmenity(value: unknown): value is CatalogueAmenity {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.key === "string" &&
    typeof value.name === "string" &&
    AMENITY_CATEGORIES.some((category) => category === value.category) &&
    (typeof value.icon === "string" || value.icon === null)
  );
}

function isListingStatus(value: unknown): value is ListingStatus {
  return LISTING_STATUSES.some((status) => status === value);
}

function isPublicUser(value: unknown): value is PublicUser {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (typeof value.avatar_url === "string" || value.avatar_url === null) &&
    typeof value.listing_count === "number"
  );
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isOptionalNumber(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "number";
}

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return PLACE_CATEGORIES.some((category) => category.value === value);
}

function isPlace(value: unknown): value is Place {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    isPlaceCategory(value.category) &&
    typeof value.address === "string" &&
    typeof value.latitude === "number" &&
    typeof value.longitude === "number"
  );
}

function isNearbyPlace(value: unknown): value is NearbyPlace {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isPlaceCategory(value.category) &&
    isPlace(value.place) &&
    typeof value.distance_m === "number" &&
    typeof value.walking_minutes === "number"
  );
}

function isRecommendation(value: unknown): value is Recommendation {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.score === "number" &&
    Array.isArray(value.matched) &&
    value.matched.every(isPlaceCategory) &&
    Array.isArray(value.reasons) &&
    value.reasons.every((reason) => typeof reason === "string")
  );
}

function isRecommendedOption(value: unknown): value is RecommendedOption {
  if (!isRecord(value)) {
    return false;
  }

  const recommendation = value.recommendation;
  return isHousingOption(value) && isRecommendation(recommendation);
}

function isCommute(value: unknown): value is Commute {
  if (!isRecord(value) || !isRecord(value.destination)) {
    return false;
  }

  const { destination } = value;

  return (
    typeof destination.id === "string" &&
    typeof destination.institution === "string" &&
    typeof destination.campus === "string" &&
    typeof destination.display_name === "string" &&
    typeof destination.address === "string" &&
    typeof destination.latitude === "number" &&
    typeof destination.longitude === "number" &&
    typeof value.distance_km === "number" &&
    typeof value.walking_minutes === "number" &&
    typeof value.cycling_minutes === "number" &&
    typeof value.transit_minutes === "number" &&
    typeof value.driving_minutes === "number"
  );
}

export function isHousingOption(value: unknown): value is HousingOption {
  if (!isRecord(value)) {
    return false;
  }

  const validStatus =
    value.budget_status === "no_budget" ||
    value.budget_status === "within" ||
    value.budget_status === "over";

  const validLifecycle =
    (value.status === undefined || isListingStatus(value.status)) &&
    (value.owner === undefined || value.owner === null || isPublicUser(value.owner)) &&
    isOptionalNumber(value.deposit) &&
    isOptionalString(value.available_from) &&
    isOptionalString(value.published_at) &&
    isOptionalString(value.created_at) &&
    isOptionalString(value.updated_at) &&
    isOptionalNumber(value.cost_per_m2) &&
    (value.commute === undefined || isCommute(value.commute)) &&
    (value.nearby === undefined ||
      (Array.isArray(value.nearby) && value.nearby.every(isNearbyPlace)));

  return (
    typeof value.id === "string" &&
    isHousingLocation(value.location) &&
    typeof value.name === "string" &&
    typeof value.rent === "number" &&
    typeof value.utilities === "number" &&
    typeof value.internet === "number" &&
    typeof value.bedrooms === "number" &&
    typeof value.bathrooms === "number" &&
    typeof value.size_m2 === "number" &&
    isHousingType(value.housing_type) &&
    (typeof value.description === "string" || value.description === null) &&
    Array.isArray(value.images) &&
    value.images.every(isHousingImage) &&
    Array.isArray(value.amenities) &&
    value.amenities.every(isAmenity) &&
    typeof value.total === "number" &&
    validStatus &&
    validLifecycle
  );
}

/** Reads a single listing (`GET /api/listings/{id}` and the write responses). */
export function readListing(value: unknown): HousingOption | null {
  return isHousingOption(value) ? value : null;
}

/** Reads the commute estimates (`GET /api/distance?housing_id={id}`). */
export function readCommutes(value: unknown): Commute[] {
  if (
    !isRecord(value) ||
    !Array.isArray(value.distances) ||
    !value.distances.every(isCommute)
  ) {
    throw new Error("The server returned an invalid commute response.");
  }

  return value.distances;
}

/** Builds the listing detail path, carrying an active destination when set. */
export function listingDetailHref(
  housingId: string,
  destinationId?: string | null,
): string {
  const base = `/listings/${encodeURIComponent(housingId)}`;
  return destinationId
    ? `${base}?destination=${encodeURIComponent(destinationId)}`
    : base;
}

/** Reads the public amenity catalogue (`GET /api/amenities`). */
export function readCatalogueAmenities(value: unknown): CatalogueAmenity[] {
  if (!Array.isArray(value) || !value.every(isCatalogueAmenity)) {
    throw new Error("The server returned an invalid amenity catalogue.");
  }

  return value;
}

export type OptionPage = {
  items: HousingOption[];
  page: number;
  page_size: number;
  total: number;
};

/** Reads the backend page `{ items, page, page_size, total }`. */
export function readOptionPage(value: unknown): OptionPage {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== "number" ||
    typeof value.page_size !== "number" ||
    typeof value.total !== "number"
  ) {
    throw new Error("The server returned an invalid housing options response.");
  }

  if (!value.items.every(isHousingOption)) {
    throw new Error("The server returned an invalid housing option.");
  }

  return value as OptionPage;
}

/** Reads the ranked recommendations (`GET /api/listings/recommended`). */
export function readRecommendations(value: unknown): RecommendationPage {
  if (!isRecord(value) || !isRecord(value.preferences) || !Array.isArray(value.items)) {
    throw new Error("The server returned an invalid recommendation response.");
  }

  const { preferences } = value;
  const validPreferences =
    Array.isArray(preferences.near) &&
    preferences.near.every(isPlaceCategory) &&
    typeof preferences.max_nearby_m === "number" &&
    (preferences.budget === undefined || typeof preferences.budget === "number");

  if (!validPreferences || typeof value.total !== "number") {
    throw new Error("The server returned an invalid recommendation response.");
  }

  if (!value.items.every(isRecommendedOption)) {
    throw new Error("The server returned an invalid recommended housing option.");
  }

  return value as RecommendationPage;
}

export function readBudget(value: unknown): number | null {
  if (typeof value !== "object" || value === null || !("amount" in value)) {
    return null;
  }
  const amount = (value as { amount: unknown }).amount;
  return typeof amount === "number" ? amount : null;
}

export function readErrorMessage(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "That did not work. Please try again.";
}

const EURO_WHOLE = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const EURO_CENTS = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

/** Formats euros with a thousands separator; cents only when the amount has them (€1,115, €14.50). */
export function money(value: number): string {
  return (Number.isInteger(value) ? EURO_WHOLE : EURO_CENTS).format(value);
}

/** Human-readable label for a housing type value. */
export function housingTypeLabel(type: HousingType): string {
  const match = HOUSING_TYPES.find((item) => item.value === type);
  return match ? match.label : type;
}

const LISTING_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats an ISO date (`YYYY-MM-DD`) or timestamp in UTC, e.g. "1 Jan 2027". */
export function formatListingDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00Z`
    : trimmed;
  const parsed = new Date(normalized);

  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }

  return LISTING_DATE_FORMAT.format(parsed);
}

function isListingStats(value: unknown): value is ListingStats {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.listing_id === "string" &&
    typeof value.saves === "number" &&
    Number.isFinite(value.saves) &&
    typeof value.enquiries === "number" &&
    Number.isFinite(value.enquiries) &&
    typeof value.unread_enquiries === "number" &&
    Number.isFinite(value.unread_enquiries)
  );
}

/** Reads `GET /api/me/listings/stats`, returning null if the payload is unexpected. */
export function readListingStats(value: unknown): ListingStats[] | null {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    return null;
  }

  if (!value.items.every(isListingStats)) {
    return null;
  }

  return value.items;
}

/**
 * The backend prefixes every validation error with the field it refers to
 * (for example "Rent is required."), so only the offending input is marked
 * invalid instead of all of them.
 */
export function invalidOptionField(message: string): string | null {
  for (const label of ["Name", "Rent", "Utilities", "Internet"]) {
    if (message.startsWith(label)) {
      return label.toLowerCase();
    }
  }
  return null;
}
