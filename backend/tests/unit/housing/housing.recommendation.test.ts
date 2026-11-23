import type { HousingOption } from '../../../src/modules/housing/housing.model.js';
import type { NearbyPlace } from '../../../src/modules/places/places.model.js';
import { recommend } from '../../../src/modules/housing/housing.recommendation.js';

function option(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: 'listing-1',
    location: {
      id: 'location-1',
      address: 'Street 1',
      city: 'Tampere',
      postal_code: '33100',
      country: 'Finland',
      latitude: 61.49773,
      longitude: 23.76109,
    },
    name: 'Test listing',
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 35,
    housing_type: 'studio',
    description: null,
    images: [],
    amenities: [],
    status: 'published',
    owner: null,
    deposit: null,
    available_from: null,
    published_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function nearby(category: NearbyPlace['category'], metres: number, id = `${category}-1`): NearbyPlace {
  return {
    category,
    place: {
      id,
      name: `${category} place`,
      category,
      address: 'Somewhere, Tampere',
      latitude: 61.49773,
      longitude: 23.76109,
    },
    distance_m: metres,
    walking_minutes: Math.max(1, Math.ceil(metres / 80)),
  };
}

const preferences = { near: ['transport'] as const, max_nearby_m: 800, budget: 1000 };

describe('recommend()', () => {
  it('gives full marks to a home next to a stop and under budget', () => {
    const result = recommend(option(), [nearby('transport', 0)], { ...preferences, near: ['transport'] });

    expect(result.score).toBe(100);
    expect(result.matched).toEqual(['transport']);
    expect(result.reasons).toContain('€70.00 under your monthly budget.');
  });

  it('scores a home farther from the stop lower', () => {
    const close = recommend(option(), [nearby('transport', 0)], { ...preferences, near: ['transport'] });
    const far = recommend(option(), [nearby('transport', 400)], { ...preferences, near: ['transport'] });

    expect(far.score).toBeLessThan(close.score);
    expect(far.score).toBe(65);
  });

  it('never offers full proximity marks for a place outside the radius', () => {
    const result = recommend(option(), [nearby('transport', 2000)], { ...preferences, near: ['transport'] });

    expect(result.matched).toEqual([]);
    expect(result.reasons).toContain('No public transport within 800 m.');
    expect(result.score).toBe(30);
  });

  it('keeps an over-budget home below an otherwise equal affordable one', () => {
    const affordable = recommend(option(), [nearby('transport', 0)], { ...preferences, near: ['transport'] });
    const expensive = recommend(option({ rent: 1200 }), [nearby('transport', 0)], {
      ...preferences,
      near: ['transport'],
    });

    expect(expensive.score).toBeLessThan(affordable.score);
    expect(expensive.reasons).toContain('€280.00 over your monthly budget.');
  });

  it('treats a total equal to the budget as over, like budget_status does', () => {
    const result = recommend(option(), [nearby('transport', 0)], { ...preferences, near: ['transport'], budget: 930 });

    expect(result.reasons).toContain('€0.00 over your monthly budget.');
    expect(result.score).toBe(70);
  });

  it('renormalises the score when a guest has no budget', () => {
    const result = recommend(option(), [nearby('transport', 400)], { near: ['transport'], max_nearby_m: 800 });

    expect(result.score).toBe(50);
    expect(result.reasons.some((reason) => reason.includes('budget'))).toBe(false);
  });

  it('averages over every requested category and lists each distance', () => {
    const result = recommend(
      option(),
      [nearby('transport', 0), nearby('hospital', 400), nearby('kindergarten', 1600)],
      { near: ['transport', 'hospital', 'kindergarten'], max_nearby_m: 800, budget: 1000 },
    );

    expect(result.matched).toEqual(['transport', 'hospital']);
    // (1 + 0.5 + 0) / 3 of 70 points plus the full 30 budget points.
    expect(result.score).toBe(65);
    expect(result.reasons).toContain('0 m to transport place (public transport).');
    expect(result.reasons).toContain('No kindergarten within 800 m.');
  });

  it('reports a nearby grocery store with its own wording', () => {
    const result = recommend(option(), [nearby('grocery', 100)], { near: ['grocery'], max_nearby_m: 800 });

    expect(result.reasons).toContain('100 m to grocery place (grocery store).');
    expect(result.matched).toEqual(['grocery']);
  });

  it('scores 0 when there is nothing to answer', () => {
    expect(recommend(option(), [], { near: [], max_nearby_m: 800 })).toEqual({
      score: 0,
      matched: [],
      reasons: [],
    });
  });
});
