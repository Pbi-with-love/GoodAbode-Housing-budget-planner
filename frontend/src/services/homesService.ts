import type { AuthSession } from "../lib/auth";
import {
  isHousingOption,
  readErrorMessage,
  type HousingOption,
  type HousingType,
} from "../lib/housing";
import { authenticatedFetch } from "./authService";

const BROWSE_API = "/api/listings/browse";

export const HOMES_PAGE_LIMIT = 24;

export const BROWSE_SORTS = [
  "newest",
  "price_asc",
  "price_desc",
  "size_desc",
] as const;

export type BrowseSort = (typeof BROWSE_SORTS)[number];

export type BrowseHomesParams = {
  sort?: BrowseSort;
  housingTypes?: HousingType[];
  availableBy?: string;
  withinBudget?: boolean;
};

export type BrowseHomesPage = {
  items: HousingOption[];
  next_cursor: string | null;
  total: number;
};

export type FetchHomesOptions = {
  cursor?: string | null;
  limit?: number;
  session?: AuthSession | null;
  signal?: AbortSignal;
};

export type HomesRequestError = Error & { status: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requestError(message: string, status: number): HomesRequestError {
  return Object.assign(new Error(message), { status });
}

export function buildBrowseUrl(
  params: BrowseHomesParams,
  options?: { cursor?: string | null; limit?: number },
): string {
  const search = new URLSearchParams();
  search.set("limit", String(options?.limit ?? HOMES_PAGE_LIMIT));

  if (params.sort) {
    search.set("sort", params.sort);
  }

  if (params.housingTypes && params.housingTypes.length > 0) {
    search.set("housing_type", params.housingTypes.join(","));
  }

  const availableBy = params.availableBy?.trim();
  if (availableBy) {
    search.set("available_by", availableBy);
  }

  if (params.withinBudget) {
    search.set("within_budget", "true");
  }

  const cursor = options?.cursor?.trim();
  if (cursor) {
    search.set("cursor", cursor);
  }

  return `${BROWSE_API}?${search.toString()}`;
}

export function readBrowsePage(value: unknown): BrowseHomesPage {
  if (!isRecord(value)) {
    throw new Error("The server returned an invalid homes response.");
  }

  const { items, next_cursor: nextCursor, total } = value;

  const validNextCursor =
    nextCursor === null ||
    (typeof nextCursor === "string" && nextCursor.trim().length > 0);
  const validTotal =
    typeof total === "number" && Number.isFinite(total) && total >= 0;

  if (
    !Array.isArray(items) ||
    !items.every(isHousingOption) ||
    !validNextCursor ||
    !validTotal
  ) {
    throw new Error("The server returned an invalid homes response.");
  }

  return {
    items,
    next_cursor: nextCursor,
    total,
  };
}

export function isInvalidCursorError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const status = (error as { status?: unknown }).status;
  return status === 400 && /invalid cursor/i.test(error.message);
}

export async function fetchHomes(
  params: BrowseHomesParams,
  options: FetchHomesOptions = {},
): Promise<BrowseHomesPage> {
  const url = buildBrowseUrl(params, {
    cursor: options.cursor,
    limit: options.limit,
  });

  const response = options.session
    ? await authenticatedFetch(options.session, url, { signal: options.signal })
    : await fetch(url, { signal: options.signal });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw requestError(readErrorMessage(payload), response.status);
  }

  return readBrowsePage(payload);
}
