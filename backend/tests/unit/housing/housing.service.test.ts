import { vi } from 'vitest';
import { AppError } from '../../../src/shared/errors.js';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

const mockRepo = {
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  patch: vi.fn(),
  listPublished: vi.fn(),
  listByIds: vi.fn(),
  listPublishedPoints: vi.fn(),
};

const { redisClient } = await import('../../../src/infrastructure/redis.js');
const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
const { DestinationService } = await import('../../../src/modules/destination/destination.service.js');
const { estimate } = await import('../../../src/modules/destination/destination.model.js');

function makeSampleOption(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: 'opt-1',
    location: {
      id: 'loc-1',
      address: 'Street 1',
      city: 'City',
      postal_code: '12345',
      country: 'Country',
      latitude: 61.5,
      longitude: 23.8,
    },
    name: 'Test Apartment',
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 2,
    bathrooms: 1,
    size_m2: 54.5,
    description: null,
    housing_type: 'private_apartment',
    images: [],
    amenities: [],
    ...overrides,
  };
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Test Apartment',
    location: {
      address: 'Street 1',
      city: 'City',
      postal_code: '12345',
      country: 'Country',
      latitude: 61.5,
      longitude: 23.8,
    },
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 2,
    bathrooms: 1,
    size_m2: 54.5,
    description: null,
    housing_type: 'private_apartment',
    images: [],
    amenities: [],
    ...overrides,
  };
}

describe('HousingService', () => {
  let service: InstanceType<typeof HousingService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new HousingService(mockRepo as any, new DestinationService());
  });

  describe('list()', () => {
    it('delegates to repository and returns array', async () => {
      const options = [makeSampleOption()];
      mockRepo.list.mockResolvedValue(options);

      const result = await service.list();

      expect(mockRepo.list).toHaveBeenCalledOnce();
      expect(result).toEqual(options);
    });

    it('reads the repository every time and never touches redis', async () => {
      mockRepo.list.mockResolvedValue([]);
      await service.list();
      await service.list();
      expect(mockRepo.list).toHaveBeenCalledTimes(2);
      expect(redisClient.get).not.toHaveBeenCalled();
      expect(redisClient.set).not.toHaveBeenCalled();
    });
  });

  describe('search()', () => {
    it('applies defaults and returns the page', async () => {
      const opt = makeSampleOption();
      mockRepo.listPublished.mockResolvedValue({ items: [opt], total: 1 });
      const result = await service.search({});
      expect(mockRepo.listPublished).toHaveBeenCalledWith({ page: 1, page_size: 20, sort: 'newest' });
      expect(result).toEqual({ items: [opt], page: 1, page_size: 20, total: 1 });
      expect(redisClient.get).not.toHaveBeenCalled();
      expect(redisClient.set).not.toHaveBeenCalled();
    });

    it('coerces query strings', async () => {
      mockRepo.listPublished.mockResolvedValue({ items: [], total: 0 });
      await service.search({ sort: 'size_desc', page: '2', page_size: '5' });
      expect(mockRepo.listPublished).toHaveBeenCalledWith({ page: 2, page_size: 5, sort: 'size_desc' });
    });

    it('passes parsed filters to the repository', async () => {
      mockRepo.listPublished.mockResolvedValue({ items: [], total: 0 });
      await service.search({
        city: ' Tampere ', housing_type: 'studio, shared_apartment,studio,', min_rent: '400', max_rent: '900',
        max_total: '1000', bedrooms_min: '1', min_size_m2: '25', available_by: '2027-01-01', bbox: '23.6,61.4,23.9,61.6',
      });
      expect(mockRepo.listPublished).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1, page_size: 20, sort: 'newest', city: 'Tampere', housing_type: ['studio', 'shared_apartment'],
          min_rent: 400, max_rent: 900, max_total: 1000, bedrooms_min: 1, min_size_m2: 25, available_by: '2027-01-01',
          bbox: { minLng: 23.6, minLat: 61.4, maxLng: 23.9, maxLat: 61.6 },
        }),
      );
    });

    describe('destination and budget', () => {
      const lat = (km: number) => 61.4499047 + km / 111.19;
      const pt = (id: string, km: number) => ({ id, latitude: lat(km), longitude: 23.8560083 });
      const far = pt('far', 20), near = pt('near', 1), mid = pt('mid', 5);
      beforeEach(() => {
        mockRepo.listPublishedPoints.mockResolvedValue([far, near, mid]);
        mockRepo.listByIds.mockImplementation(async (ids: string[]) => ids.map((id) => makeSampleOption({ id })));
      });
      const askedIds = () => mockRepo.listByIds.mock.calls.map((c) => c[0]);

      it('adds commute to every item on the SQL path', async () => {
        mockRepo.listPublished.mockResolvedValue({ items: [makeSampleOption()], total: 1 });
        const res = await service.search({ destination: 'tamk-main' });
        const dest = new DestinationService().get('tamk-main')!;
        expect(res.items[0]!.commute).toEqual(estimate(res.items[0]!.location, dest));
        expect(mockRepo.listPublishedPoints).not.toHaveBeenCalled();
      });

      it('adds no commute key without a destination', async () => {
        mockRepo.listPublished.mockResolvedValue({ items: [makeSampleOption()], total: 1 });
        expect('commute' in (await service.search({})).items[0]!).toBe(false);
      });

      it('404s an unknown destination', async () => {
        await expect(service.search({ destination: 'nowhere' })).rejects.toMatchObject({ statusCode: 404, message: 'Destination was not found.' });
        expect(mockRepo.listPublished).not.toHaveBeenCalled();
      });

      it('401s within_budget without a user', async () => {
        await expect(service.search({ within_budget: 'true' })).rejects.toMatchObject({ statusCode: 401, code: 'unauthorized', message: 'Log in to filter by budget.' });
      });

      it('returns an empty page for a user without budget', async () => {
        expect(await service.search({ within_budget: 'true' }, { budget: undefined })).toEqual({ items: [], page: 1, page_size: 20, total: 0 });
        expect(mockRepo.listPublished).not.toHaveBeenCalled();
      });

      it('passes total_below only when within_budget=true', async () => {
        mockRepo.listPublished.mockResolvedValue({ items: [], total: 0 });
        await service.search({ within_budget: 'true' }, { budget: 1000 });
        expect(mockRepo.listPublished).toHaveBeenLastCalledWith(expect.objectContaining({ total_below: 1000 }));
        await service.search({ within_budget: 'false' }, { budget: 1000 });
        expect(mockRepo.listPublished.mock.lastCall![0].total_below).toBeUndefined();
      });

      it('sorts by commute', async () => {
        const res = await service.search({ destination: 'tuni-hervanta', sort: 'commute' });
        expect(askedIds()).toEqual([['near', 'mid', 'far']]);
        expect(res.total).toBe(3);
        expect(res.items[0]!.commute).toBeDefined();
        expect(mockRepo.listPublished).not.toHaveBeenCalled();
      });

      it('filters by max_commute_min keeping newest order', async () => {
        const res = await service.search({ destination: 'tuni-hervanta', max_commute_min: '30' });
        expect(res.total).toBe(2);
        expect(askedIds()).toEqual([['near', 'mid']]);
      });

      it('pages the commute-sorted ids', async () => {
        const q = { destination: 'tuni-hervanta', sort: 'commute', page_size: '2' };
        const p2 = await service.search({ ...q, page: '2' });
        expect(askedIds()).toEqual([['far']]);
        expect(p2).toMatchObject({ page: 2, total: 3 });
        mockRepo.listByIds.mockClear();
        const p3 = await service.search({ ...q, page: '3' });
        expect(p3).toMatchObject({ items: [], total: 3 });
        expect(mockRepo.listByIds).not.toHaveBeenCalled();
      });
    });

    it.each([
      [{ bbox: '1,2,3' }, 'Bbox must be minLng,minLat,maxLng,maxLat with longitudes from -180 to 180, latitudes from -90 to 90 and min <= max.'],
      [{ sort: 'commute' }, 'Sort by commute needs a destination.'],
      [{ page_size: '101' }, 'Page size must be a whole number from 1 to 100.'],
    ])('rejects %o', async (query, message) => {
      await expect(service.search(query)).rejects.toMatchObject({ statusCode: 400, message });
      expect(mockRepo.listPublished).not.toHaveBeenCalled();
    });
  });

  describe('get()', () => {
    it('returns option when found', async () => {
      const option = makeSampleOption();
      mockRepo.get.mockResolvedValue(option);

      const result = await service.get('opt-1');

      expect(mockRepo.get).toHaveBeenCalledWith('opt-1');
      expect(result).toEqual(option);
    });

    it('throws AppError 404 when not found', async () => {
      mockRepo.get.mockResolvedValue(undefined);

      await expect(service.get('missing')).rejects.toThrow(AppError);
      await expect(service.get('missing')).rejects.toThrow('Housing option was not found.');

      try {
        await service.get('missing');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(404);
      }
    });
  });

  describe('getVisible()', () => {
    const l1 = { id: 'l1', name: 'n', avatar_url: null, listing_count: 1 };

    it('resolves a published option', async () => {
      const option = makeSampleOption({ status: 'published' });
      mockRepo.get.mockResolvedValue(option);
      expect(await service.getVisible('opt-1')).toEqual(option);
    });

    it.each([
      ['a draft of someone else', makeSampleOption({ status: 'draft', owner: l1 })],
      ['a missing option', undefined],
    ])('rejects %s with the shared 404', async (_n, option) => {
      mockRepo.get.mockResolvedValue(option);
      await expect(service.getVisible('opt-1', { id: 'l2', role: 'landlord' })).rejects.toMatchObject({
        statusCode: 404,
        code: 'not_found',
        message: 'Housing option was not found.',
      });
    });
  });

  describe('create()', () => {
    it('validates input, calls repo.create, and returns option', async () => {
      const option = makeSampleOption();
      mockRepo.create.mockResolvedValue(option);

      const result = await service.create(validBody(), 'owner-1');

      expect(mockRepo.create).toHaveBeenCalledWith(expect.any(Object), 'owner-1');
      expect(result).toEqual(option);
    });

    it('throws AppError 400 for invalid input', async () => {
      await expect(service.create({}, 'owner-1')).rejects.toThrow(AppError);

      try {
        await service.create({}, 'owner-1');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(400);
      }
    });
  });

  describe('update()', () => {
    it('validates input with id, calls repo.update, and returns option', async () => {
      const option = makeSampleOption();
      mockRepo.update.mockResolvedValue(option);

      const result = await service.update(
        validBody({ id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' }),
      );

      expect(mockRepo.update).toHaveBeenCalledOnce();
      expect(result).toEqual(option);
      expect(redisClient.del).toHaveBeenCalledWith('housing:a1b2c3d4-e5f6-7890-abcd-ef1234567890');
    });

    it('throws AppError 404 when not found', async () => {
      mockRepo.update.mockResolvedValue(undefined);

      await expect(
        service.update(validBody({ id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })),
      ).rejects.toThrow(AppError);

      try {
        await service.update(validBody({ id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' }));
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(404);
      }
    });
  });

  describe('createListing()', () => {
    it('drops images, amenities and status, rounds deposit and sets the owner', async () => {
      mockRepo.create.mockResolvedValue(makeSampleOption());
      await service.createListing(
        validBody({ images: ['http://x'], amenities: ['wifi'], status: 'published', deposit: 650.004, available_from: '2027-01-01' }),
        'l1',
      );
      const [draft, owner] = mockRepo.create.mock.calls[0]!;
      expect(draft).toMatchObject({ amenities: [], deposit: 650, available_from: '2027-01-01' });
      expect(draft).not.toHaveProperty('images');
      expect(draft).not.toHaveProperty('status');
      expect(owner).toBe('l1');
      expect(redisClient.del).not.toHaveBeenCalled();
    });

    it('passes amenity_ids to the repository next to an empty amenities list', async () => {
      mockRepo.create.mockResolvedValue(makeSampleOption());
      const id = '11111111-1111-4111-8111-111111111111';
      await service.createListing(validBody({ amenity_ids: [id] }), 'l1');
      expect(mockRepo.create.mock.calls[0]![0]).toMatchObject({ amenity_ids: [id], amenities: [] });
    });

    it('rejects a malformed amenity id without calling the repository', async () => {
      await expect(service.createListing(validBody({ amenity_ids: ['x'] }), 'l1')).rejects.toMatchObject({ statusCode: 400 });
      expect(mockRepo.create).not.toHaveBeenCalled();
    });

    it('leaves deposit and available_from empty when missing', async () => {
      mockRepo.create.mockResolvedValue(makeSampleOption());
      await service.createListing(validBody(), 'l1');
      const [draft] = mockRepo.create.mock.calls[0]!;
      expect(draft.deposit ?? null).toBeNull();
      expect(draft.available_from ?? null).toBeNull();
    });

    it.each([
      [{ deposit: -1 }, 'Deposit must be at least 0.'],
      [{ available_from: '2027-02-30' }, 'Available from must be a date (YYYY-MM-DD).'],
    ])('rejects %o', async (extra, message) => {
      await expect(service.createListing(validBody(extra), 'l1')).rejects.toMatchObject({ statusCode: 400, message });
      expect(mockRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('patch()', () => {
    it('sends exactly the given keys', async () => {
      mockRepo.patch.mockResolvedValue(makeSampleOption());
      await service.patch('id', { rent: 900 });
      expect(mockRepo.patch).toHaveBeenCalledWith('id', { rent: 900 });
      expect(Object.keys(mockRepo.patch.mock.calls[0]![1])).toEqual(['rent']);
      expect(redisClient.del).toHaveBeenCalledWith('housing:id');
    });

    it('forwards amenity_ids', async () => {
      mockRepo.patch.mockResolvedValue(makeSampleOption());
      const id = '11111111-1111-4111-8111-111111111111';
      await service.patch('h1', { amenity_ids: [id] });
      expect(mockRepo.patch).toHaveBeenCalledWith('h1', { amenity_ids: [id] });
    });

    it('allows clearing a nullable field', async () => {
      mockRepo.patch.mockResolvedValue(makeSampleOption());
      await service.patch('id', { description: null });
      expect(mockRepo.patch).toHaveBeenCalledWith('id', { description: null });
    });

    it.each([
      [{}, 'Provide at least one field to update.'],
      [{ status: 'published', owner_id: 'x', images: [] }, 'Provide at least one field to update.'],
      [{ location: { city: 'X' } }, 'Address is required.'],
      [{ rent: null }, 'Rent is required.'],
    ])('rejects %o', async (body, message) => {
      await expect(service.patch('id', body)).rejects.toMatchObject({ statusCode: 400, message });
      expect(mockRepo.patch).not.toHaveBeenCalled();
    });

    it('404s when the repository finds nothing', async () => {
      mockRepo.patch.mockResolvedValue(undefined);
      await expect(service.patch('id', { rent: 1 })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Housing option was not found.',
      });
    });
  });

  describe('delete()', () => {
    it('delegates to repository and returns boolean', async () => {
      mockRepo.delete.mockResolvedValue([]);

      const result = await service.delete('opt-1');

      expect(mockRepo.delete).toHaveBeenCalledWith('opt-1');
      expect(result).toBe(true);
      expect(redisClient.del).toHaveBeenCalledWith('housing:opt-1');
    });

    it('returns false when the repository finds no listing', async () => {
      mockRepo.delete.mockResolvedValue(undefined);
      expect(await service.delete('opt-1')).toBe(false);
    });
  });
});
