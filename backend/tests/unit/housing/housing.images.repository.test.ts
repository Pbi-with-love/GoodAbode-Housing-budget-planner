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
