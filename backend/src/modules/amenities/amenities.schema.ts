import { z } from 'zod';
import { AMENITY_CATEGORIES } from './amenities.model.js';

const name = z.string().trim().min(1).max(100);
const category = z.enum(AMENITY_CATEGORIES);
const icon = z.string().trim().min(1).max(100).nullable();

export const AmenityId = z.string().uuid();

export const CreateAmenityInput = z.object({
  key: z.string().min(1).max(50).regex(/^[a-z0-9_]+$/),
  name,
  category,
  icon: icon.optional().default(null),
});

export const UpdateAmenityInput = z.object({
  name: name.optional(),
  category: category.optional(),
  icon: icon.optional(),
});
