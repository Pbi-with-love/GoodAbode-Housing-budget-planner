import { HOUSING_TYPES, ListingSearchQuery } from '../../housing/housing.schema.js';
import type { RetrievalFilters } from './retrieval.model.js';

export type DroppedFilter = { field: string; value: unknown; reason: string };

const NUMBERS = ['min_rent', 'max_rent', 'max_total', 'bedrooms_min', 'min_size_m2'];
const TEXTS = ['city', 'available_by'];

const key = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Strict mapper from LLM tool args to validated listing filters; invalid fields are dropped and reported. */
export function mapListingFilters(
  args: unknown,
  amenityKeys: readonly string[],
): { filters: RetrievalFilters; dropped: DroppedFilter[] } {
  const filters: Record<string, unknown> = {};
  const dropped: DroppedFilter[] = [];
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return { filters, dropped };

  for (const [field, value] of Object.entries(args)) {
    let raw: string | undefined;
    if (NUMBERS.includes(field)) {
      const ok = typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim());
      if (!ok) {
        dropped.push({ field, value, reason: 'not a number' });
        continue;
      }
      raw = String(typeof value === 'string' ? Number(value) : value);
    } else if (TEXTS.includes(field)) {
      if (typeof value !== 'string') {
        dropped.push({ field, value, reason: 'not text' });
        continue;
      }
      raw = value;
    } else if (field === 'housing_type' || field === 'amenities') {
      const items = (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
        .filter((i): i is string => typeof i === 'string' && i.trim() !== '')
        .map(key);
      const allowed: readonly string[] = field === 'amenities' ? amenityKeys : HOUSING_TYPES;
      const kept = items.filter((i) => allowed.includes(i));
      for (const i of items.filter((i) => !allowed.includes(i))) {
        dropped.push({ field, value: i, reason: field === 'amenities' ? 'unknown amenity' : 'unknown housing type' });
      }
      if (kept.length === 0) continue;
      raw = kept.join(',');
    } else {
      dropped.push({ field, value, reason: 'not supported' });
      continue;
    }
    const r = ListingSearchQuery.safeParse({ [field]: raw });
    if (r.success) filters[field] = (r.data as Record<string, unknown>)[field];
    else dropped.push({ field, value, reason: r.error.issues[0]!.message });
  }

  const min = filters.min_rent as number | undefined;
  const max = filters.max_rent as number | undefined;
  if (min !== undefined && max !== undefined && min > max) {
    for (const f of ['min_rent', 'max_rent']) {
      dropped.push({ field: f, value: filters[f], reason: 'Min rent must not be greater than max rent.' });
      delete filters[f];
    }
  }
  return { filters: filters as RetrievalFilters, dropped };
}
