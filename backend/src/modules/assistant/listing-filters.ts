import type { RetrievalFilters } from './retrieval.model.js';

export type DroppedFilter = { field: string; value: unknown; reason: string };

export function mapListingFilters(
  _args: unknown,
  _amenityKeys: readonly string[],
): { filters: RetrievalFilters; dropped: DroppedFilter[] } {
  throw new Error('not implemented');
}
