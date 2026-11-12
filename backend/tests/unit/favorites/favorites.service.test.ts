import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AppError } from '../../../src/shared/errors.js';
import { FavoritesService } from '../../../src/modules/favorites/favorites.service.js';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

const mockRepo = {
  listIds: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
};

const mockHousingService = {
  getMany: vi.fn(),
  getSavable: vi.fn(),
};

const mockBudgetService = {
  amountFor: vi.fn(),
};

const service = new FavoritesService(
  mockRepo as any,
  mockHousingService as any,
  mockBudgetService as any,
);

const userId = 'user-1';
const housingId = '550e8400-e29b-41d4-a716-446655440000';

function makeOption(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: housingId,
    name: 'Cozy studio',
    location: {
      id: 'loc-1',
      address: 'Kuntokatu 3',
      city: 'Tampere',
      postal_code: '33520',
      country: 'Finland',
      latitude: 61.5,
      longitude: 23.8,
    },
    rent: 500,
    utilities: 50,
    internet: 25,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 30,
    description: null,
    housing_type: 'studio',
    images: [],
    amenities: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('FavoritesService', () => {
  describe('listIds()', () => {
    it('delegates to the repository', async () => {
      mockRepo.listIds.mockResolvedValue([housingId]);

      const result = await service.listIds(userId);

      expect(mockRepo.listIds).toHaveBeenCalledWith(userId);
      expect(result).toEqual([housingId]);
    });
  });

  describe('list()', () => {
    it('loads favorited ids and enriches them as budget summaries', async () => {
      mockRepo.listIds.mockResolvedValue([housingId]);
      mockHousingService.getMany.mockResolvedValue([makeOption()]);
      mockBudgetService.amountFor.mockResolvedValue(undefined);

      const result = await service.list(userId);

      expect(mockHousingService.getMany).toHaveBeenCalledWith([housingId]);
      expect(result).toHaveLength(1);
      expect(result[0]!.total).toBe(575);
      expect(result[0]!.budget_status).toBe('no_budget');
    });
  });

  describe('add()', () => {
    it('validates input and delegates to the repository', async () => {
      await service.add(userId, { housing_id: housingId });

      expect(mockHousingService.getSavable).toHaveBeenCalledWith(housingId, userId);
      expect(mockRepo.add).toHaveBeenCalledWith(userId, housingId);
    });

    it('rejects 404 and saves nothing when the listing is not savable', async () => {
      mockHousingService.getSavable.mockRejectedValue(AppError.notFound('Housing option was not found.'));

      await expect(service.add(userId, { housing_id: housingId })).rejects.toMatchObject({ statusCode: 404 });
      expect(mockRepo.add).not.toHaveBeenCalled();
    });

    it('throws 400 AppError for invalid input', async () => {
      await expect(service.add(userId, {})).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        return true;
      });
      expect(mockHousingService.getSavable).not.toHaveBeenCalled();
      expect(mockRepo.add).not.toHaveBeenCalled();
    });
  });

  describe('remove()', () => {
    it('delegates to the repository', async () => {
      mockRepo.remove.mockResolvedValue(true);

      await expect(service.remove(userId, housingId)).resolves.toBeUndefined();
      expect(mockRepo.remove).toHaveBeenCalledWith(userId, housingId);
    });

    it('throws 404 AppError when the favorite does not exist', async () => {
      mockRepo.remove.mockResolvedValue(false);

      await expect(service.remove(userId, housingId)).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(404);
          return true;
        },
      );
    });
  });
});
