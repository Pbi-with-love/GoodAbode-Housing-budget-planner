import { readdir, rm, rmdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type postgres from 'postgres';

const DAY = 24 * 60 * 60 * 1000;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VARIANT = new RegExp(`^(${UUID})-(?:thumb|medium|large)\\.webp$`);

/** Deletes post image files that have had no row for at least a day, then the directories left empty. */
// shortcut: walks the local disk; an S3/R2 driver needs a list(prefix) on StorageDriver.
export async function sweepPostMedia(sql: postgres.Sql, mediaRoot: string, now = Date.now()): Promise<void> {
  const base = join(mediaRoot, 'posts');
  const posts = await readdir(base, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  // The age keeps the sweep away from an upload between saveVariants and its insert.
  const isOld = async (path: string) => now - (await stat(path)).mtimeMs > DAY;
  for (const post of posts) {
    if (!post.isDirectory()) continue;
    try {
      const dir = join(base, post.name);
      const dirWasOld = await isOld(dir); // read before our own deletions touch it
      const old: { file: string; key: string }[] = [];
      for (const file of await readdir(dir)) {
        const image = VARIANT.exec(file)?.[1];
        if (image && await isOld(join(dir, file))) old.push({ file, key: `posts/${post.name}/${image}` });
      }
      if (old.length) {
        const keys = [...new Set(old.map((o) => o.key))];
        const rows = await sql<{ storage_key: string }[]>`SELECT storage_key FROM post_images WHERE storage_key = ANY(${sql.array(keys)})`;
        const kept = new Set(rows.map((r) => r.storage_key));
        for (const o of old) if (!kept.has(o.key)) await rm(join(dir, o.file), { force: true });
      }
      if (dirWasOld) await rmdir(dir).catch((err: NodeJS.ErrnoException) => { if (err.code !== 'ENOTEMPTY') throw err; });
    } catch (err) {
      console.error(`Post media sweep failed for ${post.name}:`, err);
    }
  }
}

export function startMediaSweep(sql: postgres.Sql, mediaRoot: string): NodeJS.Timeout {
  const run = () => {
    sweepPostMedia(sql, mediaRoot).catch((err: unknown) => { console.error('Post media sweep failed:', err); });
  };
  run();
  // unref so the timer never keeps the process (or a test run) alive
  return setInterval(run, DAY).unref();
}
