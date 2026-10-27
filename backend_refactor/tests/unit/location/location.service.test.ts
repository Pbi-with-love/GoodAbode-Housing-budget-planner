import { AppError } from '../../../src/shared/errors.js';
import { LocationService } from '../../../src/modules/location/location.service.js';
import type { Location } from '../../../src/modules/location/location.model.js';

const sampleLocation: Location = {
  id: 'loc-1',
  address: 'Street 1',
  city: 'Tampere',
  postal_code: '33100',
  country: 'Finland',
  latitude: 61.4978,
  longitude: 23.761,
};

const validInput = {
  address: 'Street 1',
  city: 'Tampere',
  postal_code: '33100',
  country: 'Finland',
  latitude: 61.4978,
  longitude: 23.761,
};

function createMockRepo() {
  return {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
}

describe('LocationService', () => {
  let mockRepo: ReturnType<typeof createMockRepo>;
  let service: LocationService;

  beforeEach(() => {
    mockRepo = createMockRepo();
    service = new LocationService(mockRepo as any);
  });

  describe('list()', () => {
    it('delegates to repository and returns array', async () => {
      mockRepo.list.mockResolvedValue([sampleLocation]);
      const result = await service.list();
      expect(mockRepo.list).toHaveBeenCalledOnce();
      expect(result).toEqual([sampleLocation]);
    });
  });

  describe('get()', () => {
    it('returns location when found', async () => {
      mockRepo.get.mockResolvedValue(sampleLocation);
      const result = await service.get('loc-1');
      expect(mockRepo.get).toHaveBeenCalledWith('loc-1');
      expect(result).toEqual(sampleLocation);
    });

    it('throws AppError 404 when not found', async () => {
      mockRepo.get.mockResolvedValue(undefined);
      await expect(service.get('missing')).rejects.toThrow(AppError);
      await expect(service.get('missing')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Location was not found.',
      });
    });
  });

  describe('create()', () => {
    it('parses input and calls repo.create', async () => {
      mockRepo.create.mockResolvedValue(sampleLocation);
      const result = await service.create(validInput);
      expect(mockRepo.create).toHaveBeenCalledWith(validInput);
      expect(result).toEqual(sampleLocation);
    });

    it('throws AppError 400 on invalid input', async () => {
      await expect(service.create({ city: 'Tampere' })).rejects.toThrow(AppError);
      await expect(service.create({ city: 'Tampere' })).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe('update()', () => {
    it('parses input, calls repo.update, and returns location', async () => {
      mockRepo.update.mockResolvedValue(sampleLocation);
      const result = await service.update('loc-1', validInput);
      expect(mockRepo.update).toHaveBeenCalledWith('loc-1', validInput);
      expect(result).toEqual(sampleLocation);
    });

    it('throws AppError 404 when not found', async () => {
      mockRepo.update.mockResolvedValue(undefined);
      await expect(service.update('missing', validInput)).rejects.toThrow(AppError);
      await expect(service.update('missing', validInput)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Location was not found.',
      });
    });

    it('throws AppError 400 on invalid input', async () => {
      await expect(service.update('loc-1', { address: '' })).rejects.toThrow(AppError);
      await expect(service.update('loc-1', { address: '' })).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe('delete()', () => {
    it('returns void on successful delete', async () => {
      mockRepo.delete.mockResolvedValue(true);
      await expect(service.delete('loc-1')).resolves.toBeUndefined();
      expect(mockRepo.delete).toHaveBeenCalledWith('loc-1');
    });

    it('throws AppError 404 when not found', async () => {
      mockRepo.delete.mockResolvedValue(false);
      await expect(service.delete('missing')).rejects.toThrow(AppError);
      await expect(service.delete('missing')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Location was not found.',
      });
    });

    it('throws AppError 400 on FK constraint violation', async () => {
      mockRepo.delete.mockRejectedValue({ code: '23503' });
      await expect(service.delete('loc-1')).rejects.toThrow(AppError);
      await expect(service.delete('loc-1')).rejects.toMatchObject({
        statusCode: 400,
        message: 'Location is referenced by a housing option and cannot be deleted.',
      });
    });
  });
});
