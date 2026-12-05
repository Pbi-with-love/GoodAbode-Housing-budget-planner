import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { ListingSearchQuery, type ListingSearch } from './housing.schema.js';

export const BROWSE_SORTS = ['newest', 'price_asc', 'price_desc', 'size_desc'] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

/** The last row of a batch: its sort key as text, and its id as the tie-breaker. */
export interface BrowseAfter {
  key: string;
  id: string;
}

const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 48;
const UNSUPPORTED = ['destination', 'max_commute_min', 'near', 'max_nearby_m'];
const NUMBER_KEY = /^\d{1,12}(\.\d{1,6})?$/;
const TIME_KEY = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;

// The Date round trip rejects days like 31 February; PostgreSQL has no year 0000.
function isTimeKey(key: string): boolean {
  if (!TIME_KEY.test(key) || key.startsWith('0000') || !Number.isFinite(Date.parse(key))) return false;
  return new Date(key).toISOString().slice(0, 19) === key.slice(0, 19);
}

export function encodeBrowseCursor(sort: BrowseSort, key: string, id: string): string {
  return Buffer.from(JSON.stringify([sort, key, id])).toString('base64url');
}

export function decodeBrowseCursor(cursor: unknown, sort: BrowseSort): BrowseAfter {
  try {
    if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw Error();
    const decoded: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(decoded) || decoded.length !== 3 || !decoded.every((v) => typeof v === 'string')) throw Error();
    const [made, key, id] = decoded as [string, string, string];
    const keyOk = sort === 'newest' ? isTimeKey(key) : NUMBER_KEY.test(key);
    if (made !== sort || !keyOk || !z.string().uuid().safeParse(id).success) throw Error();
    return { key, id };
  } catch {
    throw AppError.badRequest('Invalid cursor.');
  }
}

export interface BrowseQuery {
  sort: BrowseSort;
  limit: number;
  after?: BrowseAfter;
  filters: ListingSearch;
}

const blank = (v: unknown) => v === undefined || v === '';

export function parseBrowseQuery(query: unknown): BrowseQuery {
  const { sort: rawSort, limit: rawLimit, cursor, page: _page, page_size: _size, ...rest } = query as Record<string, unknown>;

  const sort = (blank(rawSort) ? 'newest' : rawSort) as BrowseSort;
  if (!BROWSE_SORTS.includes(sort)) {
    throw AppError.badRequest(`Sort must be one of ${BROWSE_SORTS.join(', ')}.`);
  }
  const limit = blank(rawLimit) ? DEFAULT_LIMIT : typeof rawLimit === 'string' ? Number(rawLimit) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw AppError.badRequest(`Limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  }
  if (UNSUPPORTED.some((name) => !blank(rest[name]))) {
    throw AppError.badRequest('Browse does not support commute or nearby filters.');
  }
  const filters = ListingSearchQuery.safeParse(rest);
  if (!filters.success) throw AppError.badRequest(filters.error.errors[0]!.message);

  return {
    sort,
    limit,
    after: cursor === undefined ? undefined : decodeBrowseCursor(cursor, sort),
    filters: filters.data,
  };
}
