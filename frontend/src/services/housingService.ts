import type { AuthSession } from "../lib/auth";
import {
  readCatalogueAmenities,
  readErrorMessage,
  readListing,
  readListingStats,
  readOptionPage,
  readRecommendations,
  type CatalogueAmenity,
  type HousingOption,
  type HousingType,
  type ListingAction,
  type ListingStats,
  type ListingStatus,
  type PlaceCategory,
  type RecommendationPage,
} from "../lib/housing";
import { authenticatedFetch } from "./authService";

const LISTINGS_API = "/api/listings";
const ME_LISTINGS_API = "/api/me/listings";
const ME_LISTING_STATS_API = "/api/me/listings/stats";
const AMENITIES_API = "/api/amenities";
const PAGE_SIZE = 100;

// The form collects amenity names, while the v2 API takes catalogue ids.
export type HousingDraft = {
  location: {
    address: string;
    city: string;
    postal_code: string;
    country: string;
    latitude: number;
    longitude: number;
  };
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  housing_type: HousingType;
  description?: string;
  amenities: string[];
};

export type HousingUpdate = HousingDraft & {
  id: string;
};

async function readPayload(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

/** An error the API answered with; `status` lets callers react to 403. */
export type HousingRequestError = Error & { status: number };

function requestError(message: string, status: number): HousingRequestError {
  return Object.assign(new Error(message), { status });
}

async function requireSuccess(response: Response): Promise<unknown> {
  const payload = await readPayload(response);

  if (!response.ok) {
    throw requestError(readErrorMessage(payload), response.status);
  }

  return payload;
}

function requireOneListing(payload: unknown): HousingOption {
  const option = readListing(payload);

  if (!option) {
    throw new Error("The server returned an invalid housing option.");
  }

  return option;
}

function pageUrl(page: number): string {
  return `${LISTINGS_API}?page=${page}&page_size=${PAGE_SIZE}`;
}

export async function fetchListing(
  id: string,
  session?: AuthSession | null,
): Promise<HousingOption> {
  const url = `${LISTINGS_API}/${encodeURIComponent(id)}`;
  const response = session
    ? await authenticatedFetch(session, url)
    : await fetch(url);

  return requireOneListing(await requireSuccess(response));
}

function similarQueryUrl(option: HousingOption, withBbox: boolean): string {
  const maxTotal = Math.round(option.total * 1.2 * 100) / 100;
  const params = new URLSearchParams({
    housing_type: option.housing_type,
    max_total: String(maxTotal),
    page_size: "12",
  });

  if (withBbox) {
    const minLng = Math.max(-180, option.location.longitude - 0.06).toFixed(4);
    const minLat = Math.max(-90, option.location.latitude - 0.03).toFixed(4);
    const maxLng = Math.min(180, option.location.longitude + 0.06).toFixed(4);
    const maxLat = Math.min(90, option.location.latitude + 0.03).toFixed(4);
    params.set("bbox", `${minLng},${minLat},${maxLng},${maxLat}`);
  }

  return `${LISTINGS_API}?${params.toString()}`;
}

function rankSimilar(
  items: HousingOption[],
  target: HousingOption,
): HousingOption[] {
  const minTotal = target.total * 0.8;
  return items
    .filter((item) => item.id !== target.id && item.total >= minTotal)
    .sort((a, b) => Math.abs(a.total - target.total) - Math.abs(b.total - target.total));
}

export async function fetchSimilarListings(
  option: HousingOption,
  session?: AuthSession | null,
): Promise<HousingOption[]> {
  async function requestPage(withBbox: boolean): Promise<HousingOption[]> {
    const url = similarQueryUrl(option, withBbox);
    const response = session
      ? await authenticatedFetch(session, url)
      : await fetch(url);
    return readOptionPage(await requireSuccess(response)).items;
  }

  const nearby = rankSimilar(await requestPage(true), option);
  if (nearby.length >= 4) {
    return nearby.slice(0, 4);
  }

  const wider = rankSimilar(await requestPage(false), option);
  const seen = new Set(nearby.map((item) => item.id));
  const merged = [...nearby];

  for (const item of wider) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }

  return merged
    .sort((a, b) => Math.abs(a.total - option.total) - Math.abs(b.total - option.total))
    .slice(0, 4);
}

export async function listHousingOptions(session?: AuthSession | null): Promise<HousingOption[]> {
  // The v2 search is paginated; callers elsewhere still expect the full list,
  // so every page is read here.
  const all: HousingOption[] = [];

  for (let page = 1; ; page++) {
    const url = pageUrl(page);
    const response = session
      ? await authenticatedFetch(session, url)
      : await fetch(url);
    const result = readOptionPage(await requireSuccess(response));
    all.push(...result.items);

    if (all.length >= result.total || result.items.length === 0) {
      return all;
    }
  }
}

export type HousingPreferences = {
  near: PlaceCategory[];
  maxNearbyM: number;
};

/**
 * Ranked listings for the chosen preferences. The backend keeps only homes within
 * the radius of every chosen service and scores what is left, so the result list
 * and the ranking always come from the same rule.
 */
export async function fetchRecommendations(
  preferences: HousingPreferences,
  session?: AuthSession | null,
): Promise<RecommendationPage> {
  const params = new URLSearchParams({
    near: preferences.near.join(","),
    max_nearby_m: String(preferences.maxNearbyM),
    limit: "48",
  });
  const url = `${LISTINGS_API}/recommended?${params.toString()}`;
  const response = session
    ? await authenticatedFetch(session, url)
    : await fetch(url);

  return readRecommendations(await requireSuccess(response));
}

function myListingsUrl(page: number, status?: ListingStatus): string {
  const filter = status ? `&status=${encodeURIComponent(status)}` : "";
  return `${ME_LISTINGS_API}?page=${page}&page_size=${PAGE_SIZE}${filter}`;
}

/**
 * The caller's own listings in every status (landlord or admin). Like the public
 * search, every page is read so callers get the full list.
 */
export async function fetchAdminListings(session: AuthSession): Promise<HousingOption[]> {
  const all: HousingOption[] = [];
  for (let page = 1; ; page++) {
    const response = await authenticatedFetch(session, `/api/admin/listings?page=${page}&page_size=${PAGE_SIZE}`);
    const result = readOptionPage(await requireSuccess(response));
    all.push(...result.items);
    if (all.length >= result.total || result.items.length === 0) return all;
  }
}

export async function uploadListingPhoto(session: AuthSession, id: string, file: File): Promise<void> {
  const body = new FormData(); body.append("file", file);
  await requireSuccess(await authenticatedFetch(session, `${LISTINGS_API}/${encodeURIComponent(id)}/images`, { method: "POST", body }));
}

export async function deleteListingPhoto(session: AuthSession, id: string, imageId: string): Promise<void> {
  await requireSuccess(await authenticatedFetch(session, `${LISTINGS_API}/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`, { method: "DELETE" }));
}

export async function reorderListingPhotos(session: AuthSession, id: string, imageIds: string[]): Promise<void> {
  await requireSuccess(await authenticatedFetch(session, `${LISTINGS_API}/${encodeURIComponent(id)}/images/order`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image_ids: imageIds }),
  }));
}

export async function fetchMyListings(
  session: AuthSession,
  status?: ListingStatus,
): Promise<HousingOption[]> {
  const all: HousingOption[] = [];

  for (let page = 1; ; page++) {
    const response = await authenticatedFetch(session, myListingsUrl(page, status));
    const result = readOptionPage(await requireSuccess(response));
    all.push(...result.items);

    if (all.length >= result.total || result.items.length === 0) {
      return all;
    }
  }
}

/**
 * Optional landlord interest stats (`GET /api/me/listings/stats`).
 * Returns `null` when the endpoint is unavailable, fails, or returns an unexpected
 * payload so the landlord workspace can hide the stats row without breaking.
 */
export async function fetchMyListingStats(
  session: AuthSession,
): Promise<ListingStats[] | null> {
  try {
    const response = await authenticatedFetch(session, ME_LISTING_STATS_API);
    if (!response.ok) {
      return null;
    }

    const payload = await readPayload(response);
    return readListingStats(payload);
  } catch {
    return null;
  }
}

/** Moves a listing through the lifecycle; the API answers the updated listing. */
export async function transitionListing(
  session: AuthSession,
  id: string,
  action: ListingAction,
): Promise<HousingOption> {
  const response = await authenticatedFetch(
    session,
    `${LISTINGS_API}/${encodeURIComponent(id)}/${action}`,
    { method: "POST" },
  );

  return requireOneListing(await requireSuccess(response));
}

let catalogue: Promise<CatalogueAmenity[]> | null = null;

/** Reads the public amenity catalogue once per page load. */
export function fetchAmenities(): Promise<CatalogueAmenity[]> {
  catalogue ??= fetch(AMENITIES_API)
    .then(async (response) => readCatalogueAmenities(await requireSuccess(response)))
    .catch((error: unknown) => {
      catalogue = null;
      throw error;
    });

  return catalogue;
}

async function amenityIdsFor(names: string[]): Promise<string[]> {
  const wanted = [...new Set(names.map((name) => name.trim()).filter(Boolean))];

  if (wanted.length === 0) {
    return [];
  }

  const available = await fetchAmenities();
  const byName = new Map(
    available.flatMap((amenity) => [
      [amenity.name.toLowerCase(), amenity.id] as const,
      [amenity.key.toLowerCase(), amenity.id] as const,
    ]),
  );

  return wanted.map((name) => {
    const id = byName.get(name.toLowerCase());

    if (!id) {
      throw new Error(`Unknown amenity: ${name}.`);
    }

    return id;
  });
}

async function listingInput(draft: HousingDraft) {
  const { amenities, ...fields } = draft;

  return { ...fields, amenity_ids: await amenityIdsFor(amenities) };
}

export async function createHousingOption(
  session: AuthSession,
  draft: HousingDraft,
): Promise<HousingOption> {
  const response = await authenticatedFetch(session, LISTINGS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(await listingInput(draft)),
  });

  return requireOneListing(await requireSuccess(response));
}

export async function updateHousingOption(
  session: AuthSession,
  update: HousingUpdate,
): Promise<HousingOption> {
  const { id, ...draft } = update;
  const response = await authenticatedFetch(
    session,
    `${LISTINGS_API}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(await listingInput(draft)),
    },
  );

  return requireOneListing(await requireSuccess(response));
}

export async function deleteHousingOption(
  session: AuthSession,
  id: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${LISTINGS_API}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new Error(readErrorMessage(payload));
  }
}
