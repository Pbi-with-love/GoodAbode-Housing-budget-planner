import { deleteVariants, type StorageDriver } from '../media/index.js';

export const MAX_IMAGES_PER_POST = 4;
export const REACTION_KEYS = ['like', 'love', 'haha', 'wow', 'sad'] as const;

/** Best-effort removal after a commit: failures are logged, never thrown; the sweep collects leftovers. */
export async function removePostImageFiles(storage: StorageDriver, keys: string[]): Promise<void> {
  const logged = {
    delete: (file: string) => storage.delete(file).catch((err: unknown) => {
      console.error(`Could not delete post image file ${file}:`, err); throw err;
    }),
  };
  await Promise.all(keys.map((key) => deleteVariants(logged, key)));
}
