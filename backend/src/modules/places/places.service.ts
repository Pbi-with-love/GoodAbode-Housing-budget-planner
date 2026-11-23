import type { GeoPoint } from '../destination/destination.model.js';
import { nearestPlaces, type NearbyPlace, type Place, type PlaceCategory } from './places.model.js';

/**
 * Fixed catalogue of the everyday services a renter asks about: stops, grocery
 * stores, hospitals and kindergartens. Like the campus destinations it is
 * configuration, not user
 * data, so it lives in code instead of a seed migration. Coordinates are
 * neighbourhood-level points from OpenStreetMap, not building entrances.
 *
 * A real deployment would import these from the city's open data instead.
 */
const PLACES: readonly Place[] = [
  // Public transport
  { id: 'transport-keskustori', name: 'Keskustori tram stop', category: 'transport', address: 'Keskustori, 33100 Tampere', latitude: 61.49773, longitude: 23.76109 },
  { id: 'transport-sorin-aukio', name: 'Sorin aukio tram stop', category: 'transport', address: 'Sorin aukio, 33100 Tampere', latitude: 61.49596, longitude: 23.77407 },
  { id: 'transport-tammela', name: 'Tammela bus stop', category: 'transport', address: 'Tammelantori, 33100 Tampere', latitude: 61.49805, longitude: 23.77916 },
  { id: 'transport-kaleva', name: 'Kaleva tram stop', category: 'transport', address: 'Kalevantie, 33100 Tampere', latitude: 61.49921, longitude: 23.79558 },
  { id: 'transport-sammonaukio', name: 'Sammonaukio tram stop', category: 'transport', address: 'Sammonaukio, 33520 Tampere', latitude: 61.50523, longitude: 23.80311 },
  { id: 'transport-tays', name: 'TAYS bus stop', category: 'transport', address: 'Teiskontie, 33520 Tampere', latitude: 61.50384, longitude: 23.80933 },
  { id: 'transport-ratina', name: 'Ratina bus stop', category: 'transport', address: 'Ratina, 33100 Tampere', latitude: 61.49344, longitude: 23.76942 },
  { id: 'transport-hervanta', name: 'Hervanta bus terminal', category: 'transport', address: 'Hervannan valtaväylä, 33720 Tampere', latitude: 61.44832, longitude: 23.85394 },
  { id: 'transport-linnainmaa', name: 'Linnainmaa bus stop', category: 'transport', address: 'Linnainmaa, 33580 Tampere', latitude: 61.49485, longitude: 23.87204 },
  { id: 'transport-lentavanniemi', name: 'Lentävänniemi tram terminus', category: 'transport', address: 'Lentävänniemi, 33410 Tampere', latitude: 61.52054, longitude: 23.67863 },

  // Grocery stores
  { id: 'grocery-keskusta', name: 'K-Supermarket Keskusta', category: 'grocery', address: 'Keskustori, 33100 Tampere', latitude: 61.4985, longitude: 23.7623 },
  { id: 'grocery-kaleva', name: 'K-Market Kaleva', category: 'grocery', address: 'Kalevantie 4, 33100 Tampere', latitude: 61.4989, longitude: 23.7942 },
  { id: 'grocery-tammela', name: 'S-market Tammela', category: 'grocery', address: 'Tammelan puistokatu 20, 33100 Tampere', latitude: 61.4976, longitude: 23.7778 },
  { id: 'grocery-hervanta', name: 'K-Citymarket Hervanta', category: 'grocery', address: 'Insinöörinkatu 60, 33720 Tampere', latitude: 61.4479, longitude: 23.8552 },
  { id: 'grocery-linnainmaa', name: 'Lidl Linnainmaa', category: 'grocery', address: 'Linnainmaankatu 6, 33580 Tampere', latitude: 61.4944, longitude: 23.8705 },
  { id: 'grocery-pispala', name: 'K-Market Pispala', category: 'grocery', address: 'Pispalan valtatie 26, 33250 Tampere', latitude: 61.5014, longitude: 23.7381 },
  { id: 'grocery-hatanpaa', name: 'S-market Hatanpää', category: 'grocery', address: 'Hatanpään valtatie 30, 33100 Tampere', latitude: 61.4892, longitude: 23.769 },

  // Hospitals and health centres
  { id: 'hospital-tays', name: 'Tampere University Hospital', category: 'hospital', address: 'Elämänaukio 2, 33520 Tampere', latitude: 61.50455, longitude: 23.81241 },
  { id: 'hospital-hatanpaa', name: 'Hatanpää Hospital', category: 'hospital', address: 'Hatanpään valtatie 24, 33100 Tampere', latitude: 61.48781, longitude: 23.76572 },
  { id: 'hospital-keskusta', name: 'Tampere Central Health Centre', category: 'hospital', address: 'Itsenäisyydenkatu 4, 33100 Tampere', latitude: 61.49945, longitude: 23.75876 },
  { id: 'hospital-hervanta', name: 'Hervanta Health Centre', category: 'hospital', address: 'Insinöörinkatu 38, 33720 Tampere', latitude: 61.44902, longitude: 23.85612 },
  { id: 'hospital-tesoma', name: 'Tesoma Health Centre', category: 'hospital', address: 'Tesomankatu 17, 33310 Tampere', latitude: 61.50474, longitude: 23.65051 },

  // Kindergartens
  { id: 'kindergarten-kaleva', name: 'Kaleva daycare centre', category: 'kindergarten', address: 'Kalevan puistotie, 33100 Tampere', latitude: 61.49821, longitude: 23.79382 },
  { id: 'kindergarten-tammela', name: 'Tammela daycare centre', category: 'kindergarten', address: 'Tammelan puistokatu, 33100 Tampere', latitude: 61.49724, longitude: 23.77971 },
  { id: 'kindergarten-pispala', name: 'Pispala daycare centre', category: 'kindergarten', address: 'Pispalan valtatie, 33250 Tampere', latitude: 61.50203, longitude: 23.73684 },
  { id: 'kindergarten-hatanpaa', name: 'Hatanpää daycare centre', category: 'kindergarten', address: 'Hatanpään puistokuja, 33100 Tampere', latitude: 61.48967, longitude: 23.77063 },
  { id: 'kindergarten-hervanta', name: 'Hervanta daycare centre', category: 'kindergarten', address: 'Opiskelijankatu, 33720 Tampere', latitude: 61.44904, longitude: 23.85748 },
  { id: 'kindergarten-linnainmaa', name: 'Linnainmaa daycare centre', category: 'kindergarten', address: 'Linnainmaankatu, 33580 Tampere', latitude: 61.49583, longitude: 23.86987 },
];

export class PlacesService {
  /** The whole catalogue, or only one category of it. */
  list(category?: PlaceCategory): Place[] {
    return PLACES.filter((place) => category === undefined || place.category === category).map((place) => ({ ...place }));
  }

  /** The nearest place of every requested category, closest first. */
  nearest(from: GeoPoint, categories: readonly PlaceCategory[]): NearbyPlace[] {
    return nearestPlaces(from, PLACES, categories);
  }
}
