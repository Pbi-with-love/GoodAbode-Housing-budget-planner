import { z } from 'zod';

const collectionName = z
  .string({ invalid_type_error: 'Name is required.' })
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(1, 'Name is required.')
      .max(100, 'Name must be at most 100 characters.'),
  );

export const CreateCollectionInput = z.object({ name: collectionName });
export const RenameCollectionInput = z.object({ name: collectionName });

export const AddCollectionItemInput = z.object({
  housing_id: z
    .string({ invalid_type_error: 'Housing ID is required.' })
    .uuid({ message: 'Housing ID must be a valid UUID.' }),
});

export type CreateCollectionInputType = z.infer<typeof CreateCollectionInput>;
export type RenameCollectionInputType = z.infer<typeof RenameCollectionInput>;
export type AddCollectionItemInputType = z.infer<typeof AddCollectionItemInput>;
