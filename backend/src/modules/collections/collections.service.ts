import { AppError } from '../../shared/errors.js';
import { PageQuery, type Page } from '../../shared/pagination.js';
import type { HousingSummary } from '../housing/housing.model.js';
import { summarize } from '../housing/housing.model.js';
import type { HousingService } from '../housing/housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { CollectionsRepository } from './collections.repository.js';
import type { Collection } from './collections.model.js';
import {
  AddCollectionItemInput,
  CreateCollectionInput,
  RenameCollectionInput,
} from './collections.schema.js';

export class CollectionsService {
  constructor(
    private readonly repository: CollectionsRepository,
    private readonly housingService: HousingService,
    private readonly budgetService: BudgetService,
  ) {}

  async list(userId: string): Promise<Collection[]> {
    return this.repository.list(userId);
  }

  async create(userId: string, body: unknown): Promise<Collection> {
    const parsed = CreateCollectionInput.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }
    return this.repository.create(userId, parsed.data.name);
  }

  async rename(userId: string, id: string, body: unknown): Promise<Collection> {
    const parsed = RenameCollectionInput.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }
    const collection = await this.repository.rename(userId, id, parsed.data.name);
    if (!collection) {
      throw AppError.notFound('Collection was not found.');
    }
    return collection;
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.repository.delete(userId, id);
    if (!deleted) {
      throw AppError.notFound('Collection was not found.');
    }
  }

  async listItems(userId: string, id: string, query: unknown): Promise<Page<HousingSummary>> {
    await this.requireOwned(userId, id);
    const params = PageQuery.safeParse(query);
    if (!params.success) {
      throw AppError.badRequest(params.error.errors[0]!.message);
    }
    const { ids, total } = await this.repository.listItemPage(id, userId, params.data);
    const options = await this.housingService.getMany(ids);
    const budgetAmount = await this.budgetService.amountFor(userId);
    return { items: options.map((option) => summarize(option, budgetAmount)), ...params.data, total };
  }

  async addItem(userId: string, id: string, body: unknown): Promise<void> {
    await this.requireOwned(userId, id);
    const parsed = AddCollectionItemInput.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }
    await this.housingService.getSavable(parsed.data.housing_id, userId);
    await this.repository.addItem(id, parsed.data.housing_id);
  }

  async removeItem(userId: string, id: string, housingId: string): Promise<void> {
    await this.requireOwned(userId, id);
    const removed = await this.repository.removeItem(id, housingId);
    if (!removed) {
      throw AppError.notFound('The housing option is not in this collection.');
    }
  }

  private async requireOwned(userId: string, id: string): Promise<void> {
    const collection = await this.repository.get(userId, id);
    if (!collection) {
      throw AppError.notFound('Collection was not found.');
    }
  }
}
