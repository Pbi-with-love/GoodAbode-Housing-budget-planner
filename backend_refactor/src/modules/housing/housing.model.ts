import type { Location, LocationDraft } from '../location/location.model.js';
import { roundToCents } from '../../shared/utils.js';

export interface Amenity {
  id: string;
  name: string;
}

export interface AmenityDraft {
  name: string;
}

export interface HousingImage {
  id: string;
  housing_id: string;
  image_url: string;
  display_order: number;
}

export interface HousingImageDraft {
  image_url: string;
  display_order: number;
}

export interface HousingOption {
  id: string;
  location: Location;
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  description: string | null;
  housing_type: string;
  images: HousingImage[];
  amenities: Amenity[];
}

export interface HousingDraft {
  id?: string;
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
  images: HousingImageDraft[];
  amenities: AmenityDraft[];
}

export function total(option: HousingOption): number {
  return roundToCents(option.rent + option.utilities + option.internet);
}
