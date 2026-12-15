import crypto from 'node:crypto';
import { MyListingsQuery } from '../user/user.schema.js';
import { redisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../shared/errors.js';
import { canSave, canView, MAX_IMAGES_PER_LISTING, total as monthlyTotal, type HousingImage, type HousingOption, type Viewer } from './housing.model.js';
import { deleteVariants, processImage, saveVariants, type StorageDriver } from '../media/index.js';
import { requiredUuid } from '../../shared/query.js';
import type { HousingRepository } from './housing.repository.js';
import { estimate, type Commute } from '../destination/destination.model.js';
import type { DestinationService } from '../destination/destination.service.js';
import { offsetOf, type Page } from '../../shared/pagination.js';
import type { PageParams } from '../../shared/pagination.js';
import type { ListingStatus } from './housing.model.js';
import { LISTING_TRANSITIONS, type ListingAction } from './housing.model.js';
import { ImageOrderInput, ListingInput, ListingSearchQuery, ListingPatch, RecommendationQuery } from './housing.schema.js';
import {
  DEFAULT_NEARBY_M,
  isNearAll,
  type NearbyPlace,
  type PlacesService,
} from '../places/index.js';
import { recommend, type Recommendation, type RecommendationPreferences } from './housing.recommendation.js';
import { noEmbeddingTrigger, type EmbeddingTrigger } from './embedding-trigger.js';
import { encodeBrowseCursor, parseBrowseQuery } from './housing.browse.js';

const HOUSING_TTL = 300; // 5 minutes

export class HousingService {
  constructor(
    private readonly repository: HousingRepository,
    private readonly destinations: DestinationService,
    private readonly storage: StorageDriver,
    private readonly places: PlacesService,
    private readonly embeddings: EmbeddingTrigger = noEmbeddingTrigger,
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

  async listForAdmin(query: unknown): Promise<Page<HousingOption>> {
    const parsed = MyListingsQuery.safeParse(query);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const page = await this.repository.listByOwner(undefined, parsed.data);
    return { ...page, page: parsed.data.page, page_size: parsed.data.page_size };
  }

  async list(): Promise<HousingOption[]> {
    return this.repository.list();
  }

  async search(
    query: unknown,
    user?: { budget: number | undefined },
  ): Promise<Page<HousingOption & { commute?: Commute; nearby?: NearbyPlace[] }>> {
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
    const preferences = q.near;
    const maxNearbyM = q.max_nearby_m ?? DEFAULT_NEARBY_M;

    let items: (HousingOption & { commute?: Commute; nearby?: NearbyPlace[] })[];
    let total: number;
    if (preferences !== undefined || (dest !== undefined && (q.max_commute_min !== undefined || q.sort === 'commute'))) {
      // Proximity and commute are computed in JS, so they can't sit inside the SQL LIMIT/OFFSET:
      // filter and sort here, then page. Fine while the published catalogue is small.
      const scored = (await this.repository.listPublishedPoints(filters))
        .map((p) => ({
          id: p.id,
          commute: dest === undefined ? undefined : estimate(p, dest),
          nearby: preferences === undefined ? undefined : this.places.nearest(p, preferences),
        }))
        .filter((p) => preferences === undefined || (p.nearby !== undefined && isNearAll(p.nearby, preferences, maxNearbyM)))
        .filter((p) => q.max_commute_min === undefined || (p.commute !== undefined && p.commute.transit_minutes <= q.max_commute_min));
      if (dest !== undefined && q.sort === 'commute') {
        scored.sort((a, b) => a.commute!.distance_km - b.commute!.distance_km); // stable: ties keep newest order
      }
      total = scored.length;
      const start = offsetOf(q);
      const page = scored.slice(start, start + q.page_size);
      const byId = new Map(page.map((p) => [p.id, p]));
      items = (await this.getMany(page.map((p) => p.id))).map((option) => {
        const point = byId.get(option.id)!;
        return {
          ...option,
          ...(point.commute === undefined ? {} : { commute: point.commute }),
          ...(point.nearby === undefined ? {} : { nearby: point.nearby }),
        };
      });
    } else {
      ({ items, total } = await this.repository.listPublished(filters));
    }
    return {
      items: dest ? items.map((o) => ({ ...o, commute: o.commute ?? estimate(o.location, dest) })) : items,
      page: q.page,
      page_size: q.page_size,
      total,
    };
  }

  /** Published listings in keyset batches: stable while listings are published or rented. */
  async browse(
    query: unknown,
    user?: { budget: number | undefined },
  ): Promise<{ items: HousingOption[]; next_cursor: string | null; total: number }> {
    const { sort, limit, after, filters } = parseBrowseQuery(query);
    if (filters.within_budget) {
      if (!user) throw AppError.unauthorized('Log in to filter by budget.');
      if (user.budget === undefined) return { items: [], next_cursor: null, total: 0 };
    }
    const { items, total, next } = await this.repository.listPublishedPage(
      { ...filters, total_below: filters.within_budget ? user!.budget : undefined },
      { sort, after, limit },
    );
    return { items, next_cursor: next && encodeBrowseCursor(sort, next.key, next.id), total };
  }

  /**
   * Ranks published listings against the user's preferences. The filtered search
   * supplies the candidates and their nearest places, so the filter and the
   * ranking can never disagree about what "close to" means.
   */
  async recommend(
    query: unknown,
    user?: { budget: number | undefined },
  ): Promise<{
    preferences: RecommendationPreferences;
    items: (HousingOption & { nearby?: NearbyPlace[]; recommendation: Recommendation })[];
    total: number;
  }> {
    const parsed = RecommendationQuery.safeParse(query);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }
    const q = parsed.data;
    const near = q.near!;
    const maxNearbyM = q.max_nearby_m ?? DEFAULT_NEARBY_M;
    const preferences: RecommendationPreferences = {
      near,
      max_nearby_m: maxNearbyM,
      ...(user?.budget === undefined ? {} : { budget: user.budget }),
    };

    // The filter parsers take query strings, so the same words are reused as text.
    // A search page holds at most 100 listings; a larger catalogue needs a SQL prefilter.
    const page = await this.search(
      { near: near.join(','), max_nearby_m: String(maxNearbyM), page: 1, page_size: 100 },
      user,
    );
    const ranked = page.items
      .map((option) => ({ ...option, recommendation: recommend(option, option.nearby ?? [], preferences) }))
      .sort(
        (left, right) =>
          right.recommendation.score - left.recommendation.score ||
          monthlyTotal(left) - monthlyTotal(right) ||
          left.id.localeCompare(right.id),
      );

    return { preferences, items: ranked.slice(0, q.limit ?? 6), total: ranked.length };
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

  async createListing(body: unknown, ownerId: string): Promise<HousingOption> {
    const result = ListingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const option = await this.repository.create(result.data, ownerId);
    this.embeddings.requestRefresh();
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
    this.embeddings.requestRefresh();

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
    this.embeddings.requestRefresh();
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

    if (keys !== undefined) this.embeddings.requestRefresh();
    return keys !== undefined;
  }

  async listByOwner(ownerId: string, params: PageParams & { status?: ListingStatus }): Promise<Page<HousingOption>> {
    const { items, total } = await this.repository.listByOwner(ownerId, params);
    return { items, page: params.page, page_size: params.page_size, total };
  }
}
