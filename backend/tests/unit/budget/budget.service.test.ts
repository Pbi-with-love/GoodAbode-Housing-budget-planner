import { AppError } from '../../../src/shared/errors.js';
import { BudgetService } from '../../../src/modules/budget/budget.service.js';
import type { Budget } from '../../../src/modules/budget/budget.model.js';

const mockRepo = {
  get: vi.fn(),
  upsert: vi.fn(),
  delete: vi.fn(),
};

// BudgetService accepts a BudgetRepository; the mock satisfies the same shape.
const service = new BudgetService(mockRepo as any);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('BudgetService', () => {
  const userId = 'user-1';

  describe('get()', () => {
    it('returns a budget when one exists', async () => {
      const budget: Budget = { id: 'b1', user_id: userId, amount: 500 };
      mockRepo.get.mockResolvedValue(budget);

      const result = await service.get(userId);

      expect(mockRepo.get).toHaveBeenCalledWith(userId);
      expect(result).toEqual(budget);
    });

    it('returns undefined when no budget exists', async () => {
      mockRepo.get.mockResolvedValue(undefined);

      const result = await service.get(userId);

      expect(result).toBeUndefined();
    });
  });

  describe('amountFor()', () => {
    it('treats a legacy zero budget as inactive for affordability calculations', async () => {
      mockRepo.get.mockResolvedValue({ id: 'b1', user_id: userId, amount: 0 });
      expect(await service.amountFor(userId)).toBeUndefined();
    });
    it('returns the amount when a budget exists', async () => {
      const budget: Budget = { id: 'b1', user_id: userId, amount: 750 };
      mockRepo.get.mockResolvedValue(budget);

      const result = await service.amountFor(userId);

      expect(result).toBe(750);
    });

    it('returns undefined when no budget exists', async () => {
      mockRepo.get.mockResolvedValue(undefined);

      const result = await service.amountFor(userId);

      expect(result).toBeUndefined();
    });
  });

  describe('upsert()', () => {
    it('rejects zero without replacing the saved budget', async () => {
      await expect(service.upsert(userId, { amount: 0 })).rejects.toMatchObject({ statusCode: 400 });
      expect(mockRepo.upsert).not.toHaveBeenCalled();
    });
    it('parses valid input and delegates to repository', async () => {
      const budget: Budget = { id: 'b1', user_id: userId, amount: 1500 };
      mockRepo.upsert.mockResolvedValue(budget);

      const result = await service.upsert(userId, { amount: 1500 });

      expect(mockRepo.upsert).toHaveBeenCalledWith(userId, 1500);
      expect(result).toEqual(budget);
    });

    it('throws AppError 400 for invalid input (negative)', async () => {
      await expect(service.upsert(userId, { amount: -100 })).rejects.toThrow(AppError);
      await expect(service.upsert(userId, { amount: -100 })).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(mockRepo.upsert).not.toHaveBeenCalled();
    });

    it('rounds amount to cents before passing to repository', async () => {
      const budget: Budget = { id: 'b1', user_id: userId, amount: 99.99 };
      mockRepo.upsert.mockResolvedValue(budget);

      await service.upsert(userId, { amount: 99.985 });

      expect(mockRepo.upsert).toHaveBeenCalledWith(userId, 99.99);
    });
  });

  describe('delete()', () => {
    it('returns void on successful delete', async () => {
      mockRepo.delete.mockResolvedValue(true);

      await expect(service.delete(userId)).resolves.toBeUndefined();
      expect(mockRepo.delete).toHaveBeenCalledWith(userId);
    });

    it('throws AppError 404 when budget not found', async () => {
      mockRepo.delete.mockResolvedValue(false);

      await expect(service.delete(userId)).rejects.toThrow(AppError);
      await expect(service.delete(userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Budget was not found for this user.',
      });
    });
  });
});
