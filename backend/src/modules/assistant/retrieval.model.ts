import type { ListingSearch } from '../housing/housing.schema.js';

export type ListingHit = { source: 'listing'; listing_id: string; title: string; content: string; score: number };
export type KnowledgeHit = {
  source: 'knowledge'; chunk_id: string; title: string; heading: string | null; url: string | null;
  content: string; score: number;
};
export type RetrievalHit = ListingHit | KnowledgeHit;
export type RetrievalFilters = Pick<ListingSearch,
  'city' | 'housing_type' | 'amenities' | 'min_rent' | 'max_rent' | 'max_total' | 'bedrooms_min' | 'min_size_m2' | 'available_by'>;
export type RetrievalInput = { question: string; filters?: RetrievalFilters; limit?: number };

export function fuseRrf<T>(_legs: T[][], _key: (item: T) => string, _k?: number): (T & { score: number })[] {
  throw new Error('not implemented');
}
