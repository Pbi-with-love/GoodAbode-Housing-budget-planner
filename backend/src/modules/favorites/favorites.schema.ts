import { z } from 'zod';

export const FavoriteHousingInput = z.object({
  housing_id: z
    .string({ invalid_type_error: 'Housing ID is required.' })
    .uuid({ message: 'Housing ID must be a valid UUID.' }),
});

export type FavoriteHousingInputType = z.infer<typeof FavoriteHousingInput>;
