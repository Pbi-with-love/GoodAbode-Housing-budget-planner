import { z } from 'zod';
import { HOUSING_TYPES } from '../../housing/housing.schema.js';
import type { HousingOption } from '../../housing/housing.model.js';
import type { NearbyPlace } from '../../places/places.model.js';
import { PLACE_CATEGORIES } from '../../places/places.model.js';
import type { Commute } from '../../destination/destination.model.js';
import type { Recommendation, RecommendationPreferences } from '../../housing/housing.recommendation.js';
import type { DroppedFilter } from '../retrieval/listing-filters.js';

export const QUICK_LIMIT = 10;
export const QUICK_TIMEOUT_MS = 20_000;
export const PARSE_NAME = 'quick_match_filters';
export const RERANK_NAME = 'quick_match_rerank';
export const QUICK_FIELDS = ['city','housing_type','amenities','min_rent','max_rent','max_total','bedrooms_min','min_size_m2','available_by','destination','max_commute_min','near','max_nearby_m'] as const;
export const QuickMatchBody = z.object({ text: z.string().trim().min(1).max(500).optional(), filters: z.record(z.unknown()).optional() }).strict().refine(v => (v.text !== undefined) !== (v.filters !== undefined));
export type QuickMatchFilters = Partial<Record<(typeof QUICK_FIELDS)[number], string>> & { wishes: string[] };
export type QuickMatchItem = HousingOption & { nearby?: NearbyPlace[]; commute?: Commute; recommendation: Recommendation; why: string | null };
export type QuickMatchResult = {
  filters: QuickMatchFilters;
  dropped: DroppedFilter[];
  preferences: RecommendationPreferences;
  items: QuickMatchItem[];
  total: number;
  ai: boolean;
  closest?: { relaxed: string[]; price_cap_raised_pct: number | null; items: QuickMatchItem[] };
};
const prop = (type: string, extra: object = {}) => ({ type, ...extra });
export function buildParseSchema(ctx: { amenityKeys: readonly string[]; destinationIds: readonly string[] }): object {
  return { type: 'object', properties: {
    city: prop('string'), housing_type: prop('array', { items: { type: 'string', enum: HOUSING_TYPES } }),
    amenities: prop('array', { items: { type: 'string', enum: ctx.amenityKeys } }),
    min_rent: prop('number', { minimum: 0 }), max_rent: prop('number', { minimum: 0 }), max_total: prop('number', { minimum: 0 }),
    bedrooms_min: prop('integer', { minimum: 0 }), min_size_m2: prop('number', { minimum: 0 }), available_by: prop('string', { format: 'date' }),
    destination: prop('string', { enum: ctx.destinationIds }), max_commute_min: prop('integer', { minimum: 1, maximum: 300 }),
    near: prop('array', { items: { type: 'string', enum: PLACE_CATEGORIES } }), max_nearby_m: prop('integer', { minimum: 50, maximum: 5000 }),
    wishes: prop('array', { items: { type: 'string' }, maxItems: 5 }),
  } };
}
export const RERANK_SCHEMA = { type: 'object', properties: { order: { type: 'array', maxItems: QUICK_LIMIT, items: { type: 'object', properties: { id: { type: 'string' }, why: { type: 'string' } }, required: ['id', 'why'] } } }, required: ['order'] };
export function cleanWhy(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const missingData = /\b(no|not|without)\b[^.!?]*\b(supplied|provided|given|available|listed|mentioned)\b/i;
  const sentences = text.slice(0, 200).split(/(?<=[.!?])\s+/)
    .filter(s => !/[0-9]/.test(s) && !missingData.test(s))
    .map(s => s.trim())
    .filter(Boolean);
  return sentences.join(' ') || null;
}
export function isPermutation(ids: readonly string[], of: readonly string[]): boolean {
  return ids.length === of.length && new Set(ids).size === ids.length && ids.every(id => of.includes(id));
}
