import type { ListingSearch } from '../../housing/housing.schema.js';

export type ListingHit = { source: 'listing'; listing_id: string; title: string; content: string; score: number };
export type KnowledgeHit = {
  source: 'knowledge'; chunk_id: string; title: string; heading: string | null; url: string | null;
  content: string; score: number;
};
export type RetrievalHit = ListingHit | KnowledgeHit;
export type RetrievalFilters = Pick<ListingSearch,
  'city' | 'housing_type' | 'amenities' | 'min_rent' | 'max_rent' | 'max_total' | 'bedrooms_min' | 'min_size_m2' | 'available_by'>;
export type RetrievalInput = { question: string; filters?: RetrievalFilters; limit?: number };

/** Reciprocal Rank Fusion: score = sum of 1/(k + rank) over legs; first occurrence keeps the data. */
export function fuseRrf<T>(legs: T[][], key: (item: T) => string, k = 60): (T & { score: number })[] {
  const byKey = new Map<string, { item: T; score: number }>();
  for (const leg of legs) {
    leg.forEach((item, i) => {
      const id = key(item);
      const e = byKey.get(id);
      if (e) e.score += 1 / (k + i + 1);
      else byKey.set(id, { item, score: 1 / (k + i + 1) });
    });
  }
  return [...byKey.entries()]
    .sort(([ka, a], [kb, b]) => b.score - a.score || (ka < kb ? -1 : ka > kb ? 1 : 0))
    .map(([, e]) => ({ ...e.item, score: e.score }));
}
