import { AppError } from '../../shared/errors.js';
import type { Page } from '../../shared/pagination.js';
import { PageQuery } from '../../shared/pagination.js';
import { summarize, type HousingOption, type HousingSummary, type PublicUser } from '../housing/housing.model.js';
import type { HousingService } from '../housing/housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { UserRepository } from './user.repository.js';
import { MyListingsQuery } from './user.schema.js';

export class UserService {
  constructor(
    private readonly users: Pick<UserRepository, 'getPublic' | 'listingStats'>,
    private readonly housing: Pick<HousingService, 'listByOwner'>,
    private readonly budget: Pick<BudgetService, 'amountFor'>,
  ) {}

  async getPublic(id: string): Promise<PublicUser> {
    const user = await this.users.getPublic(id);
    if (!user) throw AppError.notFound('User was not found.', 'user_not_found');
    return user;
  }

  async listingsOf(id: string, query: unknown, viewerId?: string): Promise<Page<HousingSummary>> {
    const params = PageQuery.safeParse(query);
    if (!params.success) throw AppError.badRequest(params.error.errors[0]!.message);
    await this.getPublic(id);
    const page = await this.housing.listByOwner(id, { ...params.data, status: 'published' });
    return this.enrich(page, viewerId);
  }

  async myListings(userId: string, query: unknown): Promise<Page<HousingSummary>> {
    const params = MyListingsQuery.safeParse(query);
    if (!params.success) throw AppError.badRequest(params.error.errors[0]!.message);
    return this.enrich(await this.housing.listByOwner(userId, params.data), userId);
  }

  async listingStats(userId: string) {
    return { items: await this.users.listingStats(userId) };
  }

  private async enrich(page: Page<HousingOption>, viewerId?: string): Promise<Page<HousingSummary>> {
    const amount = viewerId ? await this.budget.amountFor(viewerId) : undefined;
    return { ...page, items: page.items.map((o) => summarize(o, amount)) };
  }
}
