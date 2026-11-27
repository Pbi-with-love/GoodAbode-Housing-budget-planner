import { z } from 'zod';
import { nearestPlaces, type NearbyPlace, type Place, PLACE_CATEGORIES } from '../../places/places.model.js';
import type { GeoPoint } from '../../destination/destination.model.js';
import osmFile from './osm-pois.json' with { type: 'json' };

/** Public place categories plus the assistant-only ones from OpenStreetMap. The public catalogue is untouched. */
export const ASSISTANT_PLACE_CATEGORIES = [...PLACE_CATEGORIES, 'cafe', 'kiosk', 'sights'] as const;
export type AssistantPlaceCategory = (typeof ASSISTANT_PLACE_CATEGORIES)[number];
export type AssistantPlace = Omit<Place, 'category'> & { category: AssistantPlaceCategory };
export type AssistantNearby = Omit<NearbyPlace, 'category' | 'place'> & { category: AssistantPlaceCategory; place: AssistantPlace };

const osmSchema = z.object({
  places: z.array(z.object({
    id: z.string().regex(/^osm-(node|way|relation)-\d+$/),
    name: z.string().trim().min(1),
    category: z.enum(['grocery', 'cafe', 'kiosk', 'sights']),
    address: z.string(),
    latitude: z.number().min(61.4).max(61.56),
    longitude: z.number().min(23.6).max(23.95),
  })),
});

export function parseOsmCatalogue(raw: unknown): AssistantPlace[] {
  const { places } = osmSchema.parse(raw);
  if (new Set(places.map((p) => p.id)).size !== places.length) throw new Error('duplicate OSM place id');
  return places;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export class AssistantPlaces {
  private readonly all: AssistantPlace[];
  constructor(handPicked: { list(): Place[] }, osm: AssistantPlace[] = parseOsmCatalogue(osmFile)) {
    this.all = [...handPicked.list(), ...osm];
  }

  list(category?: AssistantPlaceCategory): AssistantPlace[] {
    return this.all.filter((p) => category === undefined || p.category === category);
  }

  nearest(from: GeoPoint, categories: readonly AssistantPlaceCategory[]): AssistantNearby[] {
    // nearestPlaces only reads category as a string, so the wider type is safe.
    return nearestPlaces(from, this.all as Place[], categories as never) as AssistantNearby[];
  }

  findByName(query: string, limit = 5): AssistantPlace[] {
    const q = fold(query);
    if (!q) return [];
    const hits = this.all.filter((p) => fold(p.name).includes(q));
    return [...hits.filter((p) => fold(p.name) === q), ...hits.filter((p) => fold(p.name) !== q)].slice(0, limit);
  }
}
