import type { Location, LocationDraft } from '../location/location.model.js';
import type { BudgetStatus } from '../budget/budget.model.js';
import type { Commute } from '../destination/destination.model.js';
import type { User } from '../user/user.model.js';
import { roundToCents } from '../../shared/utils.js';
import { IMAGE_SIZES, variantKey, type ImageSize } from '../media/media.keys.js';
import type { StorageDriver } from '../media/index.js';
import type { Amenity } from '../amenities/amenities.model.js';

// A listing carries the full catalogue entry of each amenity, so views can group and label them.
export type { Amenity };

export const MAX_IMAGES_PER_LISTING = 20;

export interface HousingImage {
  id: string;
  urls: Record<ImageSize, string>;
  width: number;
  height: number;
  display_order: number;
}

export interface ImageRecord {
  id: string;
  storage_key: string;
  width: number;
  height: number;
  display_order: number;
}

export function toListingImage(storage: Pick<StorageDriver, 'publicUrl'>, row: ImageRecord): HousingImage {
  const urls = {} as Record<ImageSize, string>;
  for (const size of Object.keys(IMAGE_SIZES) as ImageSize[]) urls[size] = storage.publicUrl(variantKey(row.storage_key, size));
  return { id: row.id, urls, width: row.width, height: row.height, display_order: row.display_order };
}

export type ListingStatus = 'draft' | 'published' | 'rented' | 'archived';

export type ListingAction = 'publish' | 'mark-rented' | 'archive';
export const LISTING_TRANSITIONS: Record<ListingAction, { from: ListingStatus[]; to: ListingStatus }> = {
  publish: { from: ['draft', 'rented'], to: 'published' },
  'mark-rented': { from: ['published'], to: 'rented' },
  archive: { from: ['draft', 'published', 'rented'], to: 'archived' },
};

export interface PublicUser {
  id: string;
  name: string;
  avatar_url: string | null;
  listing_count: number;
}

export interface HousingOption {
  id: string;
  location: Location;
  name: string;
  owner: PublicUser | null;
  status: ListingStatus;
  rent: number;
  utilities: number;
  internet: number;
  deposit: number | null;
  available_from: string | null;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  description: string | null;
  housing_type: string;
  images: HousingImage[];
  amenities: Amenity[];
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HousingDraft {
  name: string;
  location: LocationDraft;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  description: string | null;
  housing_type: string;
  amenity_ids?: string[];
  deposit?: number | null;
  available_from?: string | null;
}

export type Viewer = Pick<User, 'id' | 'role'>;

/** Published listings are public; the rest only to their owner and admins. */
export function canView(option: HousingOption, viewer?: Viewer): boolean {
  if (option.status === 'published' || viewer?.role === 'admin') return true;
  return viewer !== undefined && option.owner !== null && option.owner.id === viewer.id;
}

/** Saved lists show published and rented listings; owners can save their own in any status. */
export function canSave(option: HousingOption, userId: string): boolean {
  return option.status === 'published' || option.status === 'rented' || option.owner?.id === userId;
}

export function total(option: HousingOption): number {
  return roundToCents(option.rent + option.utilities + option.internet);
}

export interface HousingSummary extends HousingOption {
  total: number;
  cost_per_m2: number;
  budget_status: BudgetStatus;
  remaining?: number;
  over_by?: number;
  /** Present only when the request asked for a destination commute. */
  commute?: Commute;
}

export function summarize(option: HousingOption, budgetAmount?: number): HousingSummary {
  const totalAmount = total(option);
  const costPerM2 = option.size_m2 > 0 ? roundToCents(totalAmount / option.size_m2) : 0;
  let budgetStatus: BudgetStatus;
  let remaining: number | undefined;
  let overBy: number | undefined;

  if (budgetAmount === undefined) {
    budgetStatus = 'no_budget';
  } else if (totalAmount < budgetAmount) {
    budgetStatus = 'within';
    remaining = roundToCents(budgetAmount - totalAmount);
  } else {
    budgetStatus = 'over';
    overBy = roundToCents(totalAmount - budgetAmount);
  }

  return {
    ...option,
    total: totalAmount,
    cost_per_m2: costPerM2,
    budget_status: budgetStatus,
    ...(remaining !== undefined ? { remaining } : {}),
    ...(overBy !== undefined ? { over_by: overBy } : {}),
  };
}
