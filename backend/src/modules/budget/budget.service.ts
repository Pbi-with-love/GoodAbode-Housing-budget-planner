import { AppError } from '../../shared/errors.js';
import type { Budget } from './budget.model.js';
import type { BudgetRepository } from './budget.repository.js';
import { UpsertBudgetInput } from './budget.schema.js';

export class BudgetService {
  constructor(private readonly repository: BudgetRepository) {}

  async get(userId: string): Promise<Budget | undefined> {
    return this.repository.get(userId);
  }

  async amountFor(userId: string): Promise<number | undefined> {
    const budget = await this.repository.get(userId);
    return budget && Number.isFinite(budget.amount) && budget.amount > 0 ? budget.amount : undefined;
  }

  async upsert(userId: string, body: unknown): Promise<Budget> {
    const result = UpsertBudgetInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    return this.repository.upsert(userId, result.data.amount);
  }

  async delete(userId: string): Promise<void> {
    const deleted = await this.repository.delete(userId);
    if (!deleted) {
      throw AppError.notFound('Budget was not found for this user.');
    }
  }
}
