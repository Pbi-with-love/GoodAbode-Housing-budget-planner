import type { Destination } from '../../destination/destination.model.js';
import { ListingSearchQuery } from '../../housing/housing.schema.js';
import { PLACE_CATEGORIES } from '../../places/places.model.js';
import { mapListingFilters, type DroppedFilter } from '../retrieval/listing-filters.js';

const BASE = ['city', 'housing_type', 'amenities', 'min_rent', 'max_rent', 'max_total', 'bedrooms_min', 'min_size_m2', 'available_by'];
const EXTRAS = ['destination', 'max_commute_min', 'near', 'max_nearby_m', 'within_budget', 'sort'];
const ZERO_PLACEHOLDER_FIELDS = ['min_rent', 'max_rent', 'max_total', 'bedrooms_min', 'min_size_m2'];
const text = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

export function dropPlaceholders(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([field, value]) => {
    if (value === null || (typeof value === 'string' && value.trim() === '')) return false;
    if (Array.isArray(value) && value.length === 0) return false;
    if (ZERO_PLACEHOLDER_FIELDS.includes(field) && (value === 0 || value === '0')) return false;
    if (field === 'max_commute_min' && value === 300) return false;
    if (field === 'max_nearby_m' && value === 5000) return false;
    return field !== 'within_budget' || (value !== false && value !== 'false');
  }));
}

/** Strict mapper from LLM filter_listings args to a query HousingService.search accepts; bad fields are dropped. */
export function mapFilterListingsArgs(
  args: unknown,
  ctx: { amenityKeys: readonly string[]; destinationIds: readonly string[]; hasBudget: boolean },
): { query: Record<string, string>; dropped: DroppedFilter[] } {
  const query: Record<string, string> = {};
  const dropped: DroppedFilter[] = [];
  const obj = typeof args === 'object' && args !== null && !Array.isArray(args)
    ? dropPlaceholders(args as Record<string, unknown>)
    : {};
  const drop = (field: string, value: unknown, reason: string) => dropped.push({ field, value, reason });

  const base = mapListingFilters(Object.fromEntries(Object.entries(obj).filter(([k]) => BASE.includes(k))), ctx.amenityKeys);
  dropped.push(...base.dropped);
  for (const [k, v] of Object.entries(base.filters)) query[k] = Array.isArray(v) ? v.join(',') : String(v);
  for (const k of Object.keys(obj)) if (!BASE.includes(k) && !EXTRAS.includes(k)) drop(k, obj[k], 'not supported');

  // Each extra is checked alone; `with` supplies the field its cross-field rule needs.
  const check = (field: string, raw: string, value: unknown, withFields: Record<string, string> = {}) => {
    const r = ListingSearchQuery.safeParse({ [field]: raw, ...withFields });
    if (r.success) query[field] = raw;
    else drop(field, value, r.error.issues[0]!.message);
  };

  if ('destination' in obj) {
    const d = text(obj.destination);
    if (ctx.destinationIds.includes(d)) query.destination = d;
    else drop('destination', obj.destination, 'unknown destination');
  }
  if ('max_commute_min' in obj) check('max_commute_min', String(obj.max_commute_min), obj.max_commute_min, { destination: 'x' });
  if ('near' in obj) {
    const items = (Array.isArray(obj.near) ? obj.near : [obj.near]).map(text).filter(Boolean);
    const kept = items.filter((i) => (PLACE_CATEGORIES as readonly string[]).includes(i));
    for (const i of items.filter((i) => !kept.includes(i))) drop('near', i, 'unknown category');
    if (kept.length) query.near = kept.join(',');
  }
  if ('max_nearby_m' in obj) check('max_nearby_m', String(obj.max_nearby_m), obj.max_nearby_m, { near: 'transport' });
  if ('within_budget' in obj) {
    if (!ctx.hasBudget) drop('within_budget', obj.within_budget, 'no budget set');
    else check('within_budget', String(obj.within_budget), obj.within_budget);
  }
  if ('sort' in obj) check('sort', String(obj.sort), obj.sort, { destination: 'x' });

  if (query.max_commute_min && !query.destination) {
    drop('max_commute_min', obj.max_commute_min, 'needs a destination');
    delete query.max_commute_min;
  }
  if (query.sort === 'commute' && !query.destination) {
    drop('sort', obj.sort, 'needs a destination');
    delete query.sort;
  }
  if (query.max_nearby_m && !query.near) {
    drop('max_nearby_m', obj.max_nearby_m, 'needs a near category');
    delete query.max_nearby_m;
  }
  return { query: { ...query, page: '1', page_size: '10' }, dropped };
}

export function closestQuery(query: Record<string, string>, destinations: readonly Destination[]) {
  const destination = destinations.find((d) => d.id === query.destination);
  const question = [
    query.housing_type?.replaceAll('_', ' ').replaceAll(',', ' '),
    query.amenities?.replaceAll(',', ' '),
    query.near?.replaceAll(',', ' '),
    destination?.display_name,
    query.city,
  ].filter(Boolean).join(' ') || 'student housing';
  const { max_rent, max_total } = query;
  const filters = {
    ...(max_rent !== undefined && { max_rent: Math.round(Number(max_rent) * 1.1) }),
    ...(max_total !== undefined && { max_total: Math.round(Number(max_total) * 1.1) }),
  };
  const relaxed = Object.keys(query)
    .filter((key) => !['max_rent', 'max_total', 'sort', 'page', 'page_size'].includes(key))
    .sort();

  return { question, filters, relaxed, price_cap_raised_pct: Object.keys(filters).length ? 10 : null, destination };
}
