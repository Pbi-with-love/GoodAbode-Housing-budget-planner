import crypto from 'node:crypto';
import { redisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../shared/errors.js';
import { canSave, canView, MAX_IMAGES_PER_LISTING, type HousingImage, type HousingOption, type Viewer } from './housing.model.js';
import { deleteVariants, processImage, saveVariants, type StorageDriver } from '../media/index.js';
import { requiredUuid } from '../../shared/query.js';
import type { HousingRepository } from './housing.repository.js';
import { estimate, type Commute } from '../destination/destination.model.js';
import type { DestinationService } from '../destination/destination.service.js';
import { offsetOf, type Page } from '../../shared/pagination.js';
import type { PageParams } from '../../shared/pagination.js';
import type { ListingStatus } from './housing.model.js';
import { LISTING_TRANSITIONS, type ListingAction } from './housing.model.js';
import { CreateHousingInput, ImageOrderInput, ListingInput, ListingSearchQuery, ListingPatch, UpdateHousingInput, toDraft } from './housing.schema.js';

const HOUSING_TTL = 300; // 5 minutes

export class HousingService {
  constructor(
    private readonly repository: HousingRepository,
    private readonly destinations: DestinationService,
    private readonly storage: StorageDriver,
  ) {}

  private async uncache(id: string): Promise<void> {
    try {
      await redisClient.del(`housing:${id}`);
    } catch {
      // Ignore Redis invalidation error
    }
  }

  async uploadImage(id: string, file: Buffer | undefined): Promise<HousingImage> {
    if (!file) throw AppError.badRequest('Upload an image in the "file" field.', 'image_file_required');
    const { width, height, variants } = await processImage(file);
    const imageId = crypto.randomUUID();
    const key = `listings/${id}/${imageId}`;
    let image: HousingImage | 'image_limit' | undefined;
    try {
      await saveVariants(this.storage, key, variants);
      const size_bytes = Object.values(variants).reduce((n, b) => n + b.length, 0);
      image = await this.repository.addImage(id, { id: imageId, storage_key: key, width, height, size_bytes }, MAX_IMAGES_PER_LISTING);
    } catch (err) {
      await deleteVariants(this.storage, key);
      throw err;
    }
    if (image === 'image_limit' || image === undefined) {
      await deleteVariants(this.storage, key);
      throw image === undefined
        ? AppError.notFound('Housing option was not found.')
        : AppError.conflict(`A listing can have at most ${MAX_IMAGES_PER_LISTING} images.`, 'image_limit');
    }
    await this.uncache(id);
    return image;
  }

  async deleteImage(id: string, imageId: unknown): Promise<void> {
    const result = await this.repository.deleteImage(id, requiredUuid(imageId, 'Image ID'));
    if (result === undefined) throw AppError.notFound('Housing option was not found.');
    if (result === 'image_not_found') throw AppError.notFound('Image was not found.', 'image_not_found');
    await deleteVariants(this.storage, result);
    await this.uncache(id);
  }

  async reorderImages(id: string, body: unknown): Promise<HousingImage[]> {
    const parsed = ImageOrderInput.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const result = await this.repository.reorderImages(id, parsed.data.image_ids);
    if (result === undefined) throw AppError.notFound('Housing option was not found.');
    if (result === 'invalid_image_order') {
      throw AppError.badRequest('Image IDs must list every image of this listing exactly once.', 'invalid_image_order');
    }
    await this.uncache(id);
    return result;
  }

  async list(): Promise<HousingOption[]> {
    return this.repository.list();
  }

  async search(
    query: unknown,
    user?: { budget: number | undefined },
  ): Promise<Page<HousingOption & { commute?: Commute }>> {
    const result = ListingSearchQuery.safeParse(query);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const q = result.data;
    const dest = q.destination === undefined ? undefined : this.destinations.get(q.destination);
    if (q.destination !== undefined && !dest) {
      throw AppError.notFound('Destination was not found.');
    }
    if (q.within_budget) {
      if (!user) throw AppError.unauthorized('Log in to filter by budget.');
      if (user.budget === undefined) return { items: [], page: q.page, page_size: q.page_size, total: 0 };
    }
    const filters = { ...q, total_below: q.within_budget ? user!.budget : undefined };

    let items: HousingOption[];
    let total: number;
    if (dest && (q.max_commute_min !== undefined || q.sort === 'commute')) {
      // commute is computed in JS, so it can't sit inside the SQL LIMIT/OFFSET: filter and sort here, then page.
      const scored = (await this.repository.listPublishedPoints(filters))
        .map((p) => ({ id: p.id, c: estimate(p, dest) }))
        .filter((p) => q.max_commute_min === undefined || p.c.transit_minutes <= q.max_commute_min);
      if (q.sort === 'commute') scored.sort((a, b) => a.c.distance_km - b.c.distance_km); // stable: ties keep newest order
      total = scored.length;
      const start = offsetOf(q);
      items = await this.getMany(scored.slice(start, start + q.page_size).map((p) => p.id));
    } else {
      ({ items, total } = await this.repository.listPublished(filters));
    }
    return {
      items: dest ? items.map((o) => ({ ...o, commute: estimate(o.location, dest) })) : items,
      page: q.page,
      page_size: q.page_size,
      total,
    };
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

  /** Like get(), but a listing the user may not save is reported as missing. */
  async getSavable(id: string, userId: string): Promise<HousingOption> {
    const option = await this.get(id);
    if (!canSave(option, userId)) {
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

    return option;
  }

  async createListing(body: unknown, ownerId: string): Promise<HousingOption> {
    const result = ListingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const option = await this.repository.create(
      { ...result.data, amenities: [] },
      ownerId,
    );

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
      await redisClient.del(`housing:${id}`);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async transition(id: string, action: ListingAction): Promise<HousingOption> {
    const { from, to } = LISTING_TRANSITIONS[action];
    const option = await this.repository.transition(id, from, to);
    if (!option) {
      // Re-read from the DB, not the cache, to tell 404 from 409.
      const current = await this.repository.get(id);
      if (!current) throw AppError.notFound('Housing option was not found.');
      if (to === 'published' && from.includes(current.status) && current.images.length === 0) {
        throw AppError.conflict('Add at least one image before publishing.', 'listing_has_no_images');
      }
      throw AppError.conflict(`Listing cannot go from ${current.status} to ${to}.`, 'invalid_status_transition');
    }
    try {
      await redisClient.del(`housing:${id}`);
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
      await redisClient.del(`housing:${result.data.id}`);
    } catch {
      // Ignore Redis invalidation error
    }

    return option;
  }

  async delete(id: string): Promise<boolean> {
    const keys = await this.repository.delete(id);
    await Promise.all((keys ?? []).map((k) => deleteVariants(this.storage, k)));

    try {
      await redisClient.del(`housing:${id}`);
    } catch {
      // Ignore Redis invalidation error
    }

    return keys !== undefined;
  }

  async listByOwner(ownerId: string, params: PageParams & { status?: ListingStatus }): Promise<Page<HousingOption>> {
    const { items, total } = await this.repository.listByOwner(ownerId, params);
    return { items, page: params.page, page_size: params.page_size, total };
  }
}
