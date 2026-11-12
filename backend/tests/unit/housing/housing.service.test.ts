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
};

const { HousingService } = await import('../../../src/modules/housing/housing.service.js');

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
    service = new HousingService(mockRepo as any);
  });

  describe('list()', () => {
    it('delegates to repository and returns array', async () => {
      const options = [makeSampleOption()];
      mockRepo.list.mockResolvedValue(options);

      const result = await service.list();

      expect(mockRepo.list).toHaveBeenCalledOnce();
      expect(result).toEqual(options);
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

  describe('delete()', () => {
    it('delegates to repository and returns boolean', async () => {
      mockRepo.delete.mockResolvedValue(true);

      const result = await service.delete('opt-1');

      expect(mockRepo.delete).toHaveBeenCalledWith('opt-1');
      expect(result).toBe(true);
    });
  });
});
