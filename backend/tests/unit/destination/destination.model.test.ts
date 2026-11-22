import { estimate, haversineKm, type GeoPoint } from '../../../src/modules/destination/destination.model.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

const TAMK_MAIN: GeoPoint = { latitude: 61.5041278, longitude: 23.8083919 };
const CITY_CENTRE: GeoPoint = { latitude: 61.4934627, longitude: 23.77895 };

describe('haversineKm()', () => {
  it('computes the great-circle distance between two campuses', () => {
    const distance = haversineKm(TAMK_MAIN, CITY_CENTRE);

    expect(distance).toBeCloseTo(1.96, 1);
    expect(distance).toBeGreaterThan(1.9);
    expect(distance).toBeLessThan(2.0);
  });

  it('is zero for the same point and symmetric', () => {
    expect(haversineKm(TAMK_MAIN, TAMK_MAIN)).toBe(0);
    expect(haversineKm(CITY_CENTRE, TAMK_MAIN)).toBeCloseTo(
      haversineKm(TAMK_MAIN, CITY_CENTRE),
      10,
    );
  });
});

describe('estimate()', () => {
  it('returns zero minutes at the destination', () => {
    const destination = new DestinationService().get('tamk-main')!;

    const commute = estimate(TAMK_MAIN, destination);

    expect(commute.distance_km).toBe(0);
    expect(commute.walking_minutes).toBe(0);
    expect(commute.cycling_minutes).toBe(0);
    expect(commute.transit_minutes).toBe(0);
    expect(commute.driving_minutes).toBe(0);
  });

  it('rounds to hundredths and orders walking slower than cycling', () => {
    const destination = new DestinationService().get('tamk-main')!;

    const commute = estimate(CITY_CENTRE, destination);

    expect(commute.distance_km).toBe(1.96);
    expect(commute.walking_minutes).toBe(25);
    expect(commute.cycling_minutes).toBe(8);
    expect(commute.transit_minutes).toBe(11);
    expect(commute.driving_minutes).toBe(9);
    expect(commute.cycling_minutes).toBeLessThan(commute.walking_minutes);
  });
});
