import { PlacesService } from '../../../src/modules/places/places.service.js';
import { PLACE_CATEGORIES } from '../../../src/modules/places/places.model.js';

describe('PlacesService', () => {
  const service = new PlacesService();

  it('lists a fixed catalogue covering every category', () => {
    const places = service.list();

    expect(places.length).toBeGreaterThan(0);
    for (const category of PLACE_CATEGORIES) {
      expect(places.some((place) => place.category === category)).toBe(true);
    }
  });

  it('has unique ids and coordinates inside Finland', () => {
    const places = service.list();

    expect(new Set(places.map((place) => place.id)).size).toBe(places.length);
    for (const place of places) {
      expect(place.latitude).toBeGreaterThan(60);
      expect(place.latitude).toBeLessThan(62);
      expect(place.longitude).toBeGreaterThan(23);
      expect(place.longitude).toBeLessThan(24);
    }
  });

  it('filters the catalogue by category', () => {
    expect(service.list('hospital').every((place) => place.category === 'hospital')).toBe(true);
    expect(service.list('transport').every((place) => place.category === 'transport')).toBe(true);
  });

  it('returns copies so a caller cannot edit the catalogue', () => {
    const first = service.list()[0]!;
    first.name = 'Changed';

    expect(service.list()[0]!.name).not.toBe('Changed');
  });

  it('finds the nearest transport stop from the city centre', () => {
    const [nearest] = service.nearest({ latitude: 61.49773, longitude: 23.76109 }, ['transport']);

    expect(nearest!.place.id).toBe('transport-keskustori');
    expect(nearest!.distance_m).toBe(0);
  });

  it('answers every requested category in one call', () => {
    const nearby = service.nearest({ latitude: 61.449, longitude: 23.856 }, [
      'transport',
      'grocery',
      'hospital',
      'kindergarten',
    ]);

    expect(nearby.map((item) => item.category).sort()).toEqual(['grocery', 'hospital', 'kindergarten', 'transport']);
    expect(nearby.every((item) => item.distance_m < 1000)).toBe(true);
  });
});
