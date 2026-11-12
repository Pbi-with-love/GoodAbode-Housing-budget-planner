import { AppError } from '../../shared/errors.js';
import type { HousingOption } from '../housing/housing.model.js';
import { summarize } from '../housing/housing.model.js';
import type { HousingService } from '../housing/housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { FavoritesRepository } from './favorites.repository.js';
import { FavoriteHousingInput } from './favorites.schema.js';

export class FavoritesService {
  constructor(
    private readonly repository: FavoritesRepository,
    private readonly housingService: HousingService,
    private readonly budgetService: BudgetService,
  ) {}

  async listIds(userId: string): Promise<string[]> {
    return this.repository.listIds(userId);
  }

  async list(userId: string): Promise<HousingOption[]> {
    const ids = await this.repository.listIds(userId);
    return this.enrich(userId, await this.housingService.getMany(ids));
  }

  async add(userId: string, body: unknown): Promise<void> {
    const parsed = FavoriteHousingInput.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }
    await this.housingService.getSavable(parsed.data.housing_id, userId);
    await this.repository.add(userId, parsed.data.housing_id);
  }

  async remove(userId: string, housingId: string): Promise<void> {
    const removed = await this.repository.remove(userId, housingId);
    if (!removed) {
      throw AppError.notFound('The housing option is not in your favorites.');
    }
  }

  private async enrich(userId: string, options: HousingOption[]): Promise<HousingOption[]> {
    const budgetAmount = await this.budgetService.amountFor(userId);
    return options.map((option) => summarize(option, budgetAmount));
  }
}
