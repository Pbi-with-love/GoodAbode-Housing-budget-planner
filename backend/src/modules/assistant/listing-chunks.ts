import type { NearbyPlace } from '../places/places.model.js';
export interface ListingRow {
  name: string;
  housing_type: string;
  address: string;
  postal_code: string;
  city: string;
  description: string | null;
  amenities: string[];
  nearby: NearbyPlace[];
  campus: string | null;
}
export function buildListingText(_row: ListingRow): string {
  throw new Error('not implemented');
}
