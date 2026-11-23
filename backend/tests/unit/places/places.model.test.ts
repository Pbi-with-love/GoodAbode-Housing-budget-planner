import {
  DEFAULT_NEARBY_M,
  distanceMetres,
  isNearAll,
  nearestPlaces,
  walkingMinutes,
  type Place,
} from '../../../src/modules/places/places.model.js';

const origin = { latitude: 61.49773, longitude: 23.76109 };
const north = (metres: number) => ({ latitude: origin.latitude + metres / 111_195, longitude: origin.longitude });

function place(id: string, category: Place['category'], metres: number): Place {
  const point = north(metres);
  return {
    id,
    name: id,
    category,
    address: 'Somewhere, Tampere',
    latitude: point.latitude,
    longitude: point.longitude,
  };
}

describe('walkingMinutes', () => {
  it.each([
    [0, 1],
    [80, 1],
    [81, 2],
    [400, 5],
  ])('turns %i m into %i min', (metres, minutes) => {
    expect(walkingMinutes(metres)).toBe(minutes);
  });
});

describe('distanceMetres', () => {
  it('measures the great-circle distance in whole metres', () => {
    expect(distanceMetres(origin, north(1000))).toBeCloseTo(1000, 0);
    expect(distanceMetres(origin, origin)).toBe(0);
  });
});

describe('nearestPlaces', () => {
  const places = [
    place('transport-near', 'transport', 100),
    place('transport-far', 'transport', 900),
    place('hospital-near', 'hospital', 300),
  ];

  it('returns the nearest place of every requested category, closest first', () => {
    const result = nearestPlaces(origin, places, ['transport', 'hospital']);

    expect(result.map((item) => item.place.id)).toEqual(['transport-near', 'hospital-near']);
    expect(result.map((item) => item.distance_m)).toEqual([100, 300]);
    expect(result[0]!.walking_minutes).toBe(walkingMinutes(100));
  });

  it('keeps the farther place when it is the only one of its category', () => {
    expect(nearestPlaces(origin, places, ['transport'])[0]!.place.id).toBe('transport-near');
    expect(nearestPlaces(origin, places, ['hospital'])[0]!.place.id).toBe('hospital-near');
  });

  it('omits a category the catalogue does not cover', () => {
    expect(nearestPlaces(origin, places, ['kindergarten'])).toEqual([]);
    expect(nearestPlaces(origin, places, [])).toEqual([]);
  });
});

describe('isNearAll', () => {
  const nearby = nearestPlaces(origin, [place('t', 'transport', 100), place('h', 'hospital', 900)], [
    'transport',
    'hospital',
  ]);

  it('accepts when every requested category is inside the radius', () => {
    expect(isNearAll(nearby, ['transport'], DEFAULT_NEARBY_M)).toBe(true);
  });

  it('rejects when one requested category is outside the radius', () => {
    expect(isNearAll(nearby, ['transport', 'hospital'], DEFAULT_NEARBY_M)).toBe(false);
  });

  it('rejects a category that has no place at all', () => {
    expect(isNearAll(nearby, ['kindergarten'], 10_000)).toBe(false);
  });
});
