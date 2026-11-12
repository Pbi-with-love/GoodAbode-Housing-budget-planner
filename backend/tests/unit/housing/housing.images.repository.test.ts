import type postgres from 'postgres';
import { HousingRepository } from '../../../src/modules/housing/housing.repository.js';
import { toListingImage } from '../../../src/modules/housing/housing.model.js';

const storage = { publicUrl: (k: string) => 'https://m.test/' + k };
const baseRow = {
  id: 'h1', location_id: 'l1', name: 'x', rent: '1', utilities: '1', internet: '1', bedrooms: 1, bathrooms: 1,
  size_m2: '1', description: null, housing_type: 'studio', address: 'a', city: 'c', postal_code: 'p', country: 'FI',
  latitude: '1', longitude: '2', status: 'draft', deposit: null, available_from: null, published_at: null,
  created_at: new Date(), updated_at: new Date(), owner_id: 'u1', owner_name: 'A', owner_listing_count: 1,
};

function makeRepo(rows: object[]) {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (text.includes('FROM housing_images'))
        return Promise.resolve([{ id: 'i1', housing_id: 'h1', storage_key: 'listings/h1/i1', width: 800, height: 600, display_order: 0 }]);
      return Promise.resolve(text.includes('FROM amenities') ? [] : rows);
    },
    { array: (v: unknown[]) => v, begin: (fn: (tx: unknown) => unknown) => fn(sql) },
  );
  return { repo: new HousingRepository(sql as unknown as postgres.Sql, storage), calls };
}

describe('HousingRepository image reads', () => {
  it('maps image rows to ListingImage and selects storage_key, width, height', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const opt = await repo.get('h1');
    expect(opt!.images).toEqual([
      toListingImage(storage, { id: 'i1', storage_key: 'listings/h1/i1', width: 800, height: 600, display_order: 0 }),
    ]);
    const q = calls.find((c) => c.text.includes('FROM housing_images'))!;
    expect(q.text).toContain('storage_key, width, height');
    expect(q.text).not.toContain('image_url');
  });
});

// Scripted fake: the first rule whose regex matches the squashed query text answers it.
function scripted(rules: [RegExp, object[]][]) {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?').replace(/\s+/g, ' ').trim();
      calls.push({ text, values });
      return Promise.resolve(rules.find(([re]) => re.test(text))?.[1] ?? []);
    },
    { array: (v: unknown[]) => v, begin: (fn: (tx: unknown) => unknown) => fn(sql) },
  );
  return { repo: new HousingRepository(sql as unknown as postgres.Sql, storage), calls };
}
const LOCK = /^SELECT id FROM housing_options WHERE id = \? FOR UPDATE/;
const img = { id: 'i9', storage_key: 'listings/h1/i9', width: 800, height: 600, size_bytes: 1234 };

describe('HousingRepository.addImage', () => {
  it('inserts at max + 1 and returns the ListingImage', async () => {
    const { repo, calls } = scripted([[LOCK, [{ id: 'h1' }]], [/COUNT\(\*\)/, [{ n: 2, next: 5 }]]]);
    const out = await repo.addImage('h1', img, 20);
    const count = calls.find((c) => c.text.includes('COUNT(*)'))!;
    expect(count.text).toContain('COALESCE(MAX(display_order) + 1, 0)');
    const ins = calls.find((c) => c.text.includes('INSERT INTO housing_images'))!;
    expect(ins.text).toContain('(id, housing_id, storage_key, display_order, width, height, size_bytes)');
    expect(ins.values).toEqual(['i9', 'h1', 'listings/h1/i9', 5, 800, 600, 1234]);
    expect(out).toEqual(toListingImage(storage, { id: 'i9', storage_key: 'listings/h1/i9', width: 800, height: 600, display_order: 5 }));
  });
  it('first image gets display_order 0', async () => {
    const { repo, calls } = scripted([[LOCK, [{ id: 'h1' }]], [/COUNT\(\*\)/, [{ n: 0, next: 0 }]]]);
    await repo.addImage('h1', img, 20);
    expect(calls.find((c) => c.text.includes('INSERT INTO housing_images'))!.values[3]).toBe(0);
  });
  it('image_limit at the limit, no insert', async () => {
    const { repo, calls } = scripted([[LOCK, [{ id: 'h1' }]], [/COUNT\(\*\)/, [{ n: 20, next: 20 }]]]);
    expect(await repo.addImage('h1', img, 20)).toBe('image_limit');
    expect(calls.some((c) => c.text.includes('INSERT'))).toBe(false);
  });
  it('undefined when the listing is gone', async () => {
    const { repo, calls } = scripted([[LOCK, []]]);
    expect(await repo.addImage('h1', img, 20)).toBeUndefined();
    expect(calls.some((c) => c.text.includes('INSERT'))).toBe(false);
  });
});

describe('HousingRepository.deleteImage', () => {
  it('deletes the row, closes the gap and returns the key', async () => {
    const { repo, calls } = scripted([
      [LOCK, [{ id: 'h1' }]],
      [/^DELETE FROM housing_images/, [{ storage_key: 'listings/h1/i1', display_order: 1 }]],
    ]);
    expect(await repo.deleteImage('h1', 'i1')).toBe('listings/h1/i1');
    const del = calls.find((c) => c.text.startsWith('DELETE FROM housing_images'))!;
    expect(del.text).toContain('WHERE id = ? AND housing_id = ? RETURNING storage_key, display_order');
    const upd = calls.find((c) => c.text.startsWith('UPDATE housing_images SET display_order = display_order - 1'))!;
    expect(upd.text).toContain('WHERE housing_id = ? AND display_order > ?');
    expect(upd.values).toContain(1);
  });
  it('image_not_found when no row is deleted', async () => {
    const { repo, calls } = scripted([[LOCK, [{ id: 'h1' }]]]);
    expect(await repo.deleteImage('h1', 'i1')).toBe('image_not_found');
    expect(calls.some((c) => c.text.startsWith('UPDATE'))).toBe(false);
  });
  it('undefined when the listing is gone', async () => {
    const { repo } = scripted([[LOCK, []]]);
    expect(await repo.deleteImage('h1', 'i1')).toBeUndefined();
  });
});

describe('HousingRepository.reorderImages', () => {
  const current: [RegExp, object[]] = [/^SELECT id FROM housing_images WHERE housing_id/, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]];
  it('renumbers in one UPDATE and returns the images in order', async () => {
    const { repo, calls } = scripted([
      [LOCK, [{ id: 'h1' }]],
      current,
      [/^SELECT id, storage_key, width, height, display_order FROM housing_images/, [
        { id: 'c', storage_key: 'listings/h1/c', width: 1, height: 2, display_order: 0 },
      ]],
    ]);
    const out = await repo.reorderImages('h1', ['c', 'a', 'b']);
    const upd = calls.find((c) => c.text.startsWith('UPDATE housing_images'))!;
    expect(upd.text).toContain('unnest(');
    expect(upd.text).toContain('::uuid[]) WITH ORDINALITY');
    expect(upd.text).toContain('display_order = ord - 1');
    expect(out).toEqual([toListingImage(storage, { id: 'c', storage_key: 'listings/h1/c', width: 1, height: 2, display_order: 0 })]);
  });
  it.each([[['a', 'b']], [['a', 'b', 'c', 'd']], [['a', 'a', 'b']], [['a', 'b', 'x']]])(
    '%j -> invalid_image_order, no update',
    async (ids) => {
      const { repo, calls } = scripted([[LOCK, [{ id: 'h1' }]], current]);
      expect(await repo.reorderImages('h1', ids)).toBe('invalid_image_order');
      expect(calls.some((c) => c.text.startsWith('UPDATE'))).toBe(false);
    },
  );
  it('undefined when the listing is gone', async () => {
    const { repo } = scripted([[LOCK, []]]);
    expect(await repo.reorderImages('h1', ['a'])).toBeUndefined();
  });
});

describe('HousingRepository.delete', () => {
  it('returns image keys, read before the listing row is deleted', async () => {
    const { repo, calls } = scripted([
      [/^SELECT location_id FROM housing_options/, [{ location_id: 'l1' }]],
      [/^SELECT storage_key FROM housing_images WHERE housing_id/, [{ storage_key: 'k1' }, { storage_key: 'k2' }]],
    ]);
    expect(await repo.delete('h1')).toEqual(['k1', 'k2']);
    const keyAt = calls.findIndex((c) => c.text.startsWith('SELECT storage_key FROM housing_images'));
    const delAt = calls.findIndex((c) => c.text.startsWith('DELETE FROM housing_options'));
    expect(keyAt).toBeGreaterThan(-1);
    expect(keyAt).toBeLessThan(delAt);
  });
  it('undefined when there is no listing', async () => {
    const { repo } = scripted([]);
    expect(await repo.delete('h1')).toBeUndefined();
  });
});
