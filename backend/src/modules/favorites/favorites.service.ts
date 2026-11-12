import { AppError } from '../../shared/errors.js';
import { PageQuery, type Page } from '../../shared/pagination.js';
import type { HousingOption, HousingSummary } from '../housing/housing.model.js';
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

  async list(userId: string, query: unknown): Promise<Page<HousingSummary>> {
    const params = PageQuery.safeParse(query);
    if (!params.success) {
      throw AppError.badRequest(params.error.errors[0]!.message);
    }
    const { ids, total } = await this.repository.listPage(userId, params.data);
    const options = await this.housingService.getMany(ids);
    return { items: await this.enrich(userId, options), ...params.data, total };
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

  private async enrich(userId: string, options: HousingOption[]): Promise<HousingSummary[]> {
    const budgetAmount = await this.budgetService.amountFor(userId);
    return options.map((option) => summarize(option, budgetAmount));
  }
}
