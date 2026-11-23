import { vi } from 'vitest';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

const mockRepo = {
  listPublished: vi.fn(),
  listPublishedPoints: vi.fn(),
  listByIds: vi.fn(),
};

const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
const { DestinationService } = await import('../../../src/modules/destination/destination.service.js');
const { PlacesService } = await import('../../../src/modules/places/places.service.js');

// Keskustori tram stop, 250 m north of it, and a point outside Tampere's centre.
const atStop = { id: 'at-stop', latitude: 61.49773, longitude: 23.76109 };
const nearStop = { id: 'near-stop', latitude: 61.5, longitude: 23.76109 };
const farAway = { id: 'far-away', latitude: 61.54, longitude: 23.76109 };

function option(id: string, overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id,
    location: {
      id: `location-${id}`,
      address: 'Street 1',
      city: 'Tampere',
      postal_code: '33100',
      country: 'Finland',
      latitude: atStop.latitude,
      longitude: atStop.longitude,
    },
    name: `Listing ${id}`,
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

describe('HousingService proximity preferences', () => {
  let service: InstanceType<typeof HousingService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new HousingService(
      mockRepo as never,
      new DestinationService(),
      undefined as never,
      new PlacesService(),
    );
    mockRepo.listPublishedPoints.mockResolvedValue([atStop, nearStop, farAway]);
    mockRepo.listByIds.mockImplementation(async (ids: string[]) => ids.map((id) => option(id)));
  });

  it('keeps only listings inside the radius of every requested category', async () => {
    const result = await service.search({ near: 'transport,hospital', max_nearby_m: '800' });

    expect(mockRepo.listByIds).toHaveBeenCalledWith(['at-stop', 'near-stop']);
    expect(result.total).toBe(2);
    expect(mockRepo.listPublished).not.toHaveBeenCalled();
  });

  it('annotates each kept listing with its nearest places', async () => {
    const [first] = (await service.search({ near: 'transport' })).items;

    expect(first!.nearby?.map((item) => item.category)).toEqual(['transport']);
    expect(first!.nearby?.[0]!.place.id).toBe('transport-keskustori');
    expect(first!.nearby?.[0]!.distance_m).toBe(0);
    expect(first!.nearby?.[0]!.walking_minutes).toBe(1);
  });

  it('keeps newest order and pages the filtered ids', async () => {
    const page = await service.search({ near: 'transport', page_size: '1', page: '2' });

    expect(mockRepo.listByIds).toHaveBeenCalledWith(['near-stop']);
    expect(page).toMatchObject({ page: 2, page_size: 1, total: 2 });
  });

  it('combines a commute filter with a proximity filter', async () => {
    const result = await service.search({ near: 'transport', destination: 'tamk-main', max_commute_min: '30' });

    expect(result.total).toBe(2);
    expect(result.items.every((item) => item.commute !== undefined && item.nearby !== undefined)).toBe(true);
  });

  it.each([
    [{ max_nearby_m: '500' }, 'Nearby radius needs at least one preference.'],
    [
      { near: 'school' },
      'Preferences must be a comma-separated list of: transport, grocery, hospital, kindergarten.',
    ],
    [{ near: 'transport', max_nearby_m: '10' }, 'Nearby radius must be a whole number from 50 to 5000 metres.'],
  ])('rejects %o', async (query, message) => {
    await expect(service.search(query)).rejects.toMatchObject({ statusCode: 400, message });
    expect(mockRepo.listPublishedPoints).not.toHaveBeenCalled();
  });

  describe('recommend()', () => {
    it('ranks the filtered listings by score and echoes the preferences', async () => {
      const result = await service.recommend({ near: 'transport' }, { budget: 1000 });

      expect(result.preferences).toEqual({ near: ['transport'], max_nearby_m: 800, budget: 1000 });
      expect(result.total).toBe(2);
      expect(result.items.map((item) => item.id)).toEqual(['at-stop', 'near-stop']);
      expect(result.items[0]!.recommendation.score).toBe(100);
      expect(result.items[1]!.recommendation.score).toBeLessThan(100);
    });

    it('applies the limit without dropping the total', async () => {
      const result = await service.recommend({ near: 'transport', limit: '1' });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(2);
      expect(result.preferences.budget).toBeUndefined();
    });

    it('only ranks listings that satisfy the proximity filter', async () => {
      const result = await service.recommend({ near: 'transport', max_nearby_m: '100' }, { budget: 1000 });

      expect(result.items.map((item) => item.id)).toEqual(['at-stop']);
    });

    it('requires at least one preference', async () => {
      await expect(service.recommend({})).rejects.toMatchObject({
        statusCode: 400,
        message: 'Choose at least one preference: transport, grocery, hospital or kindergarten.',
      });
    });
  });
});
