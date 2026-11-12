import { redisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../shared/errors.js';
import { canView, type HousingOption, type Viewer } from './housing.model.js';
import type { HousingRepository } from './housing.repository.js';
import { CreateHousingInput, ListingInput, ListingPatch, UpdateHousingInput, toDraft } from './housing.schema.js';

const HOUSING_LIST_KEY = 'housing:list';
const HOUSING_TTL = 300; // 5 minutes

export class HousingService {
  constructor(private readonly repository: HousingRepository) {}

  async list(): Promise<HousingOption[]> {
    try {
      const cached = await redisClient.get(HOUSING_LIST_KEY);
      if (cached) {
        return JSON.parse(cached) as HousingOption[];
      }
    } catch {
      // Redis error — fall through to DB
    }

    const options = await this.repository.list();

    try {
      await redisClient.set(HOUSING_LIST_KEY, JSON.stringify(options), { EX: HOUSING_TTL });
    } catch {
      // Ignore Redis write error
    }

    return options;
  }

  async get(id: string): Promise<HousingOption> {
    const cacheKey = `housing:${id}`;

    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as HousingOption;
      }
    } catch {
      // Redis error — fall through to DB
    }

    const option = await this.repository.get(id);
    if (!option) {
      throw AppError.notFound('Housing option was not found.');
    }

    try {
      await redisClient.set(cacheKey, JSON.stringify(option), { EX: HOUSING_TTL });
    } catch {
      // Ignore Redis write error
    }

    return option;
  }

  /** Like get(), but a listing the viewer may not see is reported as missing. */
  async getVisible(id: string, viewer?: Viewer): Promise<HousingOption> {
    const option = await this.get(id);
    if (!canView(option, viewer)) {
      throw AppError.notFound('Housing option was not found.');
    }
    return option;
  }

  /** Loads options for a set of ids, preserving the order of `ids`. */
  async getMany(ids: string[]): Promise<HousingOption[]> {
    if (ids.length === 0) {
      return [];
    }

    const options = await this.repository.listByIds(ids);
    const byId = new Map(options.map((option) => [option.id, option]));
    return ids.flatMap((id) => {
      const option = byId.get(id);
      return option ? [option] : [];
    });
  }

  async create(body: unknown, ownerId: string): Promise<HousingOption> {
    const result = CreateHousingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const draft = toDraft(result.data);
    const option = await this.repository.create(draft, ownerId);

    try {
      await redisClient.del(HOUSING_LIST_KEY);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async createListing(body: unknown, ownerId: string): Promise<HousingOption> {
    const result = ListingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const option = await this.repository.create(
      { ...result.data, images: [], amenities: [] },
      ownerId,
    );

    try {
      await redisClient.del(HOUSING_LIST_KEY);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async patch(id: string, body: unknown): Promise<HousingOption> {
    const result = ListingPatch.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const option = await this.repository.patch(id, result.data);
    if (!option) {
      throw AppError.notFound('Housing option was not found.');
    }

    try {
      await redisClient.del([HOUSING_LIST_KEY, `housing:${id}`]);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async update(body: unknown): Promise<HousingOption> {
    const result = UpdateHousingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const draft = toDraft(result.data, result.data.id);
    const option = await this.repository.update(draft);
    if (!option) {
      throw AppError.notFound('Housing option was not found.');
    }

    try {
      await redisClient.del([HOUSING_LIST_KEY, `housing:${result.data.id}`]);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.repository.delete(id);

    try {
      await redisClient.del([HOUSING_LIST_KEY, `housing:${id}`]);
    } catch {
      // Ignore Redis invalidation error
    }

    return deleted;
  }
}
