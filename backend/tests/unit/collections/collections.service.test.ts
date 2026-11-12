import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AppError } from '../../../src/shared/errors.js';
import { CollectionsService } from '../../../src/modules/collections/collections.service.js';
import type { Collection } from '../../../src/modules/collections/collections.model.js';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

const mockRepo = {
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  rename: vi.fn(),
  delete: vi.fn(),
  listItemPage: vi.fn(),
  addItem: vi.fn(),
  removeItem: vi.fn(),
};

const mockHousingService = {
  getMany: vi.fn(),
  getSavable: vi.fn(),
};

const mockBudgetService = {
  amountFor: vi.fn(),
};

const service = new CollectionsService(
  mockRepo as any,
  mockHousingService as any,
  mockBudgetService as any,
);

const userId = 'user-1';
const collectionId = 'collection-1';
const housingId = '550e8400-e29b-41d4-a716-446655440000';

const collection: Collection = {
  id: collectionId,
  name: 'Near TAMK',
  created_at: '2026-01-01T00:00:00Z',
  item_count: 0,
};

function makeOption(): HousingOption {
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
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mockRepo.get.mockResolvedValue(collection);
});

describe('CollectionsService', () => {
  describe('list()', () => {
    it('delegates to the repository', async () => {
      mockRepo.list.mockResolvedValue([collection]);

      await expect(service.list(userId)).resolves.toEqual([collection]);
      expect(mockRepo.list).toHaveBeenCalledWith(userId);
    });
  });

  describe('create()', () => {
    it('validates input and delegates to the repository', async () => {
      mockRepo.create.mockResolvedValue(collection);

      await service.create(userId, { name: 'Near TAMK' });

      expect(mockRepo.create).toHaveBeenCalledWith(userId, 'Near TAMK');
    });

    it('throws 400 AppError for an empty name', async () => {
      await expect(service.create(userId, { name: '' })).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(400);
          return true;
        },
      );
    });
  });

  describe('rename()', () => {
    it('renames and returns the updated collection', async () => {
      mockRepo.rename.mockResolvedValue({ ...collection, name: 'Affordable' });

      const result = await service.rename(userId, collectionId, { name: 'Affordable' });

      expect(mockRepo.rename).toHaveBeenCalledWith(userId, collectionId, 'Affordable');
      expect(result.name).toBe('Affordable');
    });

    it('throws 404 AppError when not owned', async () => {
      mockRepo.rename.mockResolvedValue(undefined);

      await expect(
        service.rename(userId, collectionId, { name: 'Affordable' }),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(404);
        return true;
      });
    });
  });

  describe('delete()', () => {
    it('delegates to the repository', async () => {
      mockRepo.delete.mockResolvedValue(true);

      await expect(service.delete(userId, collectionId)).resolves.toBeUndefined();
      expect(mockRepo.delete).toHaveBeenCalledWith(userId, collectionId);
    });

    it('throws 404 AppError when not found', async () => {
      mockRepo.delete.mockResolvedValue(false);

      await expect(service.delete(userId, collectionId)).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(404);
          return true;
        },
      );
    });
  });

  describe('listItems()', () => {
    it('pages and enriches the collection items', async () => {
      mockRepo.listItemPage.mockResolvedValue({ ids: [housingId], total: 1 });
      mockHousingService.getMany.mockResolvedValue([makeOption()]);
      mockBudgetService.amountFor.mockResolvedValue(undefined);

      const result = await service.listItems(userId, collectionId, {});

      expect(mockRepo.get).toHaveBeenCalledWith(userId, collectionId);
      expect(mockRepo.listItemPage).toHaveBeenCalledWith(collectionId, userId, { page: 1, page_size: 20 });
      expect(mockHousingService.getMany).toHaveBeenCalledWith([housingId]);
      expect(result).toMatchObject({ page: 1, page_size: 20, total: 1 });
      expect(result.items[0]!.total).toBe(575);
    });

    it('parses page and page_size', async () => {
      mockRepo.listItemPage.mockResolvedValue({ ids: [], total: 0 });
      mockHousingService.getMany.mockResolvedValue([]);

      await service.listItems(userId, collectionId, { page: '2', page_size: '5' });

      expect(mockRepo.listItemPage).toHaveBeenCalledWith(collectionId, userId, { page: 2, page_size: 5 });
    });

    it('rejects a bad page size with 400 before querying', async () => {
      await expect(service.listItems(userId, collectionId, { page_size: '101' })).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(mockRepo.listItemPage).not.toHaveBeenCalled();
    });

    it('throws 404 for an unowned collection before parsing the query', async () => {
      mockRepo.get.mockResolvedValue(undefined);

      await expect(service.listItems(userId, collectionId, { page: '0' })).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mockRepo.listItemPage).not.toHaveBeenCalled();
    });
  });

  describe('addItem()', () => {
    it('verifies ownership, validates, and delegates', async () => {
      await service.addItem(userId, collectionId, { housing_id: housingId });

      expect(mockRepo.get).toHaveBeenCalledWith(userId, collectionId);
      expect(mockHousingService.getSavable).toHaveBeenCalledWith(housingId, userId);
      expect(mockRepo.addItem).toHaveBeenCalledWith(collectionId, housingId);
    });

    it('rejects 404 and adds nothing when the listing is not savable', async () => {
      mockHousingService.getSavable.mockRejectedValue(AppError.notFound('Housing option was not found.'));

      await expect(
        service.addItem(userId, collectionId, { housing_id: housingId }),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(mockRepo.addItem).not.toHaveBeenCalled();
    });

    it('rejects 400 for invalid input without checking the listing', async () => {
      await expect(service.addItem(userId, collectionId, {})).rejects.toMatchObject({ statusCode: 400 });
      expect(mockHousingService.getSavable).not.toHaveBeenCalled();
    });

    it('throws 404 AppError when the collection is not owned', async () => {
      mockRepo.get.mockResolvedValue(undefined);

      await expect(
        service.addItem(userId, collectionId, { housing_id: housingId }),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(404);
        return true;
      });
      expect(mockHousingService.getSavable).not.toHaveBeenCalled();
    });
  });

  describe('removeItem()', () => {
    it('verifies ownership and delegates', async () => {
      mockRepo.removeItem.mockResolvedValue(true);

      await service.removeItem(userId, collectionId, housingId);

      expect(mockRepo.removeItem).toHaveBeenCalledWith(collectionId, housingId);
    });

    it('throws 404 AppError when the item is not in the collection', async () => {
      mockRepo.removeItem.mockResolvedValue(false);

      await expect(
        service.removeItem(userId, collectionId, housingId),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(404);
        return true;
      });
    });
  });
});
