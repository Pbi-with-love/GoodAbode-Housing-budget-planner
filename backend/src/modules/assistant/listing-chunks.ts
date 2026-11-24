import { PLACE_CATEGORIES } from '../places/places.model.js';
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

/** The text that is embedded. Names only, never prices or distances: numbers come from tools. */
export function buildListingText(row: ListingRow): string {
  const near = [...row.nearby].sort(
    (a, b) => PLACE_CATEGORIES.indexOf(a.category) - PLACE_CATEGORIES.indexOf(b.category),
  );
  const lines = [
    row.name,
    `Type: ${row.housing_type.replaceAll('_', ' ')}`,
    `Address: ${row.address}, ${row.postal_code} ${row.city}`,
  ];
  if (row.amenities.length > 0) lines.push(`Amenities: ${[...row.amenities].sort().join(', ')}`);
  if (near.length > 0) lines.push(`Near: ${near.map((n) => `${n.place.name} (${n.category})`).join(', ')}`);
  if (row.campus) lines.push(`Closest campus: ${row.campus}`);
  if (row.description?.trim()) lines.push('', row.description.trim());
  return lines.join('\n');
}
