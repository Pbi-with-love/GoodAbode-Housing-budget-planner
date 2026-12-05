import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type postgres from 'postgres';
import { sweepPostMedia } from '../../../src/modules/social/media.sweep.js';

describe('post media sweep', () => {
  let root = '';
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'sweep-')); });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });
  // Stands in for the one lookup: which of these keys have a row.
  const withRows = (...keys: string[]) => Object.assign(
    async (_: TemplateStringsArray, wanted: string[]) => wanted.filter(k => keys.includes(k)).map(storage_key => ({ storage_key })),
    { array: (v: string[]) => v },
  ) as unknown as postgres.Sql;
  async function file(post: string, name: string, aged = true) {
    const dir = join(root, 'posts', post); await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), 'x'); if (aged) await utimes(join(dir, name), old, old);
  }
  const age = (post: string) => utimes(join(root, 'posts', post), old, old);

  it('deletes only old orphan variants and removes emptied directories', async () => {
    const kept = randomUUID(), orphan = randomUUID(), young = randomUUID();
    const a = randomUUID(), b = randomUUID(), empty = randomUUID(), fresh = randomUUID();
    for (const size of ['thumb', 'medium', 'large']) { await file(a, `${kept}-${size}.webp`); await file(a, `${orphan}-${size}.webp`); }
    await file(a, `${young}-thumb.webp`, false);
    await file(a, 'notes.txt');
    await file(b, `${orphan}-thumb.webp`); await age(b);
    await mkdir(join(root, 'posts', empty)); await age(empty);
    await mkdir(join(root, 'posts', fresh)); // an upload may be about to write here
    await sweepPostMedia(withRows(`posts/${a}/${kept}`), root);
    expect((await readdir(join(root, 'posts', a))).sort()).toEqual(
      [`${kept}-large.webp`, `${kept}-medium.webp`, `${kept}-thumb.webp`, `${young}-thumb.webp`, 'notes.txt'].sort());
    expect((await readdir(join(root, 'posts'))).sort()).toEqual([a, fresh].sort());
  });
  it('does nothing before the first upload and never leaves posts/', async () => {
    await writeFile(join(root, 'listing.webp'), 'x'); await utimes(join(root, 'listing.webp'), old, old);
    await sweepPostMedia(withRows(), root);
    expect(await readdir(root)).toEqual(['listing.webp']);
  });
});
