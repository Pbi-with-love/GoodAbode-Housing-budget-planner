import type { Amenity } from '../../amenities/amenities.model.js';
import { DestinationService } from '../../destination/destination.service.js';
import { BUDGET_WEIGHT, PLACE_CATEGORY_LABELS, PROXIMITY_WEIGHT } from '../../housing/housing.recommendation.js';
import { DEFAULT_NEARBY_M } from '../../places/places.model.js';
import type { KnowledgeChunk } from './knowledge.js';

/** Knowledge the app itself defines (campuses, amenities, scoring), generated from the in-repo catalogues. */
export function buildAppDocs(amenities: Amenity[]): KnowledgeChunk[] {
  const byCategory = new Map<string, string[]>();
  for (const a of amenities) byCategory.set(a.category, [...(byCategory.get(a.category) ?? []), a.name]);

  const docs: [string, string, string][] = [
    [
      'app:campuses',
      'Campuses and commute estimates',
      'Listings show commute estimates to these campuses. The minutes are estimates from straight-line distance, not a route search.\n\n' +
        new DestinationService().list().map((d) => `- ${d.display_name}, ${d.address}`).join('\n'),
    ],
    [
      'app:amenities',
      'Amenity catalogue',
      'Listings can have these amenities, by category.\n\n' +
        [...byCategory].map(([cat, names]) => `- ${cat}: ${names.join(', ')}`).join('\n'),
    ],
    [
      'app:nearby-places',
      'Nearby places',
      `Listings are matched with the nearest place of these kinds: ${Object.values(PLACE_CATEGORY_LABELS).join(', ')}. ` +
        `"Close to" means within ${DEFAULT_NEARBY_M} metres by default. Distances are straight-line, not walking routes.`,
    ],
    [
      'app:recommendation-score',
      'How recommended homes are scored',
      `The recommendation score is out of 100. Being close to the places you asked for counts for ${PROXIMITY_WEIGHT} ` +
        `points and fitting your budget counts for ${BUDGET_WEIGHT} points, scaled to the preferences that could be answered.`,
    ],
  ];
  return docs.map(([source, title, text]) => ({
    source, chunk_index: 0, title, heading: null, url: null, text: `${title}\n\n${text}`,
  }));
}
