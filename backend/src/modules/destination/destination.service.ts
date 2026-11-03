import type { Commute, Destination, GeoPoint } from './destination.model.js';
import { estimate } from './destination.model.js';

/**
 * Fixed catalogue of the places students in Tampere commute to.
 *
 * Destinations are configuration, not user data: they are the same for every
 * deployment and change rarely. Keeping them in code avoids a seed migration
 * and an admin endpoint. Coordinates are campus centroids from OpenStreetMap,
 * not building entrances.
 */
const DESTINATIONS: readonly Destination[] = [
  {
    id: 'tuni-city-centre',
    institution: 'Tampere University',
    campus: 'City Centre Campus',
    display_name: 'Tampere University — City Centre Campus',
    address: 'Kalevantie 4, 33100 Tampere',
    latitude: 61.4934627,
    longitude: 23.77895,
  },
  {
    id: 'tuni-hervanta',
    institution: 'Tampere University',
    campus: 'Hervanta Campus',
    display_name: 'Tampere University — Hervanta Campus',
    address: 'Korkeakoulunkatu 1, 33720 Tampere',
    latitude: 61.4499047,
    longitude: 23.8560083,
  },
  {
    id: 'tamk-main',
    institution: 'TAMK',
    campus: 'Main Campus',
    display_name: 'TAMK — Main Campus',
    address: 'Kuntokatu 3, 33520 Tampere',
    latitude: 61.5041278,
    longitude: 23.8083919,
  },
  {
    id: 'tamk-mediapolis',
    institution: 'TAMK',
    campus: 'Mediapolis Campus',
    display_name: 'TAMK — Mediapolis Campus',
    address: 'Tohlopinranta 31, 33270 Tampere',
    latitude: 61.5061767,
    longitude: 23.6489378,
  },
];

export class DestinationService {
  list(): Destination[] {
    return DESTINATIONS.map((destination) => ({ ...destination }));
  }

  /** Looks up a destination by stable id, ignoring case and surrounding whitespace. */
  get(id: string): Destination | undefined {
    const normalised = id.trim().toLowerCase();
    const destination = DESTINATIONS.find((item) => item.id === normalised);
    return destination ? { ...destination } : undefined;
  }

  /**
   * Estimates every destination, or only the selected one. Results are sorted
   * by straight-line distance so the nearest campus comes first.
   */
  estimates(from: GeoPoint, destination?: Destination): Commute[] {
    const selected = destination ? [destination] : this.list();
    return selected
      .map((item) => estimate(from, item))
      .sort(
        (left, right) =>
          left.distance_km - right.distance_km ||
          left.destination.id.localeCompare(right.destination.id),
      );
  }
}
