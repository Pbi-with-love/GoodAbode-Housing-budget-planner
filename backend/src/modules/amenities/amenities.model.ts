export const AMENITY_CATEGORIES = ['basic', 'kitchen', 'building', 'outdoor', 'safety'] as const;

export interface Amenity {
  id: string;
  key: string;
  name: string;
  category: (typeof AMENITY_CATEGORIES)[number];
  icon: string | null;
}

export type AmenityInput = Omit<Amenity, 'id'>;
export type AmenityFields = Pick<Amenity, 'name' | 'category' | 'icon'>;
